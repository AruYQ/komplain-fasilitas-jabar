-- 0011_backend_integrity.sql
-- Backend integrity hardening.
-- First production attempt (2026-12-17) failed with 42P13 because the live
-- kfj_ensure_profile returns void while this file redefines it as jsonb;
-- the transaction rolled back in full. Every function redefined below is
-- therefore dropped by exact signature first, so an unknown live return
-- type can never abort the rerun. No view/policy depends on these RPCs
-- (callers are the app bridge and other PL/pgSQL bodies, which resolve at
-- call time), and the whole file stays in one transaction.
-- Second production attempt (2026-12-17) also rolled back in full:
-- 42883 name[] = text[] in the content_reports constraint cleanup, fixed
-- below by casting attname to text before array_agg comparison.
--
-- RPC inventory (called from src/** at time of writing):
--   Defined in earlier migrations: kfj_admin_set_profile_role,
--     kfj_consume_rate_limit, kfj_create_notification, kfj_edit_report_content,
--     kfj_get_region_follows, kfj_list_non_dummy_profiles, kfj_list_notifications,
--     kfj_mark_notifications_read, kfj_notify_region_followers,
--     kfj_set_region_follows, kfj_update_profile.
--   Missing canonical definitions, defined here: kfj_add_comment,
--     kfj_create_content_flag, kfj_create_report, kfj_ensure_profile,
--     kfj_hide_comment, kfj_list_moderation_data, kfj_mark_system_verified,
--     kfj_review_content_flag, kfj_store_media, kfj_submit_region_rating,
--     kfj_toggle_vote, kfj_update_report_status, plus new kfj_register_upload,
--     kfj_gc_expired_uploads, kfj_get_media, kfj_claim_profile_upload.
--   Redefined here for payload parity: kfj_list_notifications now carries
--     the recipient userId and actorAvatarUrl.
--   Live dump captured 2026-12-17 from project thadybwawsemdfnoddai:
--     private.is_bridge_authorized is reproduced below. The dumped
--     kfj_list_website_accounts / kfj_website_account_upsert definitions had
--     the wrong contract for the app (public-profile {items} payload and
--     individual profile-only parameters, no credential fields), so they are
--     replaced below with canonical bridge RPCs matching
--     src/lib/auth-users-store.ts. No secret literal is stored; the bridge
--     compares SHA-256 hashes only.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ---------------------------------------------------------------------------
-- Schema additions
-- ---------------------------------------------------------------------------
ALTER TABLE public.reports
  ADD COLUMN IF NOT EXISTS edited_at timestamptz,
  ADD COLUMN IF NOT EXISTS edit_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS status_before_hide public.report_status,
  ADD COLUMN IF NOT EXISTS auto_hidden boolean NOT NULL DEFAULT false;

ALTER TABLE public.comments
  ADD COLUMN IF NOT EXISTS auto_hidden boolean NOT NULL DEFAULT false;

-- Columns the live profile/auth data uses but earlier migrations never
-- declared (present live, absent from the repo). Idempotent for reruns.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS region_slug text,
  ADD COLUMN IF NOT EXISTS bio text,
  ADD COLUMN IF NOT EXISTS is_dummy boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS avatar_url text,
  ADD COLUMN IF NOT EXISTS banner_url text;

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO service_role;
CREATE TABLE IF NOT EXISTS private.website_accounts (
  id uuid PRIMARY KEY,
  email text UNIQUE,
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
  avatar_url text,
  banner_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.website_accounts
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS username text,
  ADD COLUMN IF NOT EXISTS display_name text,
  ADD COLUMN IF NOT EXISTS initials text DEFAULT 'WJ',
  ADD COLUMN IF NOT EXISTS role public.user_role DEFAULT 'user',
  ADD COLUMN IF NOT EXISTS region_slug text DEFAULT 'kota-bandung',
  ADD COLUMN IF NOT EXISTS region_hint text DEFAULT 'Kota Bandung',
  ADD COLUMN IF NOT EXISTS provider text DEFAULT 'website',
  ADD COLUMN IF NOT EXISTS password_hash text,
  ADD COLUMN IF NOT EXISTS email_verified boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS failed_login_attempts integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS locked_until timestamptz,
  ADD COLUMN IF NOT EXISTS otp_hash text,
  ADD COLUMN IF NOT EXISTS otp_salt text,
  ADD COLUMN IF NOT EXISTS otp_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS otp_attempts integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS otp_last_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS otp_purpose text,
  ADD COLUMN IF NOT EXISTS avatar_url text,
  ADD COLUMN IF NOT EXISTS banner_url text,
  ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();
-- Legacy rows created by the wrong-contract live RPC may have no email.
-- Keep the column nullable so the migration cannot fail on those rows; the
-- canonical upsert below requires email for every new/updated account.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'private' AND table_name = 'website_accounts'
               AND column_name = 'email' AND is_nullable = 'NO') THEN
    ALTER TABLE private.website_accounts ALTER COLUMN email DROP NOT NULL;
  END IF;
END
$$;

ALTER TABLE public.report_photos
  ADD COLUMN IF NOT EXISTS status_history_id uuid REFERENCES public.status_history(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.report_edit_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
  editor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  previous_title text NOT NULL,
  previous_body text NOT NULL,
  new_title text NOT NULL,
  new_body text NOT NULL,
  substantive boolean NOT NULL DEFAULT false,
  reset_vote_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_report_edit_history_report
  ON public.report_edit_history (report_id, created_at DESC);
ALTER TABLE public.report_edit_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "report_edit_history_moderator_read" ON public.report_edit_history;
CREATE POLICY "report_edit_history_moderator_read"
  ON public.report_edit_history FOR SELECT TO authenticated
  USING (public.is_moderator());

CREATE TABLE IF NOT EXISTS public.upload_registry (
  storage_path text PRIMARY KEY,
  thumb_path text NOT NULL,
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('awal', 'susulan', 'bukti_selesai', 'avatar', 'banner')),
  used_at timestamptz,
  used_by_report_id uuid REFERENCES public.reports(id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_upload_registry_owner_unused
  ON public.upload_registry (owner_id, expires_at) WHERE used_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_upload_registry_thumb ON public.upload_registry (thumb_path);
ALTER TABLE public.upload_registry ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "upload_registry_owner_read" ON public.upload_registry;
CREATE POLICY "upload_registry_owner_read"
  ON public.upload_registry FOR SELECT TO authenticated
  USING (auth.uid() = owner_id OR public.is_moderator());

CREATE TABLE IF NOT EXISTS public.moderation_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id uuid NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_moderation_audit_target
  ON public.moderation_audit (target_type, target_id, created_at DESC);
ALTER TABLE public.moderation_audit ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "moderation_audit_moderator_read" ON public.moderation_audit;
CREATE POLICY "moderation_audit_moderator_read"
  ON public.moderation_audit FOR SELECT TO authenticated
  USING (public.is_moderator());

DROP TRIGGER IF EXISTS trg_moderation_audit_append_only ON public.moderation_audit;
DROP FUNCTION IF EXISTS public.prevent_moderation_audit_mutation();
CREATE FUNCTION public.prevent_moderation_audit_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'moderation_audit is append-only';
END;
$$;
CREATE TRIGGER trg_moderation_audit_append_only
  BEFORE UPDATE OR DELETE ON public.moderation_audit
  FOR EACH ROW EXECUTE FUNCTION public.prevent_moderation_audit_mutation();

-- Re-flagging after dismissal must be possible: uniqueness only among OPEN
-- flags. The live unique constraint name is not guaranteed, so drop every
-- non-partial unique constraint/index on exactly (reporter, target) and
-- dismiss duplicate open flags (earliest wins) before adding the partial
-- unique index, otherwise index creation could abort the rerun.
DO $$
DECLARE v_name text;
BEGIN
  FOR v_name IN
    SELECT con.conname FROM pg_constraint con
    WHERE con.conrelid = 'public.content_reports'::regclass AND con.contype = 'u'
      AND (SELECT array_agg(att.attname::text ORDER BY att.attname::text)
           FROM unnest(con.conkey) AS k(attnum)
           JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = k.attnum)
          = ARRAY['reporter_id', 'target_id', 'target_type']
  LOOP
    EXECUTE format('ALTER TABLE public.content_reports DROP CONSTRAINT %I', v_name);
  END LOOP;
  FOR v_name IN
    SELECT idx.indexname FROM pg_indexes idx
    WHERE idx.schemaname = 'public' AND idx.tablename = 'content_reports'
      AND idx.indexdef LIKE 'CREATE UNIQUE INDEX%'
      AND idx.indexdef NOT LIKE '%WHERE%'
      AND idx.indexdef LIKE '%reporter_id%'
      AND idx.indexdef LIKE '%target_type%'
      AND idx.indexdef LIKE '%target_id%'
      AND idx.indexname <> 'idx_content_reports_open_unique'
  LOOP
    EXECUTE format('DROP INDEX IF EXISTS public.%I', v_name);
  END LOOP;
END
$$;
WITH ranked AS (
  SELECT id, row_number() OVER (
    PARTITION BY reporter_id, target_type, target_id ORDER BY created_at, id
  ) AS rn FROM public.content_reports WHERE state = 'open'
)
UPDATE public.content_reports f
SET state = 'dismissed', reviewed_at = now()
FROM ranked r WHERE f.id = r.id AND r.rn > 1;
CREATE UNIQUE INDEX IF NOT EXISTS idx_content_reports_open_unique
  ON public.content_reports (reporter_id, target_type, target_id)
  WHERE state = 'open';

-- Search indexes (token-AND ILIKE at DB level).
CREATE INDEX IF NOT EXISTS idx_reports_title_trgm ON public.reports USING gin (title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_reports_body_trgm ON public.reports USING gin (body gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_profiles_username_trgm ON public.profiles USING gin (username gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_profiles_display_trgm ON public.profiles USING gin (display_name gin_trgm_ops);

-- Public vote score floors at 0; edited fields appended to the view.
-- CREATE OR REPLACE VIEW fails if the live column order/types differ, so
-- drop the dependent stats view and the summaries view, then recreate both
-- (definitions from 0001/0005 with the vote floor + edited fields).
DROP VIEW IF EXISTS public.public_region_stats;
DROP VIEW IF EXISTS public.report_summaries;
CREATE VIEW public.report_summaries
WITH (security_invoker = true) AS
SELECT
  r.id, r.author_id, r.region_id, r.category_id, r.title, r.body, r.status,
  r.district_name, r.location_label, r.is_seed, r.created_at, r.updated_at,
  r.resolved_at,
  GREATEST(0, COALESCE(v.vote_count, 0))::integer AS vote_count,
  COALESCE(c.comment_count, 0)::integer AS comment_count,
  COALESCE(p.has_photo, false) AS has_photo,
  (
    ln(1 + GREATEST(0, COALESCE(v.vote_count, 0))) * 2.0
    + LEAST(GREATEST(EXTRACT(EPOCH FROM (now() - r.created_at)) / 86400.0, 0), 30.0) / 10.0
    + CASE WHEN r.status = 'terverifikasi' THEN 1.0 ELSE 0.0 END
    + CASE WHEN COALESCE(p.has_photo, false) THEN 0.5 ELSE 0.0 END
  )::double precision AS urgency_score,
  r.edited_at,
  r.edit_count
FROM public.reports r
LEFT JOIN (
  SELECT report_id, SUM(value)::integer AS vote_count FROM public.votes GROUP BY report_id
) v ON v.report_id = r.id
LEFT JOIN (
  SELECT report_id, COUNT(*)::integer AS comment_count
  FROM public.comments WHERE is_hidden = false GROUP BY report_id
) c ON c.report_id = r.id
LEFT JOIN (
  SELECT report_id, true AS has_photo FROM public.report_photos GROUP BY report_id
) p ON p.report_id = r.id;

CREATE VIEW public.public_region_stats
WITH (security_invoker = true) AS
WITH real_reports AS (
  SELECT * FROM public.report_summaries
  WHERE is_seed = false AND status <> 'disembunyikan'
),
dominant_cats AS (
  SELECT DISTINCT ON (rr.region_id)
    rr.region_id, cat.slug AS dominant_category_slug, cat.name AS dominant_category_name
  FROM real_reports rr
  JOIN public.categories cat ON cat.id = rr.category_id
  WHERE rr.status IN ('baru', 'terverifikasi', 'ditangani')
  GROUP BY rr.region_id, cat.slug, cat.name
  ORDER BY rr.region_id, COUNT(*) DESC, cat.slug ASC
)
SELECT
  reg.id AS region_id, reg.slug AS region_slug, reg.name AS region_name,
  reg.display_name AS region_display_name, reg.type AS region_type,
  reg.tile_x, reg.tile_y,
  COUNT(rr.id)::integer AS total_reports,
  COUNT(rr.id) FILTER (WHERE rr.status IN ('baru', 'terverifikasi', 'ditangani'))::integer AS active_reports,
  COUNT(rr.id) FILTER (WHERE rr.status = 'selesai')::integer AS resolved_reports,
  CASE WHEN COUNT(rr.id) = 0 THEN NULL
    ELSE ROUND((COUNT(rr.id) FILTER (WHERE rr.status = 'selesai')::numeric / COUNT(rr.id)::numeric) * 100.0, 1)
  END AS resolved_pct,
  COALESCE(AVG(rr.urgency_score) FILTER (WHERE rr.status IN ('baru', 'terverifikasi', 'ditangani')), 0)::double precision AS avg_active_urgency,
  dc.dominant_category_slug, dc.dominant_category_name,
  COUNT(rr.id) FILTER (WHERE rr.created_at >= now() - interval '30 days')::integer AS reports_last_30d,
  COUNT(rr.id) FILTER (WHERE rr.created_at >= now() - interval '60 days'
    AND rr.created_at < now() - interval '30 days')::integer AS reports_prev_30d,
  CASE WHEN COUNT(rr.id) FILTER (WHERE rr.status = 'selesai' AND rr.resolved_at IS NOT NULL) < 5 THEN NULL
    ELSE ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (rr.resolved_at - rr.created_at)) / 86400.0)
      FILTER (WHERE rr.status = 'selesai' AND rr.resolved_at IS NOT NULL)::numeric, 1)
  END AS median_resolution_days
FROM public.regions reg
LEFT JOIN real_reports rr ON rr.region_id = reg.id
LEFT JOIN dominant_cats dc ON dc.region_id = reg.id
GROUP BY reg.id, reg.slug, reg.name, reg.display_name, reg.type, reg.tile_x, reg.tile_y,
  dc.dominant_category_slug, dc.dominant_category_name;

GRANT SELECT ON public.report_summaries, public.public_region_stats
  TO anon, authenticated, service_role;

-- Private photo bucket; access goes through /api/media visibility checks or
-- short-lived signed URLs. Uploaded-media bytes are no longer world-readable.
UPDATE storage.buckets SET public = false WHERE id = 'report-photos';
DROP POLICY IF EXISTS "storage_report_photos_public_read" ON storage.objects;
DROP POLICY IF EXISTS "uploaded_media_public_read" ON public.uploaded_media;
-- Policy names live may differ: drop any SELECT policy that exposes the
-- report-photos bucket to anon/PUBLIC, and every policy on uploaded_media
-- (RLS with no policy denies anon/authenticated; bridge RPCs bypass RLS).
DO $$
DECLARE v_pol record;
BEGIN
  FOR v_pol IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND cmd = 'SELECT'
      AND (roles && ARRAY['anon', 'public']::name[])
      AND coalesce(qual, '') LIKE '%report-photos%'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects', v_pol.policyname);
  END LOOP;
  FOR v_pol IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'uploaded_media'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.uploaded_media', v_pol.policyname);
  END LOOP;
END
$$;
ALTER TABLE public.uploaded_media ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- Bridge authorization dump (captured 2026-12-17, project
-- thadybwawsemdfnoddai), followed by canonical website-account RPCs.
-- The dumped account RPCs are intentionally NOT reproduced: list returned
-- {items:[public profiles]} while the app expects a credential-row array,
-- and upsert took individual profile-only parameters while the app sends
-- (p_secret, p_payload). Preserving them would keep website auth broken.
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS private.is_bridge_authorized(text);
CREATE FUNCTION private.is_bridge_authorized(p_secret text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = private, public, extensions
AS $$
  SELECT p_secret IS NOT NULL AND EXISTS (
    SELECT 1 FROM private.server_secrets s
    WHERE s.secret_sha256 = encode(digest(p_secret, 'sha256'), 'hex')
  );
$$;
REVOKE ALL ON FUNCTION private.is_bridge_authorized(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.is_bridge_authorized(text) TO service_role;

DROP FUNCTION IF EXISTS public.kfj_list_website_accounts(text);
CREATE FUNCTION public.kfj_list_website_accounts(p_secret text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     AND NOT coalesce(private.is_bridge_authorized(p_secret), false) THEN
    RAISE insufficient_privilege USING MESSAGE = 'Unauthorized';
  END IF;
  -- Credential rows are returned only to the bridge-secret holder (the app
  -- server). Explicit columns keep the contract stable for
  -- mapRowToStoredUser even if the private table gains columns later.
  RETURN coalesce((
    SELECT jsonb_agg(row_json ORDER BY created_at, id)
    FROM (
      SELECT jsonb_build_object(
        'id', a.id,
        'email', a.email,
        'username', a.username,
        'display_name', a.display_name,
        'initials', a.initials,
        'avatar_url', a.avatar_url,
        'banner_url', a.banner_url,
        'role', a.role,
        'region_slug', a.region_slug,
        'region_hint', a.region_hint,
        'provider', a.provider,
        'password_hash', a.password_hash,
        'email_verified', coalesce(a.email_verified, false),
        'terms_accepted_at', a.terms_accepted_at,
        'failed_login_attempts', coalesce(a.failed_login_attempts, 0),
        'locked_until', a.locked_until,
        'otp_hash', a.otp_hash,
        'otp_salt', a.otp_salt,
        'otp_expires_at', a.otp_expires_at,
        'otp_attempts', coalesce(a.otp_attempts, 0),
        'otp_last_sent_at', a.otp_last_sent_at,
        'otp_purpose', a.otp_purpose,
        'created_at', a.created_at,
        'updated_at', a.updated_at
      ) AS row_json, a.created_at, a.id
      FROM private.website_accounts a
      WHERE a.email IS NOT NULL AND a.username IS NOT NULL
    ) sub
  ), '[]'::jsonb);
END;
$$;

-- Drop both the wrong-contract live overload and the canonical payload
-- overload so PostgREST can never see an ambiguous upsert.
DROP FUNCTION IF EXISTS public.kfj_website_account_upsert(text, uuid, text, text, text, text, text, text, text);
DROP FUNCTION IF EXISTS public.kfj_website_account_upsert(text, jsonb);
CREATE FUNCTION public.kfj_website_account_upsert(p_secret text, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS $$
DECLARE
  v_id uuid;
  v_email text := lower(trim(coalesce(p_payload ->> 'email', '')));
  v_username text := lower(trim(coalesce(p_payload ->> 'username', '')));
  v_display_name text := trim(coalesce(p_payload ->> 'display_name', ''));
  v_initials text := upper(trim(coalesce(p_payload ->> 'initials', '')));
  v_role text := lower(trim(coalesce(nullif(p_payload ->> 'role', ''), 'user')));
  v_region_slug text := lower(trim(coalesce(nullif(p_payload ->> 'region_slug', ''), 'kota-bandung')));
  v_region_hint text := trim(coalesce(nullif(p_payload ->> 'region_hint', ''), 'Kota Bandung'));
  v_provider text := lower(trim(coalesce(nullif(p_payload ->> 'provider', ''), 'website')));
  v_password_hash text := nullif(p_payload ->> 'password_hash', '');
  v_email_verified boolean;
  v_terms_accepted_at timestamptz;
  v_failed_login_attempts integer;
  v_locked_until timestamptz;
  v_otp_hash text := nullif(p_payload ->> 'otp_hash', '');
  v_otp_salt text := nullif(p_payload ->> 'otp_salt', '');
  v_otp_expires_at timestamptz;
  v_otp_attempts integer;
  v_otp_last_sent_at timestamptz;
  v_otp_purpose text := nullif(lower(trim(coalesce(p_payload ->> 'otp_purpose', ''))), '');
  v_created_at timestamptz;
  v_existing_provider text;
  v_existing_role public.user_role;
  v_effective_role public.user_role;
  v_account private.website_accounts%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     AND NOT coalesce(private.is_bridge_authorized(p_secret), false) THEN
    RAISE insufficient_privilege USING MESSAGE = 'Unauthorized';
  END IF;
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Payload akun tidak valid.';
  END IF;

  BEGIN
    v_id := (p_payload ->> 'id')::uuid;
    v_email_verified := coalesce((p_payload ->> 'email_verified')::boolean, false);
    v_terms_accepted_at := coalesce((p_payload ->> 'terms_accepted_at')::timestamptz, now());
    v_failed_login_attempts := coalesce((p_payload ->> 'failed_login_attempts')::integer, 0);
    v_locked_until := (p_payload ->> 'locked_until')::timestamptz;
    v_otp_expires_at := (p_payload ->> 'otp_expires_at')::timestamptz;
    v_otp_attempts := coalesce((p_payload ->> 'otp_attempts')::integer, 0);
    v_otp_last_sent_at := (p_payload ->> 'otp_last_sent_at')::timestamptz;
    v_created_at := coalesce((p_payload ->> 'created_at')::timestamptz, now());
  EXCEPTION WHEN invalid_text_representation OR datetime_field_overflow THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Payload akun tidak valid.';
  END;

  IF v_id IS NULL
     OR char_length(v_email) NOT BETWEEN 3 AND 254
     OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
     OR v_username !~ '^[a-z0-9][a-z0-9._-]{2,31}$'
     OR char_length(v_display_name) NOT BETWEEN 1 AND 80
     OR v_initials !~ '^[A-Z0-9]{1,4}$'
     OR v_role NOT IN ('user', 'moderator', 'admin')
     OR v_provider NOT IN ('website', 'google')
     OR v_region_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
     OR char_length(v_region_hint) NOT BETWEEN 1 AND 120
     OR v_failed_login_attempts NOT BETWEEN 0 AND 1000000
     OR v_otp_attempts NOT BETWEEN 0 AND 1000000
     OR (v_otp_purpose IS NOT NULL AND v_otp_purpose NOT IN ('register', 'login'))
     OR (v_password_hash IS NOT NULL AND char_length(v_password_hash) > 1024)
     OR (v_otp_hash IS NOT NULL AND char_length(v_otp_hash) > 1024)
     OR (v_otp_salt IS NOT NULL AND char_length(v_otp_salt) > 1024) THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Payload akun tidak valid.';
  END IF;

  SELECT provider, role INTO v_existing_provider, v_existing_role
  FROM public.profiles WHERE id = v_id
  FOR UPDATE;
  IF FOUND AND coalesce(v_existing_provider, 'website') NOT IN ('website', 'google') THEN
    RAISE insufficient_privilege USING MESSAGE = 'Profil ini bukan akun website/Google.';
  END IF;
  IF FOUND AND coalesce(v_existing_provider, 'website') <> v_provider THEN
    RAISE insufficient_privilege USING MESSAGE = 'Provider akun tidak dapat diubah lewat sinkronisasi.';
  END IF;

  -- A stale app payload must never downgrade a moderator/admin role that
  -- was granted in the database (the dumped RPC ignored its existing-role
  -- lookup; this canonical version enforces it).
  v_effective_role := CASE
    WHEN v_existing_role = 'admin' THEN 'admin'::public.user_role
    WHEN v_existing_role = 'moderator' AND v_role = 'user' THEN 'moderator'::public.user_role
    ELSE v_role::public.user_role
  END;

  INSERT INTO private.website_accounts (
    id, email, username, display_name, initials, role, region_slug,
    region_hint, provider, password_hash, email_verified, terms_accepted_at,
    failed_login_attempts, locked_until, otp_hash, otp_salt, otp_expires_at,
    otp_attempts, otp_last_sent_at, otp_purpose, avatar_url, banner_url,
    created_at, updated_at
  ) VALUES (
    v_id, v_email, v_username, v_display_name, v_initials, v_effective_role,
    v_region_slug, v_region_hint, v_provider, v_password_hash,
    v_email_verified, v_terms_accepted_at, v_failed_login_attempts,
    v_locked_until, v_otp_hash, v_otp_salt, v_otp_expires_at, v_otp_attempts,
    v_otp_last_sent_at, v_otp_purpose,
    nullif(p_payload ->> 'avatar_url', ''), nullif(p_payload ->> 'banner_url', ''),
    v_created_at, now()
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    username = EXCLUDED.username,
    display_name = EXCLUDED.display_name,
    initials = EXCLUDED.initials,
    role = EXCLUDED.role,
    region_slug = EXCLUDED.region_slug,
    region_hint = EXCLUDED.region_hint,
    provider = EXCLUDED.provider,
    password_hash = EXCLUDED.password_hash,
    email_verified = EXCLUDED.email_verified,
    terms_accepted_at = EXCLUDED.terms_accepted_at,
    failed_login_attempts = EXCLUDED.failed_login_attempts,
    locked_until = EXCLUDED.locked_until,
    otp_hash = EXCLUDED.otp_hash,
    otp_salt = EXCLUDED.otp_salt,
    otp_expires_at = EXCLUDED.otp_expires_at,
    otp_attempts = EXCLUDED.otp_attempts,
    otp_last_sent_at = EXCLUDED.otp_last_sent_at,
    otp_purpose = EXCLUDED.otp_purpose,
    -- The app payload omits avatar/banner; preserve profile-managed media
    -- unless a future payload explicitly carries the keys.
    avatar_url = CASE WHEN p_payload ? 'avatar_url'
                      THEN EXCLUDED.avatar_url ELSE private.website_accounts.avatar_url END,
    banner_url = CASE WHEN p_payload ? 'banner_url'
                      THEN EXCLUDED.banner_url ELSE private.website_accounts.banner_url END,
    updated_at = now()
  RETURNING * INTO v_account;

  INSERT INTO public.profiles
    (id, username, display_name, role, region_hint, initials, provider, region_slug)
  VALUES
    (v_id, v_username, v_display_name, v_effective_role,
     v_region_hint, v_initials, v_provider, v_region_slug)
  ON CONFLICT (id) DO UPDATE SET
    username = EXCLUDED.username,
    display_name = EXCLUDED.display_name,
    role = EXCLUDED.role,
    region_hint = EXCLUDED.region_hint,
    initials = EXCLUDED.initials,
    provider = EXCLUDED.provider,
    region_slug = EXCLUDED.region_slug;

  RETURN to_jsonb(v_account);
END;
$$;

DROP FUNCTION IF EXISTS private.kfj_assert_bridge(text);
CREATE FUNCTION private.kfj_assert_bridge(p_secret text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = private, public AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     AND NOT coalesce(private.is_bridge_authorized(p_secret), false) THEN
    RAISE insufficient_privilege USING MESSAGE = 'Unauthorized';
  END IF;
END;
$$;

DROP FUNCTION IF EXISTS private.kfj_claim_uploads(uuid, jsonb, text, uuid);
CREATE FUNCTION private.kfj_claim_uploads(
  p_owner_id uuid, p_photos jsonb, p_purpose text, p_report_id uuid
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
DECLARE
  v_photo jsonb;
  v_claimed integer;
BEGIN
  FOR v_photo IN SELECT value FROM jsonb_array_elements(coalesce(p_photos, '[]'::jsonb)) LOOP
    UPDATE public.upload_registry
    SET used_at = now(), used_by_report_id = p_report_id
    WHERE storage_path = v_photo ->> 'storage_path'
      AND thumb_path = v_photo ->> 'thumb_path'
      AND owner_id = p_owner_id
      AND purpose = p_purpose
      AND used_at IS NULL
      AND expires_at > now();
    GET DIAGNOSTICS v_claimed = ROW_COUNT;
    IF v_claimed <> 1 THEN
      RAISE invalid_parameter_value USING MESSAGE = 'Foto harus berasal dari unggahan akun Anda sendiri yang belum dipakai.';
    END IF;
  END LOOP;
END;
$$;

-- ---------------------------------------------------------------------------
-- Canonical core RPCs
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.kfj_ensure_profile(text, uuid, text, text, text, text, text, text);
CREATE FUNCTION public.kfj_ensure_profile(
  p_secret text, p_id uuid, p_username text, p_display_name text, p_role text,
  p_region_hint text, p_initials text, p_provider text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
DECLARE v_row public.profiles%ROWTYPE;
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);
  INSERT INTO public.profiles (id, username, display_name, role, region_hint, initials, provider)
  VALUES (p_id, p_username, p_display_name, coalesce(nullif(p_role, '')::public.user_role, 'user'),
          coalesce(p_region_hint, 'Jawa Barat'), coalesce(p_initials, 'WJ'), coalesce(p_provider, 'website'))
  ON CONFLICT (id) DO UPDATE SET
    username = EXCLUDED.username,
    display_name = EXCLUDED.display_name,
    -- Never downgrade an existing moderator/admin via a session sync.
    role = CASE WHEN public.profiles.role IN ('moderator', 'admin')
                 AND EXCLUDED.role = 'user' THEN public.profiles.role ELSE EXCLUDED.role END,
    region_hint = EXCLUDED.region_hint,
    initials = EXCLUDED.initials,
    provider = EXCLUDED.provider
  RETURNING * INTO v_row;
  RETURN to_jsonb(v_row);
END;
$$;

DROP FUNCTION IF EXISTS public.kfj_create_report(text, jsonb);
CREATE FUNCTION public.kfj_create_report(p_secret text, p_payload jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
DECLARE
  v_author uuid := (p_payload ->> 'author_id')::uuid;
  v_region_id integer;
  v_category_id integer;
  v_report_id uuid;
  v_photo jsonb;
  v_recent integer;
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);
  IF char_length(trim(coalesce(p_payload ->> 'title', ''))) NOT BETWEEN 8 AND 160
     OR char_length(trim(coalesce(p_payload ->> 'body', ''))) NOT BETWEEN 15 AND 4000 THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Judul/deskripsi tidak valid.';
  END IF;
  SELECT id INTO v_region_id FROM public.regions WHERE slug = p_payload ->> 'region_slug';
  SELECT id INTO v_category_id FROM public.categories WHERE slug = p_payload ->> 'category_slug';
  IF v_region_id IS NULL OR v_category_id IS NULL THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Wilayah/kategori tidak valid.';
  END IF;
  IF jsonb_array_length(coalesce(p_payload -> 'photos', '[]'::jsonb)) > 3 THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Maksimal 3 foto awal per laporan.';
  END IF;
  -- Atomic hourly cap: serialize per author inside the transaction.
  PERFORM pg_advisory_xact_lock(hashtext('kfj_create_report:' || v_author::text));
  SELECT count(*) INTO v_recent FROM public.reports
  WHERE author_id = v_author AND is_seed = false AND created_at >= now() - interval '1 hour';
  IF v_recent >= 5 THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Batas aman tercapai: maksimal 5 laporan per jam.';
  END IF;

  INSERT INTO public.reports (author_id, region_id, category_id, title, body, district_name, location_label)
  VALUES (v_author, v_region_id, v_category_id, p_payload ->> 'title', p_payload ->> 'body',
          nullif(p_payload ->> 'district_name', ''), nullif(p_payload ->> 'location_label', ''))
  RETURNING id INTO v_report_id;

  PERFORM private.kfj_claim_uploads(v_author, p_payload -> 'photos', 'awal', v_report_id);
  FOR v_photo IN SELECT value FROM jsonb_array_elements(coalesce(p_payload -> 'photos', '[]'::jsonb)) LOOP
    INSERT INTO public.report_photos (report_id, uploader_id, storage_path, thumb_path, blur_data_url, kind)
    VALUES (v_report_id, v_author, v_photo ->> 'storage_path', v_photo ->> 'thumb_path',
            nullif(v_photo ->> 'blur_data_url', ''), 'awal');
  END LOOP;

  INSERT INTO public.votes (report_id, user_id, value) VALUES (v_report_id, v_author, 1)
  ON CONFLICT (report_id, user_id) DO NOTHING;
  INSERT INTO public.status_history (report_id, from_status, to_status, actor_id, actor_name, note)
  VALUES (v_report_id, NULL, 'baru', v_author, p_payload ->> 'author_name', 'Laporan diterbitkan oleh warga.');
  RETURN v_report_id;
END;
$$;

DROP FUNCTION IF EXISTS public.kfj_edit_report_content(text, uuid, uuid, timestamptz, text, text);
CREATE FUNCTION public.kfj_edit_report_content(
  p_secret text, p_report_id uuid, p_author_id uuid,
  p_expected_updated_at timestamptz, p_title text, p_body text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
DECLARE
  v_report public.reports%ROWTYPE;
  v_substantive boolean;
  v_non_author_votes integer;
  v_has_comments boolean;
  v_reset integer := 0;
  v_now timestamptz;
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);
  IF p_title IS NULL OR char_length(p_title) NOT BETWEEN 8 AND 160
     OR p_body IS NULL OR char_length(p_body) NOT BETWEEN 15 AND 4000
     OR p_expected_updated_at IS NULL THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Invalid report content';
  END IF;
  SELECT * INTO v_report FROM public.reports
  WHERE id = p_report_id AND author_id = p_author_id AND status <> 'disembunyikan'
  FOR UPDATE;
  IF NOT FOUND THEN RAISE no_data_found USING MESSAGE = 'Report not found'; END IF;
  IF v_report.is_seed OR v_report.status NOT IN ('baru', 'terverifikasi')
     OR v_report.updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RAISE serialization_failure USING MESSAGE = 'Report has changed or cannot be edited';
  END IF;

  v_substantive :=
    lower(regexp_replace(v_report.title, '[^[:alnum:]]+', ' ', 'g'))
      IS DISTINCT FROM lower(regexp_replace(p_title, '[^[:alnum:]]+', ' ', 'g'))
    OR lower(regexp_replace(v_report.body, '[^[:alnum:]]+', ' ', 'g'))
      IS DISTINCT FROM lower(regexp_replace(p_body, '[^[:alnum:]]+', ' ', 'g'));
  SELECT count(*) INTO v_non_author_votes FROM public.votes
  WHERE report_id = p_report_id AND user_id <> p_author_id;
  SELECT EXISTS (SELECT 1 FROM public.comments WHERE report_id = p_report_id AND is_hidden = false)
    INTO v_has_comments;

  v_now := greatest(clock_timestamp(), v_report.updated_at + interval '1 microsecond');
  IF v_substantive AND (v_non_author_votes > 0 OR v_has_comments) THEN
    DELETE FROM public.votes WHERE report_id = p_report_id AND user_id <> p_author_id;
    v_reset := v_non_author_votes;
    IF v_report.status = 'terverifikasi' THEN
      UPDATE public.reports SET status = 'baru' WHERE id = p_report_id;
      INSERT INTO public.status_history (report_id, from_status, to_status, actor_id, note)
      VALUES (p_report_id, 'terverifikasi', 'baru', p_author_id,
              'Suntingan substantif penulis: dukungan warga direset dan laporan menunggu verifikasi ulang.');
    END IF;
  END IF;

  INSERT INTO public.report_edit_history
    (report_id, editor_id, previous_title, previous_body, new_title, new_body, substantive, reset_vote_count)
  VALUES (p_report_id, p_author_id, v_report.title, v_report.body, p_title, p_body, v_substantive, v_reset);

  UPDATE public.reports
  SET title = p_title, body = p_body, updated_at = v_now,
      edited_at = v_now, edit_count = edit_count + 1
  WHERE id = p_report_id
  RETURNING * INTO v_report;

  RETURN jsonb_build_object(
    'title', v_report.title, 'body', v_report.body, 'updatedAt', v_report.updated_at,
    'editedAt', v_report.edited_at, 'editCount', v_report.edit_count
  );
END;
$$;

DROP FUNCTION IF EXISTS public.kfj_toggle_vote(text, uuid, uuid, integer);
CREATE FUNCTION public.kfj_toggle_vote(
  p_secret text, p_report_id uuid, p_user_id uuid, p_direction integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
DECLARE
  v_report public.reports%ROWTYPE;
  v_existing smallint;
  v_viewer integer;
  v_net integer;
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);
  IF p_direction NOT IN (-1, 1) THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Arah suara tidak valid.';
  END IF;
  SELECT * INTO v_report FROM public.reports WHERE id = p_report_id FOR UPDATE;
  IF NOT FOUND OR v_report.status = 'disembunyikan' THEN
    RAISE no_data_found USING MESSAGE = 'Laporan tidak ditemukan.';
  END IF;
  IF v_report.is_seed THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Laporan contoh tidak dapat diberi suara.';
  END IF;
  IF v_report.status = 'selesai' THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Laporan selesai terkunci untuk suara baru.';
  END IF;
  IF p_direction = -1 AND v_report.author_id = p_user_id THEN
    RAISE insufficient_privilege USING MESSAGE = 'Penulis tidak dapat menurunkan suara laporannya sendiri.';
  END IF;

  SELECT value INTO v_existing FROM public.votes
  WHERE report_id = p_report_id AND user_id = p_user_id;
  IF FOUND AND v_existing = p_direction THEN
    DELETE FROM public.votes WHERE report_id = p_report_id AND user_id = p_user_id;
    v_viewer := 0;
  ELSIF FOUND THEN
    UPDATE public.votes SET value = p_direction, created_at = now()
    WHERE report_id = p_report_id AND user_id = p_user_id;
    v_viewer := p_direction;
  ELSE
    INSERT INTO public.votes (report_id, user_id, value) VALUES (p_report_id, p_user_id, p_direction);
    v_viewer := p_direction;
  END IF;
  SELECT coalesce(sum(value), 0) INTO v_net FROM public.votes WHERE report_id = p_report_id;
  RETURN jsonb_build_object('viewerVote', v_viewer, 'voteCount', greatest(0, v_net));
END;
$$;

DROP FUNCTION IF EXISTS public.kfj_add_comment(text, uuid, uuid, text, uuid);
CREATE FUNCTION public.kfj_add_comment(
  p_secret text, p_report_id uuid, p_author_id uuid, p_body text, p_parent_id uuid DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
DECLARE
  v_report public.reports%ROWTYPE;
  v_id uuid;
  v_recent integer;
  v_identical integer;
  v_depth integer := 0;
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);
  IF char_length(trim(coalesce(p_body, ''))) NOT BETWEEN 2 AND 1500 THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Komentar harus antara 2 hingga 1500 karakter.';
  END IF;
  SELECT * INTO v_report FROM public.reports WHERE id = p_report_id FOR UPDATE;
  IF NOT FOUND OR v_report.status = 'disembunyikan' THEN
    RAISE no_data_found USING MESSAGE = 'Laporan tidak ditemukan.';
  END IF;
  IF v_report.is_seed THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Laporan contoh tidak dapat dikomentari.';
  END IF;
  IF v_report.status = 'selesai' THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Laporan selesai terkunci untuk komentar baru.';
  END IF;
  IF p_parent_id IS NOT NULL THEN
    WITH RECURSIVE chain AS (
      SELECT id, parent_id, is_hidden, 1 AS depth FROM public.comments
      WHERE id = p_parent_id AND report_id = p_report_id
      UNION ALL
      SELECT c.id, c.parent_id, c.is_hidden, chain.depth + 1
      FROM public.comments c JOIN chain ON c.id = chain.parent_id
      WHERE chain.depth < 20
    )
    SELECT coalesce(max(depth), 0) INTO v_depth FROM chain;
    IF v_depth = 0 OR EXISTS (
      WITH RECURSIVE chain AS (
        SELECT id, parent_id, is_hidden FROM public.comments
        WHERE id = p_parent_id AND report_id = p_report_id
        UNION ALL
        SELECT c.id, c.parent_id, c.is_hidden
        FROM public.comments c JOIN chain ON c.id = chain.parent_id
      )
      SELECT 1 FROM chain WHERE is_hidden
    ) THEN
      RAISE no_data_found USING MESSAGE = 'Komentar induk yang dibalas tidak ditemukan.';
    END IF;
    IF v_depth >= 5 THEN
      RAISE invalid_parameter_value USING MESSAGE = 'Balasan komentar sudah mencapai kedalaman maksimum.';
    END IF;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('kfj_add_comment:' || p_author_id::text));
  SELECT count(*) INTO v_recent FROM public.comments
  WHERE author_id = p_author_id AND created_at >= now() - interval '1 hour';
  IF v_recent >= 15 THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Batas aman tercapai: maksimal 15 komentar per jam.';
  END IF;
  SELECT count(*) INTO v_identical FROM public.comments
  WHERE report_id = p_report_id AND author_id = p_author_id AND is_hidden = false
    AND lower(regexp_replace(body, '\s+', ' ', 'g')) = lower(regexp_replace(p_body, '\s+', ' ', 'g'))
    AND created_at >= now() - interval '1 hour';
  IF v_identical >= 2 THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Komentar yang sama berulang terlalu sering.';
  END IF;

  INSERT INTO public.comments (report_id, author_id, body, parent_id)
  VALUES (p_report_id, p_author_id, p_body, p_parent_id)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

DROP FUNCTION IF EXISTS public.kfj_update_report_status(text, uuid, uuid, text, text, text, jsonb);
CREATE FUNCTION public.kfj_update_report_status(
  p_secret text, p_report_id uuid, p_actor_id uuid, p_actor_name text,
  p_to_status text, p_note text, p_proof_photo jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
DECLARE
  v_report public.reports%ROWTYPE;
  v_from public.report_status;
  v_to public.report_status := p_to_status::public.report_status;
  v_history_id uuid := gen_random_uuid();
  v_allowed boolean;
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);
  SELECT * INTO v_report FROM public.reports WHERE id = p_report_id FOR UPDATE;
  IF NOT FOUND THEN RAISE no_data_found USING MESSAGE = 'Laporan tidak ditemukan.'; END IF;
  v_from := v_report.status;
  v_allowed := CASE v_from
    WHEN 'baru' THEN v_to IN ('terverifikasi', 'ditangani', 'selesai', 'disembunyikan')
    WHEN 'terverifikasi' THEN v_to IN ('ditangani', 'selesai', 'disembunyikan')
    WHEN 'ditangani' THEN v_to IN ('terverifikasi', 'selesai', 'disembunyikan')
    WHEN 'selesai' THEN v_to IN ('ditangani', 'disembunyikan')
    WHEN 'disembunyikan' THEN v_to = coalesce(v_report.status_before_hide, 'baru'::public.report_status)
    ELSE false
  END;
  IF v_from = v_to OR NOT v_allowed THEN
    RAISE serialization_failure USING MESSAGE = 'Transisi status tidak diizinkan.';
  END IF;
  IF (v_to = 'disembunyikan' OR v_from = 'disembunyikan'
      OR (v_from = 'selesai' AND v_to = 'ditangani'))
     AND char_length(trim(coalesce(p_note, ''))) < 5 THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Alasan wajib diisi (min. 5 karakter).';
  END IF;
  IF p_proof_photo IS NOT NULL AND v_to <> 'selesai' THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Foto bukti hanya untuk transisi selesai.';
  END IF;
  IF v_to = 'selesai' AND p_proof_photo IS NULL THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Status Selesai wajib disertai foto bukti baru.';
  END IF;

  INSERT INTO public.status_history (id, report_id, from_status, to_status, actor_id, actor_name, note)
  VALUES (v_history_id, p_report_id, v_from, v_to, p_actor_id, p_actor_name, nullif(trim(coalesce(p_note, '')), ''));

  IF p_proof_photo IS NOT NULL THEN
    PERFORM private.kfj_claim_uploads(
      p_actor_id, jsonb_build_array(p_proof_photo), 'bukti_selesai', p_report_id);
    INSERT INTO public.report_photos
      (report_id, uploader_id, storage_path, thumb_path, blur_data_url, kind, status_history_id)
    VALUES (p_report_id, p_actor_id, p_proof_photo ->> 'storage_path',
            p_proof_photo ->> 'thumb_path', nullif(p_proof_photo ->> 'blur_data_url', ''),
            'bukti_selesai', v_history_id);
  END IF;

  UPDATE public.reports SET
    status = v_to,
    resolved_at = CASE WHEN v_to = 'selesai' THEN now() ELSE NULL END,
    status_before_hide = CASE
      WHEN v_to = 'disembunyikan' THEN v_from
      WHEN v_from = 'disembunyikan' THEN NULL
      ELSE status_before_hide END,
    auto_hidden = CASE WHEN v_from = 'disembunyikan' OR v_to = 'disembunyikan'
                       THEN false ELSE auto_hidden END,
    updated_at = now()
  WHERE id = p_report_id
  RETURNING * INTO v_report;

  INSERT INTO public.moderation_audit (actor_id, action, target_type, target_id, reason)
  VALUES (p_actor_id, 'report_status:' || v_from || '->' || v_to, 'report', p_report_id, p_note);
  RETURN to_jsonb(v_report);
END;
$$;

DROP FUNCTION IF EXISTS public.kfj_hide_comment(text, uuid, uuid, text);
DROP FUNCTION IF EXISTS public.kfj_hide_comment(text, uuid, uuid, text, text);
CREATE FUNCTION public.kfj_hide_comment(
  p_secret text, p_comment_id uuid, p_actor_id uuid, p_reason text,
  p_action text DEFAULT 'hide'
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
DECLARE v_row public.comments%ROWTYPE;
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);
  IF char_length(trim(coalesce(p_reason, ''))) < 5 THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Alasan minimal 5 karakter.';
  END IF;
  SELECT * INTO v_row FROM public.comments WHERE id = p_comment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE no_data_found USING MESSAGE = 'Komentar tidak ditemukan.'; END IF;
  IF p_action = 'unhide' THEN
    IF NOT v_row.is_hidden THEN
      RAISE serialization_failure USING MESSAGE = 'Komentar tidak sedang disembunyikan.';
    END IF;
    UPDATE public.comments SET is_hidden = false, auto_hidden = false,
      hidden_reason = NULL, hidden_by = NULL, hidden_at = NULL
    WHERE id = p_comment_id RETURNING * INTO v_row;
  ELSE
    IF v_row.is_hidden AND NOT v_row.auto_hidden THEN
      RAISE serialization_failure USING MESSAGE = 'Komentar sudah disembunyikan.';
    END IF;
    UPDATE public.comments SET is_hidden = true, auto_hidden = false,
      hidden_reason = p_reason, hidden_by = p_actor_id, hidden_at = now()
    WHERE id = p_comment_id RETURNING * INTO v_row;
  END IF;
  INSERT INTO public.moderation_audit (actor_id, action, target_type, target_id, reason)
  VALUES (p_actor_id, 'comment_' || p_action, 'comment', p_comment_id, p_reason);
  RETURN to_jsonb(v_row);
END;
$$;

DROP FUNCTION IF EXISTS public.kfj_create_content_flag(text, uuid, text, uuid, text);
CREATE FUNCTION public.kfj_create_content_flag(
  p_secret text, p_reporter_id uuid, p_target_type text, p_target_id uuid, p_reason text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
DECLARE
  v_row public.content_reports%ROWTYPE;
  v_author uuid;
  v_open_distinct integer;
  v_report public.reports%ROWTYPE;
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);
  IF p_target_type NOT IN ('report', 'comment')
     OR char_length(trim(coalesce(p_reason, ''))) NOT BETWEEN 5 AND 500 THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Aduan tidak valid.';
  END IF;
  IF p_target_type = 'report' THEN
    SELECT author_id INTO v_author FROM public.reports
    WHERE id = p_target_id AND status <> 'disembunyikan';
  ELSE
    SELECT author_id INTO v_author FROM public.comments
    WHERE id = p_target_id AND is_hidden = false;
  END IF;
  IF v_author IS NULL THEN
    RAISE no_data_found USING MESSAGE = 'Konten yang dilaporkan tidak ditemukan.';
  END IF;
  IF v_author = p_reporter_id THEN
    RAISE insufficient_privilege USING MESSAGE = 'Anda tidak dapat melaporkan konten sendiri.';
  END IF;

  INSERT INTO public.content_reports (reporter_id, target_type, target_id, reason)
  VALUES (p_reporter_id, p_target_type::public.content_report_target, p_target_id, p_reason)
  RETURNING * INTO v_row;

  INSERT INTO public.moderation_audit (actor_id, action, target_type, target_id, reason)
  VALUES (p_reporter_id, 'flag_create', p_target_type, p_target_id, p_reason);

  SELECT count(DISTINCT reporter_id) INTO v_open_distinct FROM public.content_reports
  WHERE target_type = p_target_type::public.content_report_target
    AND target_id = p_target_id AND state = 'open';
  IF v_open_distinct >= 3 THEN
    IF p_target_type = 'report' THEN
      SELECT * INTO v_report FROM public.reports WHERE id = p_target_id FOR UPDATE;
      IF v_report.status <> 'disembunyikan' THEN
        UPDATE public.reports SET status_before_hide = status, status = 'disembunyikan',
          auto_hidden = true, updated_at = now() WHERE id = p_target_id;
        INSERT INTO public.status_history (report_id, from_status, to_status, actor_name, note)
        VALUES (p_target_id, v_report.status, 'disembunyikan', 'Sistem Moderasi Otomatis',
                'Disembunyikan sementara: aduan warga menunggu tinjauan moderator.');
      END IF;
    ELSE
      UPDATE public.comments SET is_hidden = true, auto_hidden = true,
        hidden_reason = 'Disembunyikan sementara menunggu tinjauan aduan warga.',
        hidden_at = now()
      WHERE id = p_target_id AND is_hidden = false;
    END IF;
    INSERT INTO public.moderation_audit (actor_id, action, target_type, target_id, reason)
    VALUES (NULL, 'flag_threshold_auto_hide', p_target_type, p_target_id,
            v_open_distinct || ' aduan terbuka');
  END IF;
  RETURN to_jsonb(v_row);
END;
$$;

DROP FUNCTION IF EXISTS public.kfj_review_content_flag(text, uuid, uuid, text);
DROP FUNCTION IF EXISTS public.kfj_review_content_flag(text, uuid, uuid, text, text);
CREATE FUNCTION public.kfj_review_content_flag(
  p_secret text, p_flag_id uuid, p_actor_id uuid, p_state text, p_reason text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
DECLARE
  v_row public.content_reports%ROWTYPE;
  v_report public.reports%ROWTYPE;
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);
  IF p_state NOT IN ('reviewed', 'dismissed') THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Status tinjauan tidak valid.';
  END IF;
  SELECT * INTO v_row FROM public.content_reports WHERE id = p_flag_id FOR UPDATE;
  IF NOT FOUND THEN RAISE no_data_found USING MESSAGE = 'Data aduan tidak ditemukan.'; END IF;
  IF v_row.state <> 'open' THEN
    RAISE serialization_failure USING MESSAGE = 'Aduan sudah ditinjau sebelumnya.';
  END IF;
  UPDATE public.content_reports SET state = p_state::public.content_report_state,
    reviewed_by = p_actor_id, reviewed_at = now()
  WHERE id = p_flag_id RETURNING * INTO v_row;

  INSERT INTO public.moderation_audit (actor_id, action, target_type, target_id, reason)
  VALUES (p_actor_id, 'flag_' || p_state, v_row.target_type::text, v_row.target_id, p_reason);

  IF p_state = 'dismissed' AND NOT EXISTS (
    SELECT 1 FROM public.content_reports
    WHERE target_type = v_row.target_type AND target_id = v_row.target_id AND state = 'open'
  ) THEN
    IF v_row.target_type = 'report' THEN
      SELECT * INTO v_report FROM public.reports WHERE id = v_row.target_id FOR UPDATE;
      IF v_report.status = 'disembunyikan' AND v_report.auto_hidden THEN
        UPDATE public.reports SET
          status = coalesce(status_before_hide, 'baru'::public.report_status),
          status_before_hide = NULL, auto_hidden = false, updated_at = now()
        WHERE id = v_row.target_id;
        INSERT INTO public.status_history (report_id, from_status, to_status, actor_id, note)
        VALUES (v_row.target_id, 'disembunyikan',
                coalesce(v_report.status_before_hide, 'baru'::public.report_status),
                p_actor_id, 'Ditampilkan kembali: seluruh aduan ditolak moderator.');
      END IF;
    ELSE
      UPDATE public.comments SET is_hidden = false, auto_hidden = false,
        hidden_reason = NULL, hidden_by = NULL, hidden_at = NULL
      WHERE id = v_row.target_id AND is_hidden = true AND auto_hidden = true;
    END IF;
  END IF;
  RETURN to_jsonb(v_row);
END;
$$;

DROP FUNCTION IF EXISTS public.kfj_list_moderation_data(text);
CREATE FUNCTION public.kfj_list_moderation_data(p_secret text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);
  RETURN jsonb_build_object(
    'hidden_reports', coalesce((
      SELECT jsonb_agg(to_jsonb(r) ORDER BY r.updated_at DESC)
      FROM public.reports r WHERE r.status = 'disembunyikan'
    ), '[]'::jsonb),
    'flags', coalesce((
      SELECT jsonb_agg(to_jsonb(f) || jsonb_build_object('reporter_name', p.display_name)
                       ORDER BY f.created_at DESC)
      FROM public.content_reports f
      LEFT JOIN public.profiles p ON p.id = f.reporter_id
    ), '[]'::jsonb)
  );
END;
$$;

DROP FUNCTION IF EXISTS public.kfj_mark_system_verified(text, uuid, text);
CREATE FUNCTION public.kfj_mark_system_verified(p_secret text, p_report_id uuid, p_note text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
DECLARE
  v_report public.reports%ROWTYPE;
  v_net integer;
  v_threshold integer;
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);
  SELECT * INTO v_report FROM public.reports WHERE id = p_report_id FOR UPDATE;
  IF NOT FOUND OR v_report.status <> 'baru' OR v_report.is_seed THEN RETURN false; END IF;
  IF char_length(trim(v_report.title)) < 8 OR char_length(trim(v_report.body)) < 15 THEN
    RETURN false;
  END IF;
  IF EXISTS (SELECT 1 FROM public.content_reports
             WHERE target_type = 'report' AND target_id = p_report_id AND state = 'open') THEN
    RETURN false;
  END IF;
  SELECT coalesce(sum(value), 0) INTO v_net FROM public.votes
  WHERE report_id = p_report_id AND user_id <> v_report.author_id;
  v_threshold := CASE WHEN EXISTS (
    SELECT 1 FROM public.report_photos WHERE report_id = p_report_id
  ) THEN 5 ELSE 10 END;
  IF v_net < v_threshold THEN RETURN false; END IF;
  UPDATE public.reports SET status = 'terverifikasi', updated_at = now() WHERE id = p_report_id;
  INSERT INTO public.status_history (report_id, from_status, to_status, actor_name, note)
  VALUES (p_report_id, 'baru', 'terverifikasi', 'Sistem Verifikasi Otomatis', p_note);
  RETURN true;
END;
$$;

DROP FUNCTION IF EXISTS public.kfj_submit_region_rating(text, text, uuid, integer, text);
CREATE FUNCTION public.kfj_submit_region_rating(
  p_secret text, p_region_slug text, p_user_id uuid, p_score integer, p_note text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
DECLARE v_region_id integer; v_row public.region_ratings%ROWTYPE;
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);
  IF p_score NOT BETWEEN 1 AND 5 THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Nilai rating harus 1 hingga 5.';
  END IF;
  SELECT id INTO v_region_id FROM public.regions WHERE slug = p_region_slug;
  IF v_region_id IS NULL THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Wilayah tidak valid.';
  END IF;
  INSERT INTO public.region_ratings (region_id, user_id, score, note, is_seed)
  VALUES (v_region_id, p_user_id, p_score, nullif(trim(coalesce(p_note, '')), ''), false)
  ON CONFLICT (region_id, user_id) DO UPDATE SET
    score = EXCLUDED.score, note = EXCLUDED.note, is_seed = false, updated_at = now()
  RETURNING * INTO v_row;
  RETURN to_jsonb(v_row);
END;
$$;

DROP FUNCTION IF EXISTS public.kfj_store_media(text, text, uuid, text, text);
CREATE FUNCTION public.kfj_store_media(
  p_secret text, p_id text, p_uploader_id uuid, p_content_type text, p_data_base64 text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);
  INSERT INTO public.uploaded_media (id, uploader_id, content_type, data_base64)
  VALUES (p_id, p_uploader_id, coalesce(p_content_type, 'image/webp'), p_data_base64)
  ON CONFLICT (id) DO UPDATE SET
    uploader_id = EXCLUDED.uploader_id,
    content_type = EXCLUDED.content_type,
    data_base64 = EXCLUDED.data_base64;
  RETURN jsonb_build_object('id', p_id);
END;
$$;

DROP FUNCTION IF EXISTS public.kfj_get_media(text, text);
CREATE FUNCTION public.kfj_get_media(p_secret text, p_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
DECLARE v_row public.uploaded_media%ROWTYPE;
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);
  SELECT * INTO v_row FROM public.uploaded_media WHERE id = p_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('data_base64', v_row.data_base64, 'content_type', v_row.content_type);
END;
$$;

DROP FUNCTION IF EXISTS public.kfj_register_upload(text, uuid, text, text, text);
CREATE FUNCTION public.kfj_register_upload(
  p_secret text, p_owner_id uuid, p_storage_path text, p_thumb_path text, p_purpose text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);
  INSERT INTO public.upload_registry (storage_path, thumb_path, owner_id, purpose, expires_at)
  VALUES (p_storage_path, p_thumb_path, p_owner_id, p_purpose, now() + interval '24 hours')
  ON CONFLICT (storage_path) DO UPDATE SET
    thumb_path = EXCLUDED.thumb_path, owner_id = EXCLUDED.owner_id,
    purpose = EXCLUDED.purpose, used_at = NULL, used_by_report_id = NULL,
    expires_at = EXCLUDED.expires_at;
  RETURN jsonb_build_object('storagePath', p_storage_path);
END;
$$;

-- Claims a registered avatar/banner upload for its owner's profile.
-- Owner + purpose must match; the saved URL may be the storage or thumb
-- path. Expired-unused, unknown, or other people's uploads are rejected;
-- re-claiming your own already-claimed image is idempotent.
DROP FUNCTION IF EXISTS public.kfj_claim_profile_upload(text, uuid, text, text);
CREATE FUNCTION public.kfj_claim_profile_upload(
  p_secret text, p_owner_id uuid, p_storage_path text, p_purpose text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
DECLARE v_claimed integer;
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);
  IF p_purpose NOT IN ('avatar', 'banner') THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Tujuan unggahan profil tidak valid.';
  END IF;
  UPDATE public.upload_registry
  SET used_at = coalesce(used_at, now())
  WHERE (storage_path = p_storage_path OR thumb_path = p_storage_path)
    AND owner_id = p_owner_id
    AND purpose = p_purpose
    AND (used_at IS NOT NULL OR expires_at > now());
  GET DIAGNOSTICS v_claimed = ROW_COUNT;
  IF v_claimed <> 1 THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Foto profil harus berasal dari unggahan akun Anda sendiri yang belum kedaluwarsa.';
  END IF;
  RETURN jsonb_build_object('claimed', true, 'storagePath', p_storage_path);
END;
$$;

DROP FUNCTION IF EXISTS public.kfj_gc_expired_uploads(text);
CREATE FUNCTION public.kfj_gc_expired_uploads(p_secret text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
DECLARE v_count integer;
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);
  -- Claimed uploads (used_at set, incl. avatar/banner) are kept; expired
  -- orphans of every purpose are collected. Legacy avatar/banner saved
  -- before claiming existed stays protected while its owner profile
  -- still references it.
  WITH expired AS (
    DELETE FROM public.upload_registry u
    WHERE u.used_at IS NULL AND u.expires_at <= now()
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles pr
        WHERE pr.id = u.owner_id
          AND (
            (u.purpose = 'avatar' AND pr.avatar_url IN (u.storage_path, u.thumb_path))
            OR (u.purpose = 'banner' AND pr.banner_url IN (u.storage_path, u.thumb_path))
          )
      )
    RETURNING u.storage_path, u.thumb_path
  ), media AS (
    DELETE FROM public.uploaded_media m USING expired e
    WHERE m.id IN (
      replace(e.storage_path, '/api/media/', ''),
      replace(e.thumb_path, '/api/media/', '')
    )
    RETURNING m.id
  )
  SELECT count(*) INTO v_count FROM expired;
  RETURN v_count;
END;
$$;

-- Notification payload parity: recipient userId + actor avatar.
DROP FUNCTION IF EXISTS public.kfj_list_notifications(text, uuid, integer);
CREATE FUNCTION public.kfj_list_notifications(
  p_secret text,
  p_recipient_id uuid,
  p_limit integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS $$
DECLARE
  v_unread integer := 0;
  v_items jsonb := '[]'::jsonb;
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);

  SELECT COUNT(*)::integer INTO v_unread
  FROM public.notifications
  WHERE recipient_id = p_recipient_id
    AND is_read = false;

  SELECT coalesce(jsonb_agg(row_json), '[]'::jsonb) INTO v_items
  FROM (
    SELECT jsonb_build_object(
      'id', n.id,
      'userId', n.recipient_id,
      'type', n.type,
      'actorId', n.actor_id,
      'actorName', n.actor_name,
      'actorUsername', n.actor_username,
      'actorAvatarUrl', actor.avatar_url,
      'reportId', n.report_id,
      'reportTitle', n.report_title,
      'commentId', n.comment_id,
      'messagePreview', n.message_preview,
      'regionSlug', n.region_slug,
      'regionDisplayName', n.region_display_name,
      'isRead', n.is_read,
      'readAt', n.read_at,
      'createdAt', n.created_at
    ) AS row_json
    FROM public.notifications n
    LEFT JOIN public.profiles actor ON actor.id = n.actor_id
    WHERE n.recipient_id = p_recipient_id
    ORDER BY n.created_at DESC
    LIMIT least(greatest(coalesce(p_limit, 25), 1), 50)
  ) sub;

  RETURN jsonb_build_object('unreadCount', v_unread, 'items', v_items);
END;
$$;

-- Bridge pattern: functions verify the server credential internally.
DO $$
DECLARE fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'kfj_ensure_profile(text, uuid, text, text, text, text, text, text)',
    'kfj_create_report(text, jsonb)',
    'kfj_edit_report_content(text, uuid, uuid, timestamptz, text, text)',
    'kfj_toggle_vote(text, uuid, uuid, integer)',
    'kfj_add_comment(text, uuid, uuid, text, uuid)',
    'kfj_update_report_status(text, uuid, uuid, text, text, text, jsonb)',
    'kfj_hide_comment(text, uuid, uuid, text, text)',
    'kfj_create_content_flag(text, uuid, text, uuid, text)',
    'kfj_review_content_flag(text, uuid, uuid, text, text)',
    'kfj_list_moderation_data(text)',
    'kfj_mark_system_verified(text, uuid, text)',
    'kfj_submit_region_rating(text, text, uuid, integer, text)',
    'kfj_store_media(text, text, uuid, text, text)',
    'kfj_get_media(text, text)',
    'kfj_register_upload(text, uuid, text, text, text)',
    'kfj_gc_expired_uploads(text)',
    'kfj_claim_profile_upload(text, uuid, text, text)',
    'kfj_list_notifications(text, uuid, integer)',
    'kfj_list_website_accounts(text)',
    'kfj_website_account_upsert(text, jsonb)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, authenticated', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO anon, service_role', fn);
  END LOOP;
END
$$;

COMMIT;
