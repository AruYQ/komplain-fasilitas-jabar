-- 0014_edit_report_photos.sql
--
-- Authors may replace/add/remove the initial ('awal') photos of their own
-- non-seed report while it is 'baru' or 'terverifikasi', from the same
-- edit dialog as title/body. kfj_edit_report_content gains an optional
-- p_photos jsonb parameter:
--   NULL  -> photos unchanged (text-only edit, previous behaviour)
--   array -> desired final set of initial photos, max 3 like create.
--            Entries that already are this report's initial photos (same
--            storage_path + thumb_path) are kept; every other entry must
--            be an unused, unexpired upload owned by the author and is
--            claimed via private.kfj_claim_uploads (same registry claim
--            as create), so another citizen's photo, a ghost URL, or an
--            already-used upload fails the whole edit atomically.
--            Removed photos are deleted from report_photos and their
--            registry entries expired (when nothing else references the
--            path) so orphan GC deletes the files.
-- A photo change is always substantive: non-author votes are reset and a
-- 'terverifikasi' report returns to 'baru' for re-verification, even if
-- no vote/comment had arrived yet. Text-only substantive edits keep the
-- 0011 rule (reset only once other citizens voted/commented). Every edit
-- still writes report_edit_history, now including the initial-photo
-- storage paths before/after, and optimistic concurrency on
-- p_expected_updated_at is unchanged.
--
-- Rollout: the new parameter changes the function signature, so the old
-- 6-argument overload is dropped and only the 7-argument one remains
-- (two overloads would make PostgREST calls ambiguous, PGRST203, see
-- 0012). The app always sends p_photos (null when unchanged), so this
-- migration must be applied BEFORE or WITH the app release that ships
-- the photo-edit code, never after: new app + old RPC fails edit calls,
-- old app + new RPC also fails (missing argument). Apply in the
-- Supabase SQL Editor, then deploy/merge the app immediately after;
-- report editing is briefly unavailable between the two steps, nothing
-- else is affected.
--
-- Pre/post verification (read-only, run in SQL Editor):
--   SELECT p.oid::regprocedure AS signature
--   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--   WHERE n.nspname = 'public' AND p.proname = 'kfj_edit_report_content';
-- After this migration exactly one row:
--   kfj_edit_report_content(text, uuid, uuid, timestamp with time zone,
--                           text, text, jsonb)

BEGIN;

ALTER TABLE public.report_edit_history
  ADD COLUMN IF NOT EXISTS previous_photos jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS new_photos jsonb NOT NULL DEFAULT '[]'::jsonb;

