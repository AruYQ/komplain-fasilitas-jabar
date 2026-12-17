import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createReport, searchPlatform } from '@/features/reports/repository';
import { parseSearchScope } from '@/features/reports/shared';
import type { ActiveSession } from '@/lib/auth-session';

const AUTHOR: ActiveSession = {
  userId: 'search-author-1',
  username: 'zaskia.tes',
  displayName: 'Zaskia Penguji',
  role: 'user',
  mode: 'website',
};

describe('Search scope filter', () => {
  let tmpDir: string;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kfj-search-scope-'));
    process.env.KFJ_LOCAL_STORE_PATH = path.join(tmpDir, 'store.json');
    process.env.KFJ_USERS_STORE_PATH = path.join(tmpDir, 'users.json');

    // Registered website user fixture (email must never leak into search).
    await fs.writeFile(
      process.env.KFJ_USERS_STORE_PATH,
      JSON.stringify({
        version: 1,
        users: [
          {
            id: 'search-registered-1',
            email: 'rahasia@example.com',
            username: 'nadia.terdaftar',
            displayName: 'Nadia Terdaftar',
            initials: 'NT',
            avatarUrl: null,
            bannerUrl: null,
            role: 'user',
            regionSlug: 'kota-depok',
            regionHint: 'Kota Depok',
            provider: 'website',
            passwordHash: null,
            emailVerified: true,
            termsAcceptedAt: new Date().toISOString(),
            failedLoginAttempts: 0,
            lockedUntil: null,
            otpHash: null,
            otpSalt: null,
            otpExpiresAt: null,
            otpAttempts: 0,
            otpLastSentAt: null,
            otpPurpose: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
      }),
      'utf8',
    );

    await createReport({
      author: AUTHOR,
      title: 'Trotoar zqx unik retak di dekat stasiun pengujian',
      body: 'Retakan trotoar zqx ini membahayakan pejalan kaki yang melintas setiap pagi.',
      regionSlug: 'kota-bogor',
      categorySlug: 'jalan-trotoar',
    });
  });

  afterAll(async () => {
    delete process.env.KFJ_LOCAL_STORE_PATH;
    delete process.env.KFJ_USERS_STORE_PATH;
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('parses scope values and falls back to all for invalid input', () => {
    expect(parseSearchScope('laporan')).toBe('reports');
    expect(parseSearchScope('profil')).toBe('profiles');
    expect(parseSearchScope('wilayah')).toBe('regions');
    expect(parseSearchScope('semua')).toBe('all');
    expect(parseSearchScope('ngawur')).toBe('all');
    expect(parseSearchScope(null)).toBe('all');
    expect(parseSearchScope(undefined)).toBe('all');
  });

  it('reports scope returns only reports (no profiles, regions, or categories)', async () => {
    const payload = await searchPlatform('bandung', null, 'reports');
    expect(payload.scope).toBe('reports');
    expect(payload.reports.length).toBeGreaterThan(0);
    expect(payload.profiles).toEqual([]);
    expect(payload.regions).toEqual([]);
    expect(payload.categories).toEqual([]);
  });

  it('profiles scope returns only profiles, matching username and display name', async () => {
    const byUsername = await searchPlatform('zaskia.tes', null, 'profiles');
    expect(byUsername.profiles.map((p) => p.username)).toContain('zaskia.tes');
    expect(byUsername.reports).toEqual([]);
    expect(byUsername.regions).toEqual([]);
    expect(byUsername.categories).toEqual([]);

    const byDisplayName = await searchPlatform('Zaskia Penguji', null, 'profiles');
    expect(byDisplayName.profiles[0]?.username).toBe('zaskia.tes');
    expect(byDisplayName.profiles[0]?.reportCount).toBeGreaterThanOrEqual(1);
  });

  it('finds registered website users without leaking their email', async () => {
    const payload = await searchPlatform('nadia', null, 'profiles');
    expect(payload.profiles.map((p) => p.username)).toContain('nadia.terdaftar');
    expect(JSON.stringify(payload)).not.toContain('rahasia@example.com');
  });

  it('regions scope returns only regencies/cities', async () => {
    const payload = await searchPlatform('bandung', null, 'regions');
    expect(payload.regions.length).toBeGreaterThan(0);
    expect(payload.regions.every((r) => r.slug.includes('bandung'))).toBe(true);
    expect(payload.profiles).toEqual([]);
    expect(payload.reports).toEqual([]);
    expect(payload.categories).toEqual([]);
  });

  it('all scope groups reports, profiles, and regions together', async () => {
    const payload = await searchPlatform('bandung', null, 'all');
    expect(payload.reports.length).toBeGreaterThan(0);
    expect(payload.profiles.length).toBeGreaterThan(0);
    expect(payload.regions.length).toBeGreaterThan(0);
  });

  it('active region bounds report results to that region', async () => {
    const inside = await searchPlatform('zqx', 'kota-bogor', 'reports');
    expect(inside.reports.length).toBe(1);
    expect(inside.reports[0]?.regionSlug).toBe('kota-bogor');

    const outside = await searchPlatform('zqx', 'kota-bekasi', 'reports');
    expect(outside.reports).toEqual([]);
  });

  it('active region bounds profile results by authored-region evidence', async () => {
    const inside = await searchPlatform('zaskia', 'kota-bogor', 'profiles');
    expect(inside.profiles.map((p) => p.username)).toContain('zaskia.tes');

    const outside = await searchPlatform('zaskia', 'kota-bekasi', 'profiles');
    expect(outside.profiles).toEqual([]);

    // Region hint also counts: the registered user hints Kota Depok.
    const byHint = await searchPlatform('nadia', 'kota-depok', 'profiles');
    expect(byHint.profiles.map((p) => p.username)).toContain('nadia.terdaftar');
    const wrongHint = await searchPlatform('nadia', 'kota-bogor', 'profiles');
    expect(wrongHint.profiles).toEqual([]);
  });

  it('regions stay searchable while a region scope is active', async () => {
    const payload = await searchPlatform('bekasi', 'kota-bogor', 'regions');
    expect(payload.regions.map((r) => r.slug)).toContain('kota-bekasi');
  });
});
