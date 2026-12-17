import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  isGenericRegionHint,
  regionHintForEnsureProfile,
  resolveRegionDisplayName,
} from '@/lib/format';

// Regression: profiles displayed generic 'Jawa Barat' although region_slug
// (form choice) said e.g. kota-bandung, because kfj_ensure_profile callers
// sent the placeholder and the RPC overwrote region_hint on every sync.
describe('profile region hint resolution', () => {
  it('derives kab/kota from region_slug when the hint is generic or missing', () => {
    expect(resolveRegionDisplayName('Jawa Barat', 'kota-bandung')).toBe('Kota Bandung');
    expect(resolveRegionDisplayName(' jawa barat ', 'kab-bogor')).toBe('Kab. Bogor');
    expect(resolveRegionDisplayName(null, 'kota-bekasi')).toBe('Kota Bekasi');
    expect(resolveRegionDisplayName('', 'kab-garut')).toBe('Kab. Garut');
    expect(resolveRegionDisplayName(undefined, ' KOTA-DEPOK ')).toBe('Kota Depok');
  });

  it('keeps a real stored hint over the slug', () => {
    expect(resolveRegionDisplayName('Kota Bandung', 'kab-bogor')).toBe('Kota Bandung');
    expect(resolveRegionDisplayName('  Kab. Cianjur ', null)).toBe('Kab. Cianjur');
  });

  it('falls back to generic only when neither hint nor slug is real', () => {
    expect(resolveRegionDisplayName('Jawa Barat', null)).toBe('Jawa Barat');
    expect(resolveRegionDisplayName(null, 'bukan-daerah')).toBe('Jawa Barat');
    expect(resolveRegionDisplayName('Jawa Barat', null, '')).toBe('');
  });

  it('classifies generic hints', () => {
    expect(isGenericRegionHint('Jawa Barat')).toBe(true);
    expect(isGenericRegionHint('')).toBe(true);
    expect(isGenericRegionHint(null)).toBe(true);
    expect(isGenericRegionHint('Kota Bandung')).toBe(false);
  });
});

describe('ensure-profile payload hint', () => {
  it('never sends the generic placeholder to kfj_ensure_profile', () => {
    expect(regionHintForEnsureProfile('Jawa Barat')).toBeNull();
    expect(regionHintForEnsureProfile(' jawa barat')).toBeNull();
    expect(regionHintForEnsureProfile('')).toBeNull();
    expect(regionHintForEnsureProfile(null)).toBeNull();
    expect(regionHintForEnsureProfile(undefined)).toBeNull();
  });

  it('sends a real known hint, trimmed', () => {
    expect(regionHintForEnsureProfile('Kota Bandung')).toBe('Kota Bandung');
    expect(regionHintForEnsureProfile(' Kab. Bogor ')).toBe('Kab. Bogor');
  });

  it('callers do not hardcode the placeholder and reads select region_slug', async () => {
    const root = process.cwd();
    const read = (rel: string) => fs.readFile(path.join(root, rel), 'utf8');
    const [supabaseStore, callback, authSession] = await Promise.all([
      read('src/features/reports/supabase-store.ts'),
      read('src/app/api/auth/callback/route.ts'),
      read('src/lib/auth-session.ts'),
    ]);
    for (const source of [supabaseStore, callback]) {
      expect(source).not.toContain("p_region_hint: 'Jawa Barat'");
    }
    expect(supabaseStore).toContain('p_region_hint: regionHintForEnsureProfile(actor.regionHint)');
    expect(callback).toContain('p_region_hint: null');
    // Profile reads must fetch the slug so legacy generic hints resolve.
    expect(supabaseStore).toContain('region_hint, region_slug, initials, avatar_url, provider');
    expect(supabaseStore).toContain(
      'region_hint, region_slug, initials, provider, avatar_url, banner_url',
    );
    expect(authSession).toContain('region_hint, region_slug');
    expect(authSession).toContain('resolveRegionDisplayName(');
  });
});

describe('migration 0013 contract (file only, not applied by tests)', () => {
  it('preserves location, heals from slug, backfills, and re-grants', async () => {
    const sql = await fs.readFile(
      path.join(process.cwd(), 'supabase/migrations/0013_profile_region_hint_preserve.sql'),
      'utf8',
    );
    expect(sql).toContain('BEGIN;');
    expect(sql).toContain('COMMIT;');
    // Same signature as 0011/0012, exact-signature drop for rerun safety.
    expect(sql).toContain(
      'DROP FUNCTION IF EXISTS public.kfj_ensure_profile(text, uuid, text, text, text, text, text, text);',
    );
    expect(sql).toContain('CREATE FUNCTION public.kfj_ensure_profile(');
    expect(sql).toContain('PERFORM private.kfj_assert_bridge(p_secret);');
    // Generic/null incoming hint is normalised to NULL, never an overwrite.
    expect(sql).toContain("lower(coalesce(v_incoming_hint, '')) = 'jawa barat'");
    expect(sql).toContain('WHEN v_incoming_hint IS NOT NULL THEN v_incoming_hint');
    // Existing real hint preserved; generic healed from region_slug.
    expect(sql).toContain("lower(trim(public.profiles.region_hint)) <> 'jawa barat'");
    expect(sql).toContain('SELECT r.display_name FROM public.regions r');
    expect(sql).toContain('WHERE r.slug = public.profiles.region_slug');
    // Ensure must never clobber the form-chosen slug.
    expect(sql).not.toContain('region_slug = EXCLUDED');
    expect(sql).not.toContain('region_hint = EXCLUDED.region_hint');
    // Backfill only generic/null/empty hints with a matching slug.
    expect(sql).toContain('UPDATE public.profiles p');
    expect(sql).toContain('SET region_hint = r.display_name');
    expect(sql).toContain("lower(trim(p.region_hint)) = 'jawa barat'");
    // Grants re-asserted for the redefined function.
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION public.kfj_ensure_profile(text, uuid, text, text, text, text, text, text)',
    );
    expect(sql).toContain(
      'GRANT EXECUTE ON FUNCTION public.kfj_ensure_profile(text, uuid, text, text, text, text, text, text)',
    );
    expect(sql).toContain('TO anon, service_role;');
  });
});

describe('profile banner edit preview (PR#13)', () => {
  it('shows the existing banner photo at aspect 3.2 with a badge', async () => {
    const root = process.cwd();
    const [tsx, css] = await Promise.all([
      fs.readFile(path.join(root, 'src/features/profile/UserProfileView.tsx'), 'utf8'),
      fs.readFile(path.join(root, 'src/features/profile/UserProfileView.module.css'), 'utf8'),
    ]);
    // Draft starts from the existing banner, so the preview shows it before
    // any new upload; badge distinguishes current vs unsaved preview.
    expect(tsx).toContain('useState<string | null>(profile.bannerUrl ?? null)');
    expect(tsx).toContain('setDraftBannerUrl(profileBannerUrl)');
    expect(tsx).toContain('styles.bannerPreviewImg');
    expect(tsx).toContain('styles.bannerPreviewBadge');
    expect(tsx).toContain('Banner saat ini');
    const previewBlock = css.match(/\.bannerPreview \{([^}]*)\}/)?.[1] ?? '';
    expect(previewBlock).toContain('aspect-ratio: 3.2;');
    // A height cap would silently break the 3.2 ratio on wide panels.
    expect(previewBlock).not.toContain('max-height:');
  });
});
