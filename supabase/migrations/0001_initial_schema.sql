-- 0001_initial_schema.sql
-- Core schema for Komplain Fasilitas Jawa Barat (9 tables + views + triggers + indexes)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Enumerated types
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
    CREATE TYPE public.user_role AS ENUM ('user', 'moderator', 'admin');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'region_type') THEN
    CREATE TYPE public.region_type AS ENUM ('kabupaten', 'kota');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'report_status') THEN
    CREATE TYPE public.report_status AS ENUM ('baru', 'terverifikasi', 'ditangani', 'selesai', 'disembunyikan');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'photo_kind') THEN
    CREATE TYPE public.photo_kind AS ENUM ('awal', 'susulan', 'bukti_selesai');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'content_report_target') THEN
    CREATE TYPE public.content_report_target AS ENUM ('report', 'comment');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'content_report_state') THEN
    CREATE TYPE public.content_report_state AS ENUM ('open', 'reviewed', 'dismissed');
  END IF;
END
$$;

-- 2. Core tables
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text UNIQUE NOT NULL CHECK (char_length(trim(username)) BETWEEN 3 AND 40),
  display_name text NOT NULL CHECK (char_length(trim(display_name)) BETWEEN 2 AND 80),
  role public.user_role NOT NULL DEFAULT 'user',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.regions (
  id serial PRIMARY KEY,
  slug text UNIQUE NOT NULL,
  name text NOT NULL,
  display_name text NOT NULL,
  type public.region_type NOT NULL,
  tile_x smallint NOT NULL,
  tile_y smallint NOT NULL,
  UNIQUE (tile_x, tile_y)
);

CREATE TABLE IF NOT EXISTS public.categories (
  id serial PRIMARY KEY,
  slug text UNIQUE NOT NULL,
  name text NOT NULL,
  icon text NOT NULL,
  examples text NOT NULL DEFAULT '',
  sort_order smallint NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  region_id integer NOT NULL REFERENCES public.regions(id) ON DELETE RESTRICT,
  category_id integer NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 8 AND 160),
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 15 AND 4000),
  status public.report_status NOT NULL DEFAULT 'baru',
  district_name text CHECK (district_name IS NULL OR char_length(district_name) <= 80),
  location_label text CHECK (location_label IS NULL OR char_length(location_label) <= 140),
  is_seed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  CONSTRAINT resolved_requires_timestamp CHECK (
    (status = 'selesai' AND resolved_at IS NOT NULL) OR (status <> 'selesai')
  )
);

CREATE TABLE IF NOT EXISTS public.report_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
  uploader_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  storage_path text NOT NULL,
  thumb_path text,
  kind public.photo_kind NOT NULL DEFAULT 'awal',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.votes (
  report_id uuid NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (report_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 2 AND 1500),
  is_hidden boolean NOT NULL DEFAULT false,
  hidden_reason text,
  hidden_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  hidden_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
  from_status public.report_status,
  to_status public.report_status NOT NULL,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.content_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_type public.content_report_target NOT NULL,
  target_id uuid NOT NULL,
  reason text NOT NULL CHECK (char_length(trim(reason)) BETWEEN 5 AND 500),
  state public.content_report_state NOT NULL DEFAULT 'open',
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (reporter_id, target_type, target_id)
);

-- 3. Indexes for feed, search, stats, and rate limiting
CREATE INDEX IF NOT EXISTS idx_reports_region_status_seed
  ON public.reports (region_id, status, is_seed);
CREATE INDEX IF NOT EXISTS idx_reports_category
  ON public.reports (category_id);
