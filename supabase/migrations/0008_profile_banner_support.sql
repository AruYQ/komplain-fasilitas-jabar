-- 0008_profile_banner_support.sql
-- Adds customizable user profile banner (`banner_url`) and extends `kfj_update_profile`
-- to support updating both avatar PFP and profile banner safely.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS banner_url text;

ALTER TABLE private.website_accounts
  ADD COLUMN IF NOT EXISTS banner_url text;

CREATE OR REPLACE FUNCTION public.kfj_update_profile(
  p_secret text,
  p_user_id uuid,
  p_display_name text,
  p_initials text,
  p_region_slug text DEFAULT NULL,
  p_region_hint text DEFAULT NULL,
  p_avatar_url text DEFAULT NULL,
  p_clear_avatar boolean DEFAULT false,
  p_banner_url text DEFAULT NULL,
  p_clear_banner boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS '
DECLARE
  v_display text := left(coalesce(nullif(trim(p_display_name), ''''), ''Warga Jabar''), 60);
  v_initials text := left(coalesce(nullif(trim(p_initials), ''''), ''WJ''), 4);
  v_avatar text;
  v_banner text;
  v_profile public.profiles%ROWTYPE;
BEGIN
  IF NOT private.is_bridge_authorized(p_secret) THEN
    RAISE EXCEPTION ''Unauthorized'';
  END IF;

  IF p_clear_avatar THEN
    v_avatar := NULL;
  ELSE
    SELECT avatar_url INTO v_avatar FROM public.profiles WHERE id = p_user_id;
    IF p_avatar_url IS NOT NULL AND trim(p_avatar_url) <> '''' THEN
      v_avatar := left(trim(p_avatar_url), 512);
    END IF;
  END IF;

  IF p_clear_banner THEN
    v_banner := NULL;
  ELSE
    SELECT banner_url INTO v_banner FROM public.profiles WHERE id = p_user_id;
    IF p_banner_url IS NOT NULL AND trim(p_banner_url) <> '''' THEN
      v_banner := left(trim(p_banner_url), 512);
    END IF;
  END IF;

  UPDATE public.profiles
  SET
    display_name = v_display,
    initials = v_initials,
    region_hint = coalesce(nullif(trim(p_region_hint), ''''), region_hint),
    avatar_url = v_avatar,
    banner_url = v_banner
  WHERE id = p_user_id
  RETURNING * INTO v_profile;

  UPDATE private.website_accounts
  SET
    display_name = v_display,
    initials = v_initials,
    region_slug = coalesce(nullif(trim(p_region_slug), ''''), region_slug),
    region_hint = coalesce(nullif(trim(p_region_hint), ''''), region_hint),
    avatar_url = CASE
      WHEN p_clear_avatar THEN NULL
      WHEN p_avatar_url IS NOT NULL AND trim(p_avatar_url) <> '''' THEN left(trim(p_avatar_url), 512)
      ELSE avatar_url
    END,
    banner_url = CASE
      WHEN p_clear_banner THEN NULL
      WHEN p_banner_url IS NOT NULL AND trim(p_banner_url) <> '''' THEN left(trim(p_banner_url), 512)
      ELSE banner_url
    END,
    updated_at = now()
  WHERE id = p_user_id;

  IF NOT FOUND AND v_profile.id IS NULL THEN
    RAISE EXCEPTION ''Profil pengguna tidak ditemukan.'';
  END IF;

  RETURN jsonb_build_object(
    ''id'', p_user_id,
    ''displayName'', v_display,
    ''initials'', v_initials,
    ''avatarUrl'', v_avatar,
    ''bannerUrl'', v_banner,
    ''regionHint'', coalesce(nullif(trim(p_region_hint), ''''), v_profile.region_hint, ''Jawa Barat'')
  );
END;
';
