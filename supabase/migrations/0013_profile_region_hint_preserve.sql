-- 0013_profile_region_hint_preserve.sql
--
-- Bug: profiles showed the generic 'Jawa Barat' location even when the user
-- had picked a kab/kota (e.g. Kota Bandung on the register/profile form).
-- Root cause: the 0011 kfj_ensure_profile unconditionally overwrote
-- region_hint with EXCLUDED.region_hint on conflict, and session-sync
-- callers (vote/comment/Google login) sent the generic placeholder, so
-- every sync reset the stored location. region_slug survived but nothing
-- derived the display hint from it.
--
-- Fix, in order:
--   1. Redefine kfj_ensure_profile (same signature as 0011/0012) so a
--      generic/null/empty incoming hint never overwrites an existing
--      location: an existing real hint is preserved, and a generic
--      existing hint is healed from region_slug via public.regions.
--      region_slug itself is never touched by ensure (no slug parameter),
--      so the form-chosen slug cannot be clobbered by a session sync.
--      A real incoming hint still updates the hint (caller knows it).
--   2. Backfill legacy rows: generic/null/empty hint + a region_slug that
--      matches public.regions gets that region's display_name. Rows with
--      a real hint, or no matching slug, are left untouched.
--   3. Re-assert the bridge grants for the redefined function.
--
-- Idempotent and rerunnable: exact-signature DROP before CREATE, the
-- backfill only matches generic hints (healed rows no longer match), and
-- grants are re-asserted unconditionally.
--
-- NOT applied by the app deploy; run manually in the Supabase SQL editor
-- after review. The app also resolves the display name from region_slug
-- at read time, so legacy rows display correctly before this runs.
--
-- Pre/post verification (read-only):
--   SELECT region_hint, region_slug, count(*) FROM public.profiles
--   GROUP BY 1, 2 ORDER BY 3 DESC;
-- After this migration no row with a valid region_slug keeps the generic
-- 'Jawa Barat' hint.

BEGIN;

-- Safety for reruns on a database that somehow skipped a column addition.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS region_hint text DEFAULT 'Jawa Barat',
  ADD COLUMN IF NOT EXISTS region_slug text;

DROP FUNCTION IF EXISTS public.kfj_ensure_profile(text, uuid, text, text, text, text, text, text);
CREATE FUNCTION public.kfj_ensure_profile(
  p_secret text, p_id uuid, p_username text, p_display_name text, p_role text,
  p_region_hint text, p_initials text, p_provider text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
DECLARE
  v_row public.profiles%ROWTYPE;
  -- NULL when the caller does not actually know the kab/kota: empty and the
  -- generic province placeholder both mean "unknown", never an instruction
  -- to reset the stored location.
  v_incoming_hint text := nullif(trim(coalesce(p_region_hint, '')), '');
BEGIN
  PERFORM private.kfj_assert_bridge(p_secret);
  IF lower(coalesce(v_incoming_hint, '')) = 'jawa barat' THEN
    v_incoming_hint := NULL;
  END IF;
  INSERT INTO public.profiles (id, username, display_name, role, region_hint, initials, provider)
  VALUES (p_id, p_username, p_display_name, coalesce(nullif(p_role, '')::public.user_role, 'user'),
          coalesce(v_incoming_hint, 'Jawa Barat'), coalesce(p_initials, 'WJ'), coalesce(p_provider, 'website'))
  ON CONFLICT (id) DO UPDATE SET
    username = EXCLUDED.username,
    display_name = EXCLUDED.display_name,
    -- Never downgrade an existing moderator/admin via a session sync.
    role = CASE WHEN public.profiles.role IN ('moderator', 'admin')
                 AND EXCLUDED.role = 'user' THEN public.profiles.role ELSE EXCLUDED.role END,
    -- Location preservation: a real incoming hint wins; otherwise keep the
    -- existing real hint, else heal a generic one from the stored
    -- region_slug. region_slug is deliberately absent from this SET list,
    -- so ensure can never clobber the form-chosen slug.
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
    provider = EXCLUDED.provider
  RETURNING * INTO v_row;
  RETURN to_jsonb(v_row);
END;
$$;

-- Backfill legacy rows reset by the old ensure: only generic/null/empty
-- hints with a slug that exists in public.regions are healed.
UPDATE public.profiles p
SET region_hint = r.display_name
FROM public.regions r
WHERE r.slug = p.region_slug
  AND (
    p.region_hint IS NULL
    OR trim(p.region_hint) = ''
    OR lower(trim(p.region_hint)) = 'jawa barat'
  );

-- Bridge pattern: function verifies the server credential internally.
REVOKE ALL ON FUNCTION public.kfj_ensure_profile(text, uuid, text, text, text, text, text, text)
  FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.kfj_ensure_profile(text, uuid, text, text, text, text, text, text)
  TO anon, service_role;

COMMIT;
