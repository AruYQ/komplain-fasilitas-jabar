-- 0005_votes_ratings_autoverify.sql
-- Adds vote directions (-1/+1), 27-region rating table, media fallback table,
-- updated views, and bridge-authorized RPCs for serverless Postgres persistence.

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_id_fkey;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS region_hint text DEFAULT 'Jawa Barat',
  ADD COLUMN IF NOT EXISTS initials text DEFAULT 'WJ',
  ADD COLUMN IF NOT EXISTS provider text DEFAULT 'website';

ALTER TABLE public.votes
  ADD COLUMN IF NOT EXISTS value smallint NOT NULL DEFAULT 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'votes_value_check'
  ) THEN
    ALTER TABLE public.votes ADD CONSTRAINT votes_value_check CHECK (value IN (-1, 1));
  END IF;
END
$$;

ALTER TABLE public.status_history
  ADD COLUMN IF NOT EXISTS actor_name text;

CREATE TABLE IF NOT EXISTS public.region_ratings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  region_id integer NOT NULL REFERENCES public.regions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  score smallint NOT NULL CHECK (score BETWEEN 1 AND 5),
  note text CHECK (note IS NULL OR char_length(note) <= 300),
  is_seed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (region_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_region_ratings_region_seed
  ON public.region_ratings (region_id, is_seed);

ALTER TABLE public.region_ratings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "region_ratings_public_read" ON public.region_ratings;
CREATE POLICY "region_ratings_public_read"
  ON public.region_ratings FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "region_ratings_authenticated_upsert" ON public.region_ratings;
CREATE POLICY "region_ratings_authenticated_upsert"
  ON public.region_ratings FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND is_seed = false);

DROP POLICY IF EXISTS "region_ratings_authenticated_update" ON public.region_ratings;
CREATE POLICY "region_ratings_authenticated_update"
  ON public.region_ratings FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id AND is_seed = false);

CREATE TABLE IF NOT EXISTS public.uploaded_media (
  id text PRIMARY KEY,
  uploader_id uuid,
  content_type text NOT NULL DEFAULT 'image/webp',
  data_base64 text NOT NULL CHECK (char_length(data_base64) <= 1200000),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.uploaded_media ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "uploaded_media_public_read" ON public.uploaded_media;
CREATE POLICY "uploaded_media_public_read"
  ON public.uploaded_media FOR SELECT TO anon, authenticated USING (true);

CREATE OR REPLACE VIEW public.report_summaries
WITH (security_invoker = true) AS
SELECT
  r.id,
  r.author_id,
  r.region_id,
  r.category_id,
  r.title,
  r.body,
  r.status,
  r.district_name,
  r.location_label,
  r.is_seed,
  r.created_at,
  r.updated_at,
  r.resolved_at,
  COALESCE(v.vote_count, 0)::integer AS vote_count,
  COALESCE(c.comment_count, 0)::integer AS comment_count,
  COALESCE(p.has_photo, false) AS has_photo,
  (
    ln(1 + GREATEST(0, COALESCE(v.vote_count, 0))) * 2.0
    + LEAST(GREATEST(EXTRACT(EPOCH FROM (now() - r.created_at)) / 86400.0, 0), 30.0) / 10.0
    + CASE WHEN r.status = 'terverifikasi' THEN 1.0 ELSE 0.0 END
    + CASE WHEN COALESCE(p.has_photo, false) THEN 0.5 ELSE 0.0 END
  )::double precision AS urgency_score
FROM public.reports r
LEFT JOIN (
  SELECT report_id, SUM(value)::integer AS vote_count
  FROM public.votes
  GROUP BY report_id
) v ON v.report_id = r.id
LEFT JOIN (
  SELECT report_id, COUNT(*)::integer AS comment_count
  FROM public.comments
  WHERE is_hidden = false
  GROUP BY report_id
) c ON c.report_id = r.id
LEFT JOIN (
  SELECT report_id, true AS has_photo
  FROM public.report_photos
  GROUP BY report_id
) p ON p.report_id = r.id;

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM anon, authenticated, PUBLIC;

CREATE TABLE IF NOT EXISTS private.server_secrets (
  key_name text PRIMARY KEY,
  secret_sha256 text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS private.website_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  username text UNIQUE NOT NULL,
  display_name text NOT NULL,
  initials text NOT NULL DEFAULT 'WJ',
  role public.user_role NOT NULL DEFAULT 'user',
  region_slug text NOT NULL DEFAULT 'kota-bandung',
  region_hint text NOT NULL DEFAULT 'Kota Bandung',
  provider text NOT NULL DEFAULT 'website',
  password_hash text,
  email_verified boolean NOT NULL DEFAULT false,
  terms_accepted_at timestamptz NOT NULL DEFAULT now(),
  failed_login_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  otp_hash text,
  otp_salt text,
  otp_expires_at timestamptz,
  otp_attempts integer NOT NULL DEFAULT 0,
  otp_last_sent_at timestamptz,
  otp_purpose text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.kfj_admin_set_profile_role(
  p_secret text,
  p_user_id uuid,
  p_role text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS '
DECLARE
  v_role public.user_role;
  v_row public.profiles%ROWTYPE;
BEGIN
  IF NOT private.is_bridge_authorized(p_secret) THEN
    RAISE EXCEPTION ''Unauthorized'';
  END IF;
  IF p_role NOT IN (''user'', ''moderator'', ''admin'') THEN
    RAISE EXCEPTION ''Role tujuan tidak valid.'';
  END IF;
  v_role := p_role::public.user_role;

  UPDATE public.profiles
  SET role = v_role
  WHERE id = p_user_id
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION ''Pengguna tidak ditemukan.'';
  END IF;

  UPDATE private.website_accounts
  SET role = v_role, updated_at = now()
  WHERE id = p_user_id;

  RETURN to_jsonb(v_row);
END;
';

CREATE OR REPLACE FUNCTION public.kfj_list_non_dummy_profiles(
  p_secret text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS '
BEGIN
  IF NOT private.is_bridge_authorized(p_secret) THEN
    RAISE EXCEPTION ''Unauthorized'';
  END IF;
  RETURN (
    SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.created_at DESC), ''[]''::jsonb)
    FROM public.profiles p
    WHERE coalesce(p.provider, ''website'') <> ''dummy''
  );
END;
';
