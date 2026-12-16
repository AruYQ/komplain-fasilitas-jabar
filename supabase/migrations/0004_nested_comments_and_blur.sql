-- 0004_nested_comments_and_blur.sql
-- Adds threaded comment replies (parent_id) and Instagram-style blur placeholder (blur_data_url)

ALTER TABLE public.comments
  ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES public.comments(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_comments_parent_id
  ON public.comments (parent_id);

ALTER TABLE public.report_photos
  ADD COLUMN IF NOT EXISTS blur_data_url text;
