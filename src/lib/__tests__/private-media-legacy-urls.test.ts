import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: () => undefined,
    getAll: () => [],
    set: () => {},
  }),
}));

// The private bucket object exists only behind the admin client.
const downloadCalls: string[] = [];
const WEBP_BYTES = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x10, 0x00, 0x00, 0x00]),
  Buffer.from('WEBPVP8 '),
  Buffer.alloc(16),
]);
vi.mock('@/lib/supabase/admin', () => ({
  createSupabaseAdminClient: () => ({
    storage: {
      from: (bucket: string) => ({
        download: async (objectPath: string) => {
          downloadCalls.push(`${bucket}/${objectPath}`);
          return {
            data: new Blob([new Uint8Array(WEBP_BYTES)]),
            error: null,
          };
        },
      }),
    },
  }),
}));

import { GET as mediaGet } from '@/app/api/media/[...path]/route';
import {
  createReport,
  getMediaVisibility,
  getPublicUserProfile,
  getReportDetail,
  queryFeedReports,
  registerUpload,
  updateReportStatus,
} from '@/features/reports/repository';
import type { ActiveSession } from '@/lib/auth-session';
import { registerWebsiteUser, verifyWebsiteOtp } from '@/lib/auth-users-store';
import {
  legacyStorageSuffixes,
  mediaValueMatchesPath,
  normalizeMediaUrl,
  normalizeMediaUrlOrNull,
} from '@/lib/media/media-url';

const LEGACY_HOST = 'https://thadybwawsemdfnoddai.supabase.co';
const legacyUrl = (user: string, file: string) =>
  `${LEGACY_HOST}/storage/v1/object/public/report-photos/${user}/${file}`;

function session(userId: string, role: ActiveSession['role'] = 'user'): ActiveSession {
  return {
    userId,
    username: userId.replace(/[^a-z0-9.]/g, '.'),
    displayName: `Warga ${userId}`,
    role,
    mode: 'website',
  };
}

describe('legacy private-media URL normalization', () => {
  it('rewrites legacy public storage URLs to /api/media paths', () => {
    expect(normalizeMediaUrl(legacyUrl('warga-1', 'abc123.webp'))).toBe(
      '/api/media/warga-1/abc123.webp',
    );
    expect(normalizeMediaUrl(`${legacyUrl('warga-1', 'abc123_thumb.webp')}?v=2`)).toBe(
      '/api/media/warga-1/abc123_thumb.webp',
    );
    expect(normalizeMediaUrlOrNull(legacyUrl('warga-1', 'abc123.webp'))).toBe(
      '/api/media/warga-1/abc123.webp',
    );
    expect(normalizeMediaUrlOrNull(null)).toBeNull();
    expect(normalizeMediaUrlOrNull(undefined)).toBeNull();
  });

  it('passes through values that are not legacy report-photo URLs', () => {
    for (const value of [
      '/api/media/warga-1/abc123.webp',
      'preset:teal',
      '/examples/avatar.webp',
      'https://lh3.googleusercontent.com/a/photo=s96-c',
      // Other buckets / shapes must not be rewritten into the media route.
      `${LEGACY_HOST}/storage/v1/object/public/other-bucket/warga-1/abc123.webp`,
      `${LEGACY_HOST}/storage/v1/object/public/report-photos/warga-1/nested/abc123.webp`,
      `${LEGACY_HOST}/storage/v1/object/public/report-photos/warga-1/abc123.png`,
      `${LEGACY_HOST}/storage/v1/object/public/report-photos/../abc123.webp`,
      'https://evil.example.com/storage/v1/object/public/report-photos/warga-1/abc123.webp',
    ]) {
      expect(normalizeMediaUrl(value)).toBe(value);
    }
  });

  it('matches stored legacy and normalized spellings against a media path', () => {
    const mediaPath = '/api/media/warga-1/abc123.webp';
    expect(mediaValueMatchesPath(mediaPath, mediaPath)).toBe(true);
    expect(mediaValueMatchesPath(legacyUrl('warga-1', 'abc123.webp'), mediaPath)).toBe(true);
    expect(mediaValueMatchesPath(legacyUrl('warga-1', 'other.webp'), mediaPath)).toBe(false);
    expect(mediaValueMatchesPath(legacyUrl('warga-2', 'abc123.webp'), mediaPath)).toBe(false);
    expect(mediaValueMatchesPath(null, mediaPath)).toBe(false);
    expect(legacyStorageSuffixes(mediaPath)).toContain(
      '/storage/v1/object/public/report-photos/warga-1/abc123.webp',
    );
    expect(legacyStorageSuffixes('/api/media/../secret.webp')).toEqual([]);
  });
});

