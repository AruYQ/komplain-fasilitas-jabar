-- 0002_rls_and_storage.sql
-- Strict Row Level Security across all 9 tables + EXIF-stripped photo storage policies

-- 1. Helper function to check moderator/admin role safely
CREATE OR REPLACE FUNCTION public.is_moderator()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('moderator', 'admin')
  );
$$;

-- 2. Enable RLS on ALL 9 core tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.regions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;

-- 3. profiles policies
CREATE POLICY "profiles_public_read"
  ON public.profiles FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "profiles_self_update"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- 4. regions & categories policies (read-only public reference tables)
CREATE POLICY "regions_public_read"
  ON public.regions FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "categories_public_read"
  ON public.categories FOR SELECT
  TO anon, authenticated
  USING (true);

-- 5. reports policies
CREATE POLICY "reports_public_read"
  ON public.reports FOR SELECT
  TO anon, authenticated
  USING (
    status <> 'disembunyikan'
    OR auth.uid() = author_id
    OR public.is_moderator()
  );

CREATE POLICY "reports_authenticated_insert"
  ON public.reports FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = author_id
    AND status = 'baru'
    AND is_seed = false
    AND resolved_at IS NULL
  );

CREATE POLICY "reports_owner_update_own_draft"
  ON public.reports FOR UPDATE
  TO authenticated
  USING (
    auth.uid() = author_id
    AND status = 'baru'
  )
  WITH CHECK (
    auth.uid() = author_id
    AND status = 'baru'
    AND is_seed = false
    AND resolved_at IS NULL
  );

CREATE POLICY "reports_moderator_update"
  ON public.reports FOR UPDATE
  TO authenticated
  USING (public.is_moderator())
  WITH CHECK (public.is_moderator());

-- 6. report_photos policies
CREATE POLICY "report_photos_public_read"
  ON public.report_photos FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.reports r
      WHERE r.id = report_id
        AND (r.status <> 'disembunyikan' OR r.author_id = auth.uid() OR public.is_moderator())
    )
  );

CREATE POLICY "report_photos_authenticated_insert"
  ON public.report_photos FOR INSERT
  TO authenticated
  WITH CHECK (
    uploader_id = auth.uid()
    AND (
      (
        kind = 'awal'
        AND EXISTS (
          SELECT 1 FROM public.reports r
          WHERE r.id = report_id AND r.author_id = auth.uid()
        )
      )
      OR (
        kind = 'susulan'
        AND EXISTS (
          SELECT 1 FROM public.reports r
          WHERE r.id = report_id AND r.status <> 'disembunyikan'
        )
      )
      OR (
        kind = 'bukti_selesai'
        AND public.is_moderator()
      )
    )
  );

CREATE POLICY "report_photos_moderator_delete"
  ON public.report_photos FOR DELETE
  TO authenticated
  USING (public.is_moderator());

-- 7. votes policies (idempotent 1 vote per user enforced by PK)
CREATE POLICY "votes_public_read"
  ON public.votes FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.reports r
      WHERE r.id = report_id AND r.status <> 'disembunyikan'
    )
  );

CREATE POLICY "votes_authenticated_insert"
  ON public.votes FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.reports r
      WHERE r.id = report_id AND r.status <> 'disembunyikan'
    )
  );

CREATE POLICY "votes_authenticated_delete_own"
  ON public.votes FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 8. comments policies
CREATE POLICY "comments_public_read"
  ON public.comments FOR SELECT
  TO anon, authenticated
  USING (
    (
      is_hidden = false
      AND EXISTS (
        SELECT 1 FROM public.reports r
        WHERE r.id = report_id AND r.status <> 'disembunyikan'
      )
    )
    OR public.is_moderator()
  );

CREATE POLICY "comments_authenticated_insert"
  ON public.comments FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = author_id
    AND is_hidden = false
    AND hidden_reason IS NULL
    AND hidden_by IS NULL
    AND hidden_at IS NULL
    AND EXISTS (
      SELECT 1 FROM public.reports r
      WHERE r.id = report_id AND r.status <> 'disembunyikan'
    )
  );

CREATE POLICY "comments_moderator_update"
  ON public.comments FOR UPDATE
  TO authenticated
  USING (public.is_moderator())
  WITH CHECK (public.is_moderator());

-- 9. status_history policies
CREATE POLICY "status_history_public_read"
  ON public.status_history FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.reports r
      WHERE r.id = report_id
        AND (r.status <> 'disembunyikan' OR public.is_moderator())
    )
  );

CREATE POLICY "status_history_moderator_insert"
  ON public.status_history FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_moderator()
    AND actor_id = auth.uid()
  );

-- 10. content_reports policies
CREATE POLICY "content_reports_own_or_moderator_read"
  ON public.content_reports FOR SELECT
  TO authenticated
  USING (
    auth.uid() = reporter_id
    OR public.is_moderator()
  );

CREATE POLICY "content_reports_authenticated_insert"
  ON public.content_reports FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = reporter_id
    AND state = 'open'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
  );

CREATE POLICY "content_reports_moderator_update"
  ON public.content_reports FOR UPDATE
  TO authenticated
  USING (public.is_moderator())
  WITH CHECK (public.is_moderator());

-- 11. Supabase Storage bucket & policies (EXIF-stripped photos uploaded via server)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'report-photos',
  'report-photos',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY "storage_report_photos_public_read"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'report-photos');

CREATE POLICY "storage_report_photos_authenticated_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'report-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "storage_report_photos_moderator_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'report-photos'
    AND public.is_moderator()
  );
