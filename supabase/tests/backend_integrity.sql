-- Backend integrity assertions for migration 0011.
-- Run inside a rolled-back transaction against a migrated database:
--   psql "$DATABASE_URL" -f supabase/tests/backend_integrity.sql
-- It only reads catalog metadata; it never writes production data.
BEGIN;

DO $$
DECLARE
  missing text;
BEGIN
  SELECT string_agg(name, ', ') INTO missing
  FROM unnest(ARRAY[
    'kfj_add_comment', 'kfj_create_content_flag', 'kfj_create_report',
    'kfj_ensure_profile', 'kfj_hide_comment', 'kfj_list_moderation_data',
    'kfj_mark_system_verified', 'kfj_review_content_flag', 'kfj_store_media',
    'kfj_submit_region_rating', 'kfj_toggle_vote', 'kfj_update_report_status',
    'kfj_register_upload', 'kfj_gc_expired_uploads', 'kfj_get_media',
    'kfj_claim_profile_upload', 'kfj_list_notifications',
    'kfj_edit_report_content', 'kfj_consume_rate_limit',
    'kfj_list_website_accounts', 'kfj_website_account_upsert'
  ]) AS name
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = name
  );
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: RPC definitions missing: %', missing;
  END IF;
  RAISE NOTICE 'PASS: core RPC definitions present';
END
$$;

DO $$
BEGIN
  IF to_regprocedure('public.kfj_list_website_accounts(text)') IS NULL THEN
    RAISE EXCEPTION 'FAIL: kfj_list_website_accounts(text) missing';
  END IF;
  IF to_regprocedure('public.kfj_website_account_upsert(text,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'FAIL: kfj_website_account_upsert(text,jsonb) missing';
  END IF;
  IF to_regprocedure(
       'public.kfj_website_account_upsert(text,uuid,text,text,text,text,text,text,text)'
     ) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: wrong-contract website-account overload still present';
  END IF;
  RAISE NOTICE 'PASS: website-account RPC signatures canonical';
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables
                 WHERE table_schema = 'public' AND table_name = 'report_edit_history') THEN
    RAISE EXCEPTION 'FAIL: report_edit_history missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables
                 WHERE table_schema = 'public' AND table_name = 'upload_registry') THEN
    RAISE EXCEPTION 'FAIL: upload_registry missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables
                 WHERE table_schema = 'public' AND table_name = 'moderation_audit') THEN
    RAISE EXCEPTION 'FAIL: moderation_audit missing';
  END IF;
  IF EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'report-photos' AND public) THEN
    RAISE EXCEPTION 'FAIL: report-photos bucket is still public';
  END IF;
  RAISE NOTICE 'PASS: integrity tables present, bucket private';
END
$$;

ROLLBACK;
