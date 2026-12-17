-- 0015_roles_google_accounts.sql
--
-- Role system completion:
-- 1. kfj_list_non_dummy_profiles returns only real accounts: Google
--    profiles, or website profiles backed by a verified website account.
--    Seed authors, demo personas, shadow voter profiles, and unverified
--    pending accounts no longer appear in Admin -> Roles.
-- 2. kfj_admin_set_profile_role gains the actor id and writes an
--    append-only moderation_audit row (old -> new) in the same
--    transaction. It updates profiles and private.website_accounts
--    together, so promotion AND demotion stick for Google and website
--    accounts alike (the account upsert intentionally refuses stale
--    downgrades, so role changes must go through this RPC).
-- 3. kfj_ensure_profile never lowers a role rank on session sync: a
--    stale session carrying 'moderator' cannot demote an 'admin', and
--    'user' cannot demote either. Role changes happen only through
--    kfj_admin_set_profile_role.
--
-- Apply in the Supabase SQL Editor BEFORE or WITH the app release that
-- calls the 4-argument role RPC. Idempotent and rerunnable.

BEGIN;

DROP FUNCTION IF EXISTS public.kfj_list_non_dummy_profiles(text);
CREATE FUNCTION public.kfj_list_non_dummy_profiles(p_secret text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);
  RETURN (
    SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.created_at DESC), '[]'::jsonb)
    FROM public.profiles p
    WHERE coalesce(p.is_dummy, false) = false
      AND (
        p.provider = 'google'
        OR EXISTS (
          SELECT 1 FROM private.website_accounts a
          WHERE a.id = p.id AND a.email_verified = true
        )
      )
  );
END;
$$;

DROP FUNCTION IF EXISTS public.kfj_admin_set_profile_role(text, uuid, text);
DROP FUNCTION IF EXISTS public.kfj_admin_set_profile_role(text, uuid, uuid, text);
CREATE FUNCTION public.kfj_admin_set_profile_role(
  p_secret text, p_actor_id uuid, p_user_id uuid, p_role text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
DECLARE
  v_old_role public.user_role;
  v_row public.profiles%ROWTYPE;
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);
  IF p_role NOT IN ('user', 'moderator', 'admin') THEN
    RAISE invalid_parameter_value USING MESSAGE = 'Role tujuan tidak valid.';
  END IF;

  SELECT role INTO v_old_role FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE no_data_found USING MESSAGE = 'Pengguna tidak ditemukan.';
  END IF;

  UPDATE public.profiles SET role = p_role::public.user_role
  WHERE id = p_user_id RETURNING * INTO v_row;

  UPDATE private.website_accounts
  SET role = p_role::public.user_role, updated_at = now()
  WHERE id = p_user_id;

  IF v_old_role IS DISTINCT FROM p_role::public.user_role THEN
    INSERT INTO public.moderation_audit (actor_id, action, target_type, target_id, reason)
    VALUES (
      p_actor_id, 'role_change', 'profile', p_user_id,
      'Role ' || v_old_role::text || ' -> ' || p_role
    );
  END IF;

  RETURN to_jsonb(v_row);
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
    -- A Google profile must not be relabelled website by a voter-shadow
    -- sync (and vice versa): keep the stored real provider.
    provider = CASE
      WHEN public.profiles.provider IN ('google', 'website')
        THEN public.profiles.provider
      ELSE EXCLUDED.provider
    END
  RETURNING * INTO v_row;
  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.kfj_list_non_dummy_profiles(text) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.kfj_list_non_dummy_profiles(text) TO anon, service_role;
REVOKE ALL ON FUNCTION public.kfj_admin_set_profile_role(text, uuid, uuid, text)
  FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.kfj_admin_set_profile_role(text, uuid, uuid, text)
  TO anon, service_role;
REVOKE ALL ON FUNCTION public.kfj_ensure_profile(text, uuid, text, text, text, text, text, text)
  FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.kfj_ensure_profile(text, uuid, text, text, text, text, text, text)
  TO anon, service_role;

COMMIT;