CREATE INDEX IF NOT EXISTS idx_reports_created_at
  ON public.reports (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_author_created
  ON public.reports (author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_report_created
  ON public.comments (report_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_comments_author_created
  ON public.comments (author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_status_history_report_created
  ON public.status_history (report_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_report_photos_report
  ON public.report_photos (report_id);
CREATE INDEX IF NOT EXISTS idx_content_reports_state_created
  ON public.content_reports (state, created_at DESC);

-- 4. Triggers
CREATE OR REPLACE FUNCTION public.touch_reports_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_reports_updated_at ON public.reports;
CREATE TRIGGER trg_reports_updated_at
  BEFORE UPDATE ON public.reports
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_reports_updated_at();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  base_username text;
BEGIN
  base_username := regexp_replace(
    lower(coalesce(NEW.raw_user_meta_data ->> 'username', split_part(coalesce(NEW.email, 'warga'), '@', 1))),
    '[^a-z0-9._-]',
    '',
    'g'
  );
  IF char_length(base_username) < 3 THEN
    base_username := 'warga_' || substr(NEW.id::text, 1, 6);
  END IF;

  INSERT INTO public.profiles (id, username, display_name, role)
  VALUES (
    NEW.id,
    base_username || '_' || substr(NEW.id::text, 1, 4),
    coalesce(nullif(trim(NEW.raw_user_meta_data ->> 'display_name'), ''), 'Warga Jabar'),
    'user'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

CREATE OR REPLACE FUNCTION public.prevent_profile_role_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    IF auth.role() <> 'service_role' AND NOT EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin'
    ) THEN
      RAISE EXCEPTION 'Hanya admin atau service role yang dapat mengubah peran pengguna.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_profile_role_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_profile_role_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_profile_role_escalation();

-- 5. Derived views (single source of truth, no drift counters)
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
    ln(1 + COALESCE(v.vote_count, 0)) * 2.0
    + LEAST(GREATEST(EXTRACT(EPOCH FROM (now() - r.created_at)) / 86400.0, 0), 30.0) / 10.0
    + CASE WHEN r.status = 'terverifikasi' THEN 1.0 ELSE 0.0 END
    + CASE WHEN COALESCE(p.has_photo, false) THEN 0.5 ELSE 0.0 END
  )::double precision AS urgency_score
FROM public.reports r
LEFT JOIN (
  SELECT report_id, COUNT(*)::integer AS vote_count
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

-- Public region statistics strictly exclude is_seed and disembunyikan
CREATE OR REPLACE VIEW public.public_region_stats
WITH (security_invoker = true) AS
WITH real_reports AS (
  SELECT *
  FROM public.report_summaries
  WHERE is_seed = false AND status <> 'disembunyikan'
),
dominant_cats AS (
  SELECT DISTINCT ON (rr.region_id)
    rr.region_id,
    cat.slug AS dominant_category_slug,
    cat.name AS dominant_category_name
  FROM real_reports rr
  JOIN public.categories cat ON cat.id = rr.category_id
  WHERE rr.status IN ('baru', 'terverifikasi', 'ditangani')
  GROUP BY rr.region_id, cat.slug, cat.name
  ORDER BY rr.region_id, COUNT(*) DESC, cat.slug ASC
)
SELECT
  reg.id AS region_id,
  reg.slug AS region_slug,
  reg.name AS region_name,
  reg.display_name AS region_display_name,
  reg.type AS region_type,
  reg.tile_x,
  reg.tile_y,
  COUNT(rr.id)::integer AS total_reports,
  COUNT(rr.id) FILTER (WHERE rr.status IN ('baru', 'terverifikasi', 'ditangani'))::integer AS active_reports,
  COUNT(rr.id) FILTER (WHERE rr.status = 'selesai')::integer AS resolved_reports,
  CASE
    WHEN COUNT(rr.id) = 0 THEN NULL
    ELSE ROUND((COUNT(rr.id) FILTER (WHERE rr.status = 'selesai')::numeric / COUNT(rr.id)::numeric) * 100.0, 1)
  END AS resolved_pct,
  COALESCE(
    AVG(rr.urgency_score) FILTER (WHERE rr.status IN ('baru', 'terverifikasi', 'ditangani')),
    0
  )::double precision AS avg_active_urgency,
  dc.dominant_category_slug,
  dc.dominant_category_name,
  COUNT(rr.id) FILTER (WHERE rr.created_at >= now() - interval '30 days')::integer AS reports_last_30d,
  COUNT(rr.id) FILTER (
    WHERE rr.created_at >= now() - interval '60 days'
      AND rr.created_at < now() - interval '30 days'
  )::integer AS reports_prev_30d,
  CASE
    WHEN COUNT(rr.id) FILTER (WHERE rr.status = 'selesai' AND rr.resolved_at IS NOT NULL) < 5 THEN NULL
    ELSE ROUND(
      PERCENTILE_CONT(0.5) WITHIN GROUP (
        ORDER BY EXTRACT(EPOCH FROM (rr.resolved_at - rr.created_at)) / 86400.0
      ) FILTER (WHERE rr.status = 'selesai' AND rr.resolved_at IS NOT NULL)::numeric,
      1
    )
  END AS median_resolution_days
FROM public.regions reg
LEFT JOIN real_reports rr ON rr.region_id = reg.id
LEFT JOIN dominant_cats dc ON dc.region_id = reg.id
GROUP BY reg.id, reg.slug, reg.name, reg.display_name, reg.type, reg.tile_x, reg.tile_y, dc.dominant_category_slug, dc.dominant_category_name;
