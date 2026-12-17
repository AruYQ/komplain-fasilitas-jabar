-- 0012_rpc_overload_cleanup.sql
--
-- Production bug 2026-12-17: voting failed with toast "Gagal memproses
-- dukungan laporan." Vercel runtime errors show supabase_error
-- operation=toggle_vote code=PGRST203 (7 events, 2 users, first seen right
-- after the 0011 deploy); submit_rating hit the same code. PGRST203 means
-- PostgREST cannot choose between overloaded functions: the live database
-- still carries pre-0011 overloads (different argument types) next to the
-- canonical signatures 0011 created, and JSON arguments match both.
--
-- Fix: drop every overload of the canonical bridge RPCs except the exact
-- signatures the app calls (the 0011 grant list), then re-assert grants.
-- Idempotent: safe to rerun; a no-op when only canonical functions exist.
-- Apply BEFORE merging the accompanying code/docs PR is not required: the
-- app already calls the canonical signatures, so this alone restores vote
-- and rating in production.

BEGIN;

DO $$
DECLARE
  fn record;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure AS signature
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
      'kfj_ensure_profile',
      'kfj_create_report',
      'kfj_edit_report_content',
      'kfj_toggle_vote',
      'kfj_add_comment',
      'kfj_update_report_status',
      'kfj_hide_comment',
      'kfj_create_content_flag',
      'kfj_review_content_flag',
      'kfj_list_moderation_data',
      'kfj_mark_system_verified',
      'kfj_submit_region_rating',
      'kfj_store_media',
      'kfj_get_media',
      'kfj_register_upload',
      'kfj_gc_expired_uploads',
      'kfj_claim_profile_upload',
      'kfj_list_notifications',
      'kfj_list_website_accounts',
      'kfj_website_account_upsert'
      )
      AND p.oid NOT IN (
      'public.kfj_ensure_profile(text, uuid, text, text, text, text, text, text)'::regprocedure::oid,
      'public.kfj_create_report(text, jsonb)'::regprocedure::oid,
      'public.kfj_edit_report_content(text, uuid, uuid, timestamptz, text, text)'::regprocedure::oid,
      'public.kfj_toggle_vote(text, uuid, uuid, integer)'::regprocedure::oid,
      'public.kfj_add_comment(text, uuid, uuid, text, uuid)'::regprocedure::oid,
      'public.kfj_update_report_status(text, uuid, uuid, text, text, text, jsonb)'::regprocedure::oid,
      'public.kfj_hide_comment(text, uuid, uuid, text, text)'::regprocedure::oid,
      'public.kfj_create_content_flag(text, uuid, text, uuid, text)'::regprocedure::oid,
      'public.kfj_review_content_flag(text, uuid, uuid, text, text)'::regprocedure::oid,
      'public.kfj_list_moderation_data(text)'::regprocedure::oid,
      'public.kfj_mark_system_verified(text, uuid, text)'::regprocedure::oid,
      'public.kfj_submit_region_rating(text, text, uuid, integer, text)'::regprocedure::oid,
      'public.kfj_store_media(text, text, uuid, text, text)'::regprocedure::oid,
      'public.kfj_get_media(text, text)'::regprocedure::oid,
      'public.kfj_register_upload(text, uuid, text, text, text)'::regprocedure::oid,
      'public.kfj_gc_expired_uploads(text)'::regprocedure::oid,
      'public.kfj_claim_profile_upload(text, uuid, text, text)'::regprocedure::oid,
      'public.kfj_list_notifications(text, uuid, integer)'::regprocedure::oid,
      'public.kfj_list_website_accounts(text)'::regprocedure::oid,
      'public.kfj_website_account_upsert(text, jsonb)'::regprocedure::oid
      )
  LOOP
    EXECUTE format('DROP FUNCTION %s', fn.signature);
  END LOOP;
END
$$;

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