describe('legacy rows end to end (local store)', () => {
  let tmpDir: string;
  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kfj-legacy-media-'));
    process.env.KFJ_LOCAL_STORE_PATH = path.join(tmpDir, 'store.json');
    process.env.KFJ_USERS_STORE_PATH = path.join(tmpDir, 'users.json');
  });
  afterAll(async () => {
    delete process.env.KFJ_LOCAL_STORE_PATH;
    delete process.env.KFJ_USERS_STORE_PATH;
  });

  it('serves legacy report photos via /api/media and keeps hidden ones closed', async () => {
    const author = session('legacy-author');
    const storagePath = `/api/media/${author.userId}/legacy1.webp`;
    const thumbPath = `/api/media/${author.userId}/legacy1_thumb.webp`;
    await registerUpload({ ownerId: author.userId, storagePath, thumbPath, purpose: 'awal' });
    const report = await createReport({
      author,
      title: 'Jalan berlubang dekat pasar',
      body: 'Lubang besar membahayakan pengendara motor yang melintas malam hari.',
      regionSlug: 'kota-bekasi',
      categorySlug: 'jalan-trotoar',
      photos: [{ storagePath, thumbPath }],
    });

    // Simulate the pre-private-bucket row: full public storage URLs stored.
    const storePath = process.env.KFJ_LOCAL_STORE_PATH as string;
    const db = JSON.parse(await fs.readFile(storePath, 'utf8'));
    for (const photo of db.photos) {
      if (photo.reportId === report.id) {
        photo.storagePath = legacyUrl(author.userId, 'legacy1.webp');
        photo.thumbPath = legacyUrl(author.userId, 'legacy1_thumb.webp');
      }
    }
    await fs.writeFile(storePath, JSON.stringify(db), 'utf8');

    // Read surfaces never emit the dead public URL.
    const feed = await queryFeedReports({ limit: 50 });
    const feedItem = feed.items.find((item) => item.id === report.id);
    expect(feedItem?.primaryPhoto?.storagePath).toBe(storagePath);
    expect(feedItem?.primaryPhoto?.thumbPath).toBe(thumbPath);
    const detail = await getReportDetail(report.id);
    expect(detail?.photos[0]?.storagePath).toBe(storagePath);
    expect(JSON.stringify(detail)).not.toContain('object/public/report-photos');

    // Visibility recognizes the legacy spelling.
    expect(await getMediaVisibility(storagePath, null)).toMatchObject({
      allowed: true,
      isPublic: true,
    });
    expect(await getMediaVisibility(thumbPath, null)).toMatchObject({ allowed: true });

    // Media route falls back to the private bucket object.
    downloadCalls.length = 0;
    const ok = await mediaGet(new Request('http://localhost/api/media/x'), {
      params: Promise.resolve({ path: [author.userId, 'legacy1.webp'] }),
    });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toBe('image/webp');
    expect(Buffer.from(await ok.arrayBuffer()).equals(WEBP_BYTES)).toBe(true);
    expect(downloadCalls).toEqual([`report-photos/${author.userId}/legacy1.webp`]);

    // Hidden report: anonymous gets 404 and the bucket is never touched.
    await updateReportStatus({
      reportId: report.id,
      actor: session('legacy-mod', 'moderator'),
      toStatus: 'disembunyikan',
      note: 'Perlu ditinjau ulang.',
    });
    expect(await getMediaVisibility(storagePath, null)).toEqual({ allowed: false });
    expect(
      await getMediaVisibility(storagePath, { userId: author.userId, isModerator: false }),
    ).toMatchObject({ allowed: true, isPublic: false });
    downloadCalls.length = 0;
    const hidden = await mediaGet(new Request('http://localhost/api/media/x'), {
      params: Promise.resolve({ path: [author.userId, 'legacy1.webp'] }),
    });
    expect(hidden.status).toBe(404);
    expect(downloadCalls).toEqual([]);
  });

  it('normalizes legacy avatar/banner and vouches for profile-referenced media', async () => {
    const reg = await registerWebsiteUser({
      displayName: 'Legacy Avatar',
      username: 'legacy.avatar',
      email: 'legacy.avatar@example.id',
      password: 'KataSandi!234',
      regionSlug: 'kota-bandung',
      termsAccepted: true,
    });
    const verified = await verifyWebsiteOtp({ email: reg.email, code: reg.devOtpCode });

    // Simulate legacy stored profile media (no upload-registry row).
    const usersPath = process.env.KFJ_USERS_STORE_PATH as string;
    const usersDb = JSON.parse(await fs.readFile(usersPath, 'utf8'));
    for (const user of usersDb.users) {
      if (user.id === verified.id) {
        user.avatarUrl = legacyUrl('legacy-avatar', 'avatar1_thumb.webp');
        user.bannerUrl = legacyUrl('legacy-avatar', 'banner1.webp');
      }
    }
    await fs.writeFile(usersPath, JSON.stringify(usersDb), 'utf8');

    const profile = await getPublicUserProfile('legacy.avatar');
    expect(profile?.avatarUrl).toBe('/api/media/legacy-avatar/avatar1_thumb.webp');
    expect(profile?.bannerUrl).toBe('/api/media/legacy-avatar/banner1.webp');

    expect(
      await getMediaVisibility('/api/media/legacy-avatar/avatar1_thumb.webp', null),
    ).toMatchObject({ allowed: true, isPublic: true });
    expect(await getMediaVisibility('/api/media/legacy-avatar/banner1.webp', null)).toMatchObject({
      allowed: true,
      isPublic: true,
    });
    // Unreferenced media stays closed.
    expect(await getMediaVisibility('/api/media/legacy-avatar/ghost.webp', null)).toEqual({
      allowed: false,
    });
  });
});
