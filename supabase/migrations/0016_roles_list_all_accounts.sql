-- 0016_roles_list_all_accounts.sql
--
-- Fix Admin -> Roles silently hiding real accounts. Migration 0015
-- listed only Google profiles or website profiles backed by a verified
-- website account, and the app additionally dropped any provider other
-- than google/website. That hid, among others:
--   * the owner's own account (provider 'supabase', role admin),
--   * website accounts that are active but whose email is not verified
--     yet (friends who registered and posted before verifying),
--   * shadow voter profiles that later became real accounts under a
--     non-google/website provider label.
--
-- New contract: kfj_list_non_dummy_profiles returns EVERY real profile
-- (no LIMIT, no provider allow-list, no verified-only filter) except
-- demo personas (is_dummy / provider dummy) and reserved seed/system
-- usernames. Each row carries email_verified so the UI can label
-- unverified accounts instead of hiding them: Google/Supabase Auth
-- accounts are verified by their provider; website accounts use
-- private.website_accounts.email_verified (false when no account row).
-- No email address is returned.
--
-- Also: kfj_ensure_profile now preserves a stored 'supabase' provider
-- on session sync, like google/website, so the owner's profile is not
-- relabelled by a voter-shadow sync.
--
-- Apply in the Supabase SQL Editor BEFORE or WITH the app release.
-- Idempotent and rerunnable; same function signatures as 0015.

BEGIN;

DROP FUNCTION IF EXISTS public.kfj_list_non_dummy_profiles(text);
CREATE FUNCTION public.kfj_list_non_dummy_profiles(p_secret text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);
  RETURN (
    SELECT coalesce(jsonb_agg(row_data ORDER BY created_at DESC), '[]'::jsonb)
    FROM (
      SELECT
        to_jsonb(p) || jsonb_build_object(
          'email_verified',
            CASE
              WHEN lower(coalesce(p.provider, 'website')) IN ('google', 'supabase')
                THEN true
              ELSE coalesce(a.email_verified, false)
            END,
          'has_website_account', a.id IS NOT NULL
        ) AS row_data,
        p.created_at AS created_at
      FROM public.profiles p
      LEFT JOIN private.website_accounts a ON a.id = p.id
      WHERE coalesce(p.is_dummy, false) = false
        AND lower(coalesce(p.provider, 'website')) NOT IN ('dummy', 'demo')
        AND lower(p.username) NOT IN (
          -- Demo personas and seed/community authors (reserved names).
          'raka.bandung', 'siti.bekasi', 'mod.jabar', 'admin.jabar',
          'asep.sukabumi', 'dewi.karawang', 'fajar.cirebon',
          'galih.cimahi', 'hendra.tasik', 'intan.bogor',
          'nisa.cianjur', 'yusuf.pangandaran',
          'admin', 'administrator', 'moderator', 'mod', 'official',
          'komplain.jabar', 'komplainjabar', 'system', 'support'
        )
    ) rows
  );
END;
$$;

DROP FUNCTION IF EXISTS public.kfj_ensure_profile(text, uuid, text, text, text, text, text, text);
CREATE FUNCTION public.kfj_ensure_profile(
  p_secret text, p_id uuid, p_username text, p_display_name text, p_role text,
  p_region_hint text, p_initials text, p_provider text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
DECLARE
  v_row public.profiles%ROWTYPE;
  v_incoming_hint text := nullif(trim(coalesce(p_region_hint, '')), '');
  v_incoming_role public.user_role :=
    coalesce(nullif(p_role, '')::public.user_role, 'user');
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);
  IF lower(coalesce(v_incoming_hint, '')) = 'jawa barat' THEN
    v_incoming_hint := NULL;
  END IF;
  INSERT INTO public.profiles (id, username, display_name, role, region_hint, initials, provider)
  VALUES (p_id, p_username, p_display_name, v_incoming_role,
          coalesce(v_incoming_hint, 'Jawa Barat'), coalesce(p_initials, 'WJ'),
          coalesce(p_provider, 'website'))
  ON CONFLICT (id) DO UPDATE SET
    username = EXCLUDED.username,
    display_name = EXCLUDED.display_name,
    -- Session sync never lowers a role rank; only the admin role RPC
    -- may demote. Keep the higher of stored and incoming.
    role = CASE
      WHEN public.profiles.role = 'admin' OR EXCLUDED.role = 'admin'
        THEN 'admin'::public.user_role
      WHEN public.profiles.role = 'moderator' OR EXCLUDED.role = 'moderator'
        THEN 'moderator'::public.user_role
      ELSE 'user'::public.user_role
    END,
    region_hint = CASE
      WHEN v_incoming_hint IS NOT NULL THEN v_incoming_hint
      WHEN nullif(trim(coalesce(public.profiles.region_hint, '')), '') IS NOT NULL
           AND lower(trim(public.profiles.region_hint)) <> 'jawa barat'
        THEN public.profiles.region_hint
      ELSE coalesce(
        (SELECT r.display_name FROM public.regions r
          WHERE r.slug = public.profiles.region_slug),
        nullif(trim(coalesce(public.profiles.region_hint, '')), ''),
        'Jawa Barat')
    END,
    initials = EXCLUDED.initials,
    -- A real provider label (google/website/supabase) must not be
    -- relabelled by a voter-shadow sync.
    provider = CASE
      WHEN public.profiles.provider IN ('google', 'website', 'supabase')
        THEN public.profiles.provider
      ELSE EXCLUDED.provider
    END
  RETURNING * INTO v_row;
  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.kfj_list_non_dummy_profiles(text) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.kfj_list_non_dummy_profiles(text) TO anon, service_role;
REVOKE ALL ON FUNCTION public.kfj_ensure_profile(text, uuid, text, text, text, text, text, text)
  FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.kfj_ensure_profile(text, uuid, text, text, text, text, text, text)
  TO anon, service_role;

COMMIT;