DROP FUNCTION IF EXISTS public.kfj_edit_report_content(text, uuid, uuid, timestamptz, text, text);
DROP FUNCTION IF EXISTS public.kfj_edit_report_content(text, uuid, uuid, timestamptz, text, text, jsonb);
CREATE FUNCTION public.kfj_edit_report_content(
  p_secret text, p_report_id uuid, p_author_id uuid,
  p_expected_updated_at timestamptz, p_title text, p_body text,
  p_photos jsonb DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
DECLARE
  v_report public.reports%ROWTYPE;
  v_text_substantive boolean;
  v_photos_changed boolean := false;
  v_substantive boolean;
  v_non_author_votes integer;
  v_has_comments boolean;
  v_reset_votes boolean;
  v_reset integer := 0;
  v_now timestamptz;
  v_current_paths text[];
  v_desired_paths text[];
  v_added jsonb;
  v_photo jsonb;
  v_ordinal integer;
  v_photos jsonb;
  v_primary jsonb;
  v_vote_count integer;
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);
  IF p_title IS NULL OR char_length(p_title) NOT BETWEEN 8 AND 160
     OR p_body IS NULL OR char_length(p_body) NOT BETWEEN 15 AND 4000
     OR p_expected_updated_at IS NULL THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Invalid report content';
  END IF;
  IF p_photos IS NOT NULL THEN
    IF jsonb_typeof(p_photos) <> 'array' OR jsonb_array_length(p_photos) > 3 THEN
      RAISE invalid_parameter_value USING MESSAGE = 'Maksimal 3 foto awal per laporan.';
    END IF;
    -- Same shape rules as create (app validates too; never trust it):
    -- string paths, no seed/example media, no duplicates.
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_photos) AS e(value)
      WHERE jsonb_typeof(e.value) <> 'object'
         OR coalesce(e.value ->> 'storage_path', '') = ''
         OR coalesce(e.value ->> 'thumb_path', '') = ''
         OR e.value ->> 'storage_path' LIKE '/examples/%'
         OR e.value ->> 'thumb_path' LIKE '/examples/%'
    ) OR (
      SELECT count(*) <> count(DISTINCT e.value ->> 'storage_path')
      FROM jsonb_array_elements(p_photos) AS e(value)
    ) THEN
      RAISE invalid_parameter_value
        USING MESSAGE = 'Foto contoh atau foto duplikat tidak dapat dipakai sebagai bukti laporan.';
    END IF;
  END IF;

  SELECT * INTO v_report FROM public.reports
  WHERE id = p_report_id AND author_id = p_author_id AND status <> 'disembunyikan'
  FOR UPDATE;
  IF NOT FOUND THEN RAISE no_data_found USING MESSAGE = 'Report not found'; END IF;
  IF v_report.is_seed OR v_report.status NOT IN ('baru', 'terverifikasi')
     OR v_report.updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RAISE serialization_failure USING MESSAGE = 'Report has changed or cannot be edited';
  END IF;

  SELECT coalesce(array_agg(storage_path ORDER BY created_at, id), '{}')
    INTO v_current_paths
  FROM public.report_photos
  WHERE report_id = p_report_id AND kind = 'awal';

  IF p_photos IS NOT NULL THEN
    SELECT coalesce(array_agg(e.value ->> 'storage_path' ORDER BY e.ord), '{}')
      INTO v_desired_paths
    FROM jsonb_array_elements(p_photos) WITH ORDINALITY AS e(value, ord);
    -- Entries matching a current initial photo (path + thumb) are kept;
    -- everything else is a new upload that must be claimed below.
    SELECT coalesce(jsonb_agg(e.value ORDER BY e.ord), '[]'::jsonb) INTO v_added
    FROM jsonb_array_elements(p_photos) WITH ORDINALITY AS e(value, ord)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.report_photos rp
      WHERE rp.report_id = p_report_id AND rp.kind = 'awal'
        AND rp.storage_path = e.value ->> 'storage_path'
        AND rp.thumb_path IS NOT DISTINCT FROM e.value ->> 'thumb_path'
    );
    v_photos_changed :=
      jsonb_array_length(v_added) > 0
      OR EXISTS (
        SELECT 1 FROM unnest(v_current_paths) AS cur(path)
        WHERE NOT (cur.path = ANY (v_desired_paths))
      );
  ELSE
    v_desired_paths := v_current_paths;
    v_added := '[]'::jsonb;
  END IF;

  v_text_substantive :=
    lower(regexp_replace(v_report.title, '[^[:alnum:]]+', ' ', 'g'))
      IS DISTINCT FROM lower(regexp_replace(p_title, '[^[:alnum:]]+', ' ', 'g'))
    OR lower(regexp_replace(v_report.body, '[^[:alnum:]]+', ' ', 'g'))
      IS DISTINCT FROM lower(regexp_replace(p_body, '[^[:alnum:]]+', ' ', 'g'));
  v_substantive := v_text_substantive OR v_photos_changed;
  SELECT count(*) INTO v_non_author_votes FROM public.votes
  WHERE report_id = p_report_id AND user_id <> p_author_id;
  SELECT EXISTS (SELECT 1 FROM public.comments WHERE report_id = p_report_id AND is_hidden = false)
    INTO v_has_comments;
  v_reset_votes := v_photos_changed
    OR (v_text_substantive AND (v_non_author_votes > 0 OR v_has_comments));

  v_now := greatest(clock_timestamp(), v_report.updated_at + interval '1 microsecond');

  IF v_photos_changed THEN
    -- Claim first: a foreign/ghost/used upload raises here and rolls the
    -- whole edit back before any photo row changes.
    PERFORM private.kfj_claim_uploads(p_author_id, v_added, 'awal', p_report_id);

    DELETE FROM public.report_photos
    WHERE report_id = p_report_id AND kind = 'awal'
      AND NOT (storage_path = ANY (v_desired_paths));

    v_ordinal := 0;
    FOR v_photo IN SELECT value FROM jsonb_array_elements(v_added) LOOP
      v_ordinal := v_ordinal + 1;
      INSERT INTO public.report_photos
        (report_id, uploader_id, storage_path, thumb_path, blur_data_url, kind, created_at)
      VALUES (p_report_id, p_author_id, v_photo ->> 'storage_path', v_photo ->> 'thumb_path',
              nullif(v_photo ->> 'blur_data_url', ''), 'awal',
              v_now + (v_ordinal * interval '1 microsecond'));
    END LOOP;

    -- Expire registry entries of removed photos so orphan GC deletes the
    -- files; skip paths another photo row still references.
    UPDATE public.upload_registry u
    SET used_at = NULL, used_by_report_id = NULL, expires_at = v_now
    WHERE u.used_by_report_id = p_report_id
      AND u.storage_path = ANY (v_current_paths)
      AND NOT (u.storage_path = ANY (v_desired_paths))
      AND NOT EXISTS (
        SELECT 1 FROM public.report_photos rp WHERE rp.storage_path = u.storage_path
      );
  END IF;

  IF v_reset_votes THEN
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
    (report_id, editor_id, previous_title, previous_body, new_title, new_body,
     previous_photos, new_photos, substantive, reset_vote_count)
  VALUES (p_report_id, p_author_id, v_report.title, v_report.body, p_title, p_body,
          to_jsonb(v_current_paths), to_jsonb(v_desired_paths), v_substantive, v_reset);

  UPDATE public.reports
  SET title = p_title, body = p_body, updated_at = v_now,
      edited_at = v_now, edit_count = edit_count + 1
  WHERE id = p_report_id
  RETURNING * INTO v_report;

  SELECT coalesce(jsonb_agg(photo_json ORDER BY created_at, id), '[]'::jsonb)
    INTO v_photos
  FROM (
    SELECT id, created_at, jsonb_build_object(
      'id', id,
      'storagePath', storage_path,
      'thumbPath', coalesce(thumb_path, storage_path),
      'blurDataUrl', blur_data_url,
      'kind', kind,
      'uploaderId', coalesce(uploader_id::text, 'system'),
      'createdAt', created_at
    ) AS photo_json
    FROM public.report_photos
    WHERE report_id = p_report_id
  ) sub;
  SELECT photo_json INTO v_primary
  FROM (
    SELECT jsonb_build_object(
      'id', id,
      'storagePath', storage_path,
      'thumbPath', coalesce(thumb_path, storage_path),
      'blurDataUrl', blur_data_url,
      'kind', kind,
      'uploaderId', coalesce(uploader_id::text, 'system'),
      'createdAt', created_at
    ) AS photo_json
    FROM public.report_photos
    WHERE report_id = p_report_id
    ORDER BY (kind = 'awal') DESC, created_at, id
    LIMIT 1
  ) sub;
  SELECT greatest(0, coalesce(sum(value), 0))::integer INTO v_vote_count
  FROM public.votes WHERE report_id = p_report_id;

  RETURN jsonb_build_object(
    'title', v_report.title, 'body', v_report.body, 'status', v_report.status,
    'updatedAt', v_report.updated_at,
    'editedAt', v_report.edited_at, 'editCount', v_report.edit_count,
    'voteCount', v_vote_count,
    'hasPhoto', jsonb_array_length(v_photos) > 0,
    'primaryPhoto', v_primary,
    'photos', v_photos
  );
END;
$$;

REVOKE ALL ON FUNCTION public.kfj_edit_report_content(text, uuid, uuid, timestamptz, text, text, jsonb)
  FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.kfj_edit_report_content(text, uuid, uuid, timestamptz, text, text, jsonb)
  TO anon, service_role;

COMMIT;
