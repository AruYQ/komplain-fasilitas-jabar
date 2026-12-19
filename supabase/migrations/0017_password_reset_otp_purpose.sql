-- 0017_password_reset_otp_purpose.sql
--
-- Forgot-password support: allow otp_purpose = 'reset' in the website
-- account upsert RPC. The reset flow reuses the existing OTP columns
-- (otp_hash/otp_salt/otp_expires_at/otp_attempts/otp_last_sent_at) with a
-- dedicated purpose so a reset code can never double as a login or
-- registration code. No schema change; this only widens the purpose
-- allow-list in kfj_website_account_upsert (definition copied from 0011).
--
-- Apply in the Supabase SQL Editor BEFORE or WITH the app release.
-- Idempotent and rerunnable; same function signature as 0011.

BEGIN;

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
     OR (v_otp_purpose IS NOT NULL AND v_otp_purpose NOT IN ('register', 'login', 'reset'))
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

REVOKE ALL ON FUNCTION public.kfj_website_account_upsert(text, jsonb)
  FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.kfj_website_account_upsert(text, jsonb)
  TO anon, service_role;

COMMIT;
