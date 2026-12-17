-- 0012_rpc_overload_cleanup.sql
--
-- Production bug 2026-12-17: voting failed with toast "Gagal memproses
-- dukungan laporan." Vercel runtime errors show supabase_error
-- operation=toggle_vote code=PGRST203 (7 events, 2 users, first seen right
-- after the 0011 deploy); submit_rating hit the same code. PGRST203 means
-- PostgREST cannot choose between overloaded functions: the live database
-- still carries pre-0011 overloads (different argument types) next to the
-- canonical signatures, and JSON arguments match both.
--
-- Fix: drop every overload of the bridge RPCs the app calls except the
-- exact canonical signatures, then re-assert grants. Covers all 29
-- kfj_* RPCs referenced from src/, not only the 20 in the 0011 grant list.
--
-- Robustness (reviewer QA): signature resolution uses to_regprocedure,
-- which returns NULL instead of raising when a canonical signature is
-- absent, so a missing/renamed function is skipped with a NOTICE instead
-- of rolling back the whole migration. Overloads with dependents
-- (pg_depend deptype 'n', e.g. views) are skipped with a NOTICE rather
-- than failing the DROP. Idempotent and rerunnable. The app already
-- calls the canonical signatures, so applying this alone restores
-- vote/rating in production; no code deploy is required first.
--
-- Pre/post verification (read-only, run in SQL Editor):
--   SELECT p.proname, p.oid::regprocedure AS signature
--   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--   WHERE n.nspname = 'public' AND p.proname LIKE 'kfj\_%'
--   ORDER BY 1, 2;
-- After this migration every kfj_* name must appear exactly once.

BEGIN;

DO $$
DECLARE
  canon record;
  fn record;
  v_canonical_oid oid;
BEGIN
  FOR canon IN
    SELECT * FROM (VALUES
    ('kfj_ensure_profile', 'public.kfj_ensure_profile(text, uuid, text, text, text, text, text, text)'),
    ('kfj_create_report', 'public.kfj_create_report(text, jsonb)'),
    ('kfj_edit_report_content', 'public.kfj_edit_report_content(text, uuid, uuid, timestamptz, text, text)'),
    ('kfj_toggle_vote', 'public.kfj_toggle_vote(text, uuid, uuid, integer)'),
    ('kfj_add_comment', 'public.kfj_add_comment(text, uuid, uuid, text, uuid)'),
    ('kfj_update_report_status', 'public.kfj_update_report_status(text, uuid, uuid, text, text, text, jsonb)'),
    ('kfj_hide_comment', 'public.kfj_hide_comment(text, uuid, uuid, text, text)'),
    ('kfj_create_content_flag', 'public.kfj_create_content_flag(text, uuid, text, uuid, text)'),
    ('kfj_review_content_flag', 'public.kfj_review_content_flag(text, uuid, uuid, text, text)'),
    ('kfj_list_moderation_data', 'public.kfj_list_moderation_data(text)'),
    ('kfj_mark_system_verified', 'public.kfj_mark_system_verified(text, uuid, text)'),
    ('kfj_submit_region_rating', 'public.kfj_submit_region_rating(text, text, uuid, integer, text)'),
    ('kfj_store_media', 'public.kfj_store_media(text, text, uuid, text, text)'),
    ('kfj_get_media', 'public.kfj_get_media(text, text)'),
    ('kfj_register_upload', 'public.kfj_register_upload(text, uuid, text, text, text)'),
    ('kfj_gc_expired_uploads', 'public.kfj_gc_expired_uploads(text)'),
    ('kfj_claim_profile_upload', 'public.kfj_claim_profile_upload(text, uuid, text, text)'),
    ('kfj_list_notifications', 'public.kfj_list_notifications(text, uuid, integer)'),
    ('kfj_list_website_accounts', 'public.kfj_list_website_accounts(text)'),
    ('kfj_website_account_upsert', 'public.kfj_website_account_upsert(text, jsonb)'),
    ('kfj_admin_set_profile_role', 'public.kfj_admin_set_profile_role(text, uuid, text)'),
    ('kfj_list_non_dummy_profiles', 'public.kfj_list_non_dummy_profiles(text)'),
    ('kfj_create_notification', 'public.kfj_create_notification(text, uuid, uuid, text, text, text, uuid, text, uuid, text, integer, integer, integer)'),
    ('kfj_mark_notifications_read', 'public.kfj_mark_notifications_read(text, uuid, uuid)'),
    ('kfj_consume_rate_limit', 'public.kfj_consume_rate_limit(text, text, integer, integer)'),
    ('kfj_update_profile', 'public.kfj_update_profile(text, uuid, text, text, text, text, text, boolean, text, boolean)'),
    ('kfj_set_region_follows', 'public.kfj_set_region_follows(text, uuid, text[])'),
    ('kfj_get_region_follows', 'public.kfj_get_region_follows(text, uuid)'),
    ('kfj_notify_region_followers', 'public.kfj_notify_region_followers(text, uuid, uuid, text, text, text, text, text, integer, integer)')
    ) AS t(proname, signature)
  LOOP
    v_canonical_oid := to_regprocedure(canon.signature)::oid;
    IF v_canonical_oid IS NULL THEN
      RAISE NOTICE '0012: canonical % not found live, skipping %',
        canon.signature, canon.proname;
      CONTINUE;
    END IF;

    FOR fn IN
      SELECT p.oid AS fn_oid, p.oid::regprocedure AS signature
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname = canon.proname
        AND p.oid <> v_canonical_oid
    LOOP
      IF EXISTS (
        SELECT 1 FROM pg_depend d
        WHERE d.refobjid = fn.fn_oid AND d.deptype = 'n'
      ) THEN
        RAISE NOTICE '0012: % has dependents, not dropping', fn.signature;
        CONTINUE;
      END IF;
      RAISE NOTICE '0012: dropping stale overload %', fn.signature;
      EXECUTE format('DROP FUNCTION %s', fn.signature);
    END LOOP;

    EXECUTE format(
      'REVOKE ALL ON FUNCTION %s FROM PUBLIC, authenticated', canon.signature);
    EXECUTE format(
      'GRANT EXECUTE ON FUNCTION %s TO anon, service_role', canon.signature);
  END LOOP;
END
$$;

COMMIT;
