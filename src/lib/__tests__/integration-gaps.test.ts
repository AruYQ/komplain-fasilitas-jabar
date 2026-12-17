import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addComment,
  claimProfileUpload,
  cleanupExpiredUploads,
  createReport,
  getMediaVisibility,
  getPublicUserProfile,
  getStatisticsCached,
  listUserNotifications,
  registerUpload,
  searchPlatform,
} from '@/features/reports/repository';
import { parseSeedVisibility } from '@/features/reports/shared';
import type { ActiveSession } from '@/lib/auth-session';
import {
  registerWebsiteUser,
  updateWebsiteUserProfile,
  verifyWebsiteOtp,
} from '@/lib/auth-users-store';
import { scopedStorageKey } from '@/lib/dummy-auth';
import { DICTIONARIES } from '@/lib/i18n';

async function readSource(file: string): Promise<string> {
  return fs.readFile(path.join(process.cwd(), file), 'utf8');
}

async function registerVerified(username: string, displayName: string) {
  const reg = await registerWebsiteUser({
    displayName,
    username,
    email: `${username}@example.id`,
    password: 'KataSandiKuat123!',
    regionSlug: 'kota-bandung',
    termsAccepted: true,
  });
  return verifyWebsiteOtp({ email: reg.email, code: reg.devOtpCode });
}

function session(userId: string, username: string, displayName: string): ActiveSession {
  return { userId, username, displayName, role: 'user', mode: 'website' };
}

describe('integration gaps: identity, draft scope, profile media, cache, payloads, i18n, seed contract', () => {
  let tmpDir: string;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kfj-integration-gaps-'));
    process.env.KFJ_LOCAL_STORE_PATH = path.join(tmpDir, 'store.json');
    process.env.KFJ_USERS_STORE_PATH = path.join(tmpDir, 'users.json');
  });

  afterAll(async () => {
    delete process.env.KFJ_LOCAL_STORE_PATH;
    delete process.env.KFJ_USERS_STORE_PATH;
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('1: public profile links reports/comments by authorId, not username', async () => {
    // Content created under a username by an unregistered author...
    const oldOwner = session('gap-old-owner', 'gap.reused', 'Pemilik Lama');
    const oldReport = await createReport({
      author: oldOwner,
      title: 'Trotoar lama pemilik username sebelumnya retak',
      body: 'Retakan trotoar ini dilaporkan pemilik lama username tersebut.',
      regionSlug: 'kota-bandung',
      categorySlug: 'jalan-trotoar',
    });
    await addComment({
      reportId: oldReport.id,
      author: oldOwner,
      body: 'Komentar pemilik lama pada laporannya sendiri.',
    });

    // ...must not be inherited by a new registered account reusing the name.
    const newOwner = await registerVerified('gap.reused', 'Pemilik Baru');
    const reusedProfile = await getPublicUserProfile('gap.reused');
    expect(reusedProfile?.displayName).toBe('Pemilik Baru');
    expect(reusedProfile?.stats.totalReports).toBe(0);
    expect(reusedProfile?.stats.totalComments).toBe(0);
    expect(reusedProfile?.reports).toHaveLength(0);

    // A renamed account keeps its content under the new username (authorId),
    // and the old username no longer resolves to that content.
    const renamed = await registerVerified('gap.renamed', 'Sudah Ganti Nama');
    const renamedReport = await createReport({
      author: session(renamed.id, 'gap.before', 'Sudah Ganti Nama'),
      title: 'Lampu jalan mati sebelum ganti username akun',
      body: 'Lampu ini dilaporkan sebelum akun mengganti username-nya.',
      regionSlug: 'kota-cimahi',
      categorySlug: 'lampu-jalan',
    });
    const renamedProfile = await getPublicUserProfile('gap.renamed');
    expect(renamedProfile?.reports.map((r) => r.id)).toContain(renamedReport.id);
    expect(await getPublicUserProfile('gap.before')).toBeNull();
    expect(newOwner.id).not.toBe(renamed.id);

    // Dummy persona profiles still resolve via persona authorId.
    const personaProfile = await getPublicUserProfile('raka.bandung');
    expect(personaProfile?.stats.totalReports).toBeGreaterThan(0);
    expect(personaProfile?.reports.every((r) => r.authorId === 'dummy-warga-1')).toBe(true);
  });

  it('2: report draft autosave is scoped per account, guest separate', async () => {
    const guestKey = scopedStorageKey('kfj-report-draft-v1', null);
    const userAKey = scopedStorageKey('kfj-report-draft-v1', 'user-a');
    const userBKey = scopedStorageKey('kfj-report-draft-v1', 'user-b');
    expect(new Set([guestKey, userAKey, userBKey]).size).toBe(3);
    expect(guestKey).toContain('guest');

    const src = await readSource('src/features/reports/components/CreateReportForm.tsx');
    expect(src).toContain('scopedStorageKey(DRAFT_KEY, user?.id ?? null)');
    expect(src).toContain('localStorage.getItem(draftKey)');
    expect(src).toContain('localStorage.setItem(draftKey');
    expect(src).toContain('localStorage.removeItem(draftKey)');
    // The only unscoped access left is deleting the legacy ownerless draft.
    expect(src.match(/localStorage\.(?:getItem|setItem)\(DRAFT_KEY\)/g)).toBeNull();
    expect(src).toContain('hydratedScopeRef.current !== draftKey');
  });

  it('3: avatar/banner uploads are claimed on profile save; orphans expire, others rejected', async () => {
    const owner = await registerVerified('gap.avatar', 'Pemilik Avatar');
    const avatar = {
      storagePath: '/api/media/gapavatar/avatar111.webp',
      thumbPath: '/api/media/gapavatar/avatar111_thumb.webp',
    };
    const banner = {
      storagePath: '/api/media/gapavatar/banner222.webp',
      thumbPath: '/api/media/gapavatar/banner222_thumb.webp',
    };
    const orphan = {
      storagePath: '/api/media/gapavatar/orphan333.webp',
      thumbPath: '/api/media/gapavatar/orphan333_thumb.webp',
    };
    await registerUpload({ ownerId: owner.id, ...avatar, purpose: 'avatar' });
    await registerUpload({ ownerId: owner.id, ...banner, purpose: 'banner' });
    await registerUpload({ ownerId: owner.id, ...orphan, purpose: 'avatar' });

    // Another account cannot claim the owner's avatar; ghost URLs neither.
    await expect(
      claimProfileUpload('gap-intruder', avatar.thumbPath, 'avatar'),
    ).rejects.toMatchObject({
      statusCode: 400,
    });
    await expect(
      claimProfileUpload(owner.id, '/api/media/ghost/nope999.webp', 'avatar'),
    ).rejects.toMatchObject({ statusCode: 400 });
    // Wrong purpose is rejected too.
    await expect(claimProfileUpload(owner.id, banner.storagePath, 'avatar')).rejects.toMatchObject({
      statusCode: 400,
    });
    // Presets need no claim.
    await expect(claimProfileUpload(owner.id, 'preset:teal', 'banner')).resolves.toEqual({
      claimed: false,
    });

    // Owner claims avatar via thumb path (what the UI saves) and banner via
    // storage path; re-claiming is idempotent.
    await expect(claimProfileUpload(owner.id, avatar.thumbPath, 'avatar')).resolves.toEqual({
      claimed: true,
    });
    await expect(claimProfileUpload(owner.id, avatar.thumbPath, 'avatar')).resolves.toEqual({
      claimed: true,
    });
    await expect(claimProfileUpload(owner.id, banner.storagePath, 'banner')).resolves.toEqual({
      claimed: true,
    });

    // Expire everything in the registry: claimed media survives GC, the
    // unclaimed orphan avatar is collected.
    const storePath = process.env.KFJ_LOCAL_STORE_PATH as string;
    const db = JSON.parse(await fs.readFile(storePath, 'utf8')) as {
      uploads: Array<{ storagePath: string; expiresAt: string }>;
    };
    for (const upload of db.uploads) {
      upload.expiresAt = new Date(Date.now() - 1000).toISOString();
    }
    await fs.writeFile(storePath, JSON.stringify(db), 'utf8');
    expect(await cleanupExpiredUploads()).toBeGreaterThanOrEqual(1);
    expect(await getMediaVisibility(avatar.thumbPath, null)).toMatchObject({ allowed: true });
    expect(await getMediaVisibility(banner.storagePath, null)).toMatchObject({ allowed: true });
    expect(await getMediaVisibility(orphan.storagePath, null)).toEqual({ allowed: false });

    // Profile route claims before saving; migration defines the RPC + GC.
    const route = await readSource('src/app/api/profile/route.ts');
    expect(route).toContain("claimProfileUpload(session.userId, avatarUrl, 'avatar')");
    expect(route).toContain("claimProfileUpload(session.userId, bannerUrl, 'banner')");
    expect(route.indexOf('claimProfileUpload')).toBeLessThan(
      route.indexOf('updateWebsiteUserProfile({'),
    );
    const migration = await readSource('supabase/migrations/0011_backend_integrity.sql');
    expect(migration).toContain('kfj_claim_profile_upload');
    expect(migration).not.toContain("AND purpose NOT IN ('avatar', 'banner')");
  });

  it('4: shared getStatisticsCached serves layout + statistik + peta + daerah', async () => {
    const real = await getStatisticsCached(false);
    expect(real.includeSeed).toBe(false);
    const withSeed = await getStatisticsCached(true);
    expect(withSeed.includeSeed).toBe(true);

    const repo = await readSource('src/features/reports/repository.ts');
    expect(repo).toContain('export const getStatisticsCached = cache(');
    for (const file of [
      'src/app/layout.tsx',
      'src/app/statistik/page.tsx',
      'src/app/peta/page.tsx',
      'src/app/daerah/[slug]/page.tsx',
    ]) {
      const src = await readSource(file);
      expect(src).toContain('getStatisticsCached(false)');
      expect(src).not.toContain('getStatistics({');
    }
  });

  it('5: search profile payload carries authorId and UI keys use it', async () => {
    const registered = await registerVerified('gap.searchable', 'Gap Searchable');
    const byUsername = await searchPlatform('gap.searchable', null, 'profiles');
    const found = byUsername.profiles.find((p) => p.username === 'gap.searchable');
    expect(found?.authorId).toBe(registered.id);

    const author = session('gap-search-author', 'gap.author', 'Gap Author');
    await createReport({
      author,
      title: 'Drainase gapauthor tersumbat sampah plastik',
      body: 'Saluran drainase tersumbat dan air meluap ke jalan warga.',
      regionSlug: 'kota-bogor',
      categorySlug: 'drainase-banjir',
    });
    const byAuthor = await searchPlatform('gap.author', null, 'profiles');
    expect(byAuthor.profiles.find((p) => p.username === 'gap.author')?.authorId).toBe(
      'gap-search-author',
    );
    expect(byAuthor.profiles.every((p) => typeof p.authorId === 'string' && p.authorId)).toBe(true);

    const view = await readSource('src/features/search/SearchResultsView.tsx');
    expect(view).toContain('key={profile.authorId || profile.username}');
    const supabaseStore = await readSource('src/features/reports/supabase-store.ts');
    expect(supabaseStore).toContain('authorId: String(row.id)');
  });

  it('6: notification payload carries recipient userId and actorAvatarUrl', async () => {
    const author = await registerVerified('gap.notifauthor', 'Gap Notif Author');
    const actor = await registerVerified('gap.notifactor', 'Gap Notif Actor');
    const actorAvatar = '/api/media/gapactor/actor444_thumb.webp';
    await registerUpload({
      ownerId: actor.id,
      storagePath: '/api/media/gapactor/actor444.webp',
      thumbPath: actorAvatar,
      purpose: 'avatar',
    });
    await claimProfileUpload(actor.id, actorAvatar, 'avatar');
    await updateWebsiteUserProfile({
      userId: actor.id,
      username: actor.username,
      role: actor.role,
      mode: 'website',
      displayName: 'Gap Notif Actor',
      avatarUrl: actorAvatar,
    });

    const report = await createReport({
      author: session(author.id, author.username, 'Gap Notif Author'),
      title: 'Halte gapnotif tanpa bangku dan atap bocor',
      body: 'Halte ini tidak layak pakai saat hujan deras turun.',
      regionSlug: 'kota-depok',
      categorySlug: 'transportasi',
    });
    await addComment({
      reportId: report.id,
      author: session(actor.id, actor.username, 'Gap Notif Actor'),
      body: 'Saya juga mengalami hal yang sama di halte ini.',
    });

    const inbox = await listUserNotifications(author.id);
    const item = inbox.items.find((n) => n.type === 'report_comment' && n.actorId === actor.id);
    expect(item?.userId).toBe(author.id);
    expect(item?.actorAvatarUrl).toBe(actorAvatar);
    expect(inbox.items.every((n) => n.userId === author.id)).toBe(true);

    const migration = await readSource('supabase/migrations/0011_backend_integrity.sql');
    expect(migration).toContain("'userId', n.recipient_id");
    expect(migration).toContain("'actorAvatarUrl', actor.avatar_url");
    const supabaseStore = await readSource('src/features/reports/supabase-store.ts');
    expect(supabaseStore).toContain('userId: item.userId ?? recipientUuid');
  });

  it('7: domain C i18n keys exist in ID+EN and views use them', async () => {
    for (const locale of ['id', 'en'] as const) {
      const t = DICTIONARIES[locale];
      expect(t.search.errorTitle).toBeTruthy();
      expect(t.search.errorBody).toBeTruthy();
      expect(t.search.invalidRegionTitle).toBeTruthy();
      expect(t.search.invalidRegionBody).toBeTruthy();
      expect(t.search.searchAllRegions).toBeTruthy();
      expect(t.search.totalResults(7)).toContain('7');
      expect(t.search.loadMoreError).toBeTruthy();
      expect(t.feed.emptyComboDescription).toBeTruthy();
      expect(t.feed.loadMoreError).toBeTruthy();
      expect(t.map.seedPreviewNote).toBeTruthy();
      expect(t.map.emptyRealNote).toBeTruthy();
      expect(t.map.seedLoadError).toBeTruthy();
      expect(t.stats.previewSeedSuffix).toBeTruthy();
    }

    const search = await readSource('src/features/search/SearchResultsView.tsx');
    for (const key of [
      't.search.errorTitle',
      't.search.errorBody',
      't.search.invalidRegionTitle',
      't.search.invalidRegionBody',
      't.search.searchAllRegions',
      't.search.totalResults(totalResults)',
      't.search.loadMoreError',
    ]) {
      expect(search).toContain(key);
    }
    expect(search).not.toContain('Pencarian gagal dimuat.');
    expect(search).not.toContain('Cari di semua daerah');

    const feed = await readSource('src/features/reports/components/FeedView.tsx');
    expect(feed).toContain('t.feed.emptyComboDescription');
    expect(feed).toContain('t.feed.loadMoreError');
    expect(feed).not.toContain('Gagal memuat laporan berikutnya.');

    const map = await readSource('src/features/map3d/MapPageView.tsx');
    expect(map).toContain('t.map.seedPreviewNote');
    expect(map).toContain('t.map.emptyRealNote');
    expect(map).toContain('t.map.seedLoadError');
    expect(map).not.toContain('Gagal memuat data contoh.');

    const stats = await readSource('src/features/stats/StatsPageView.tsx');
    expect(stats).toContain('t.stats.previewSeedSuffix');
    expect(stats).not.toContain('termasuk laporan contoh berlabel');
  });

  it('9: /api/reports seed/includeSeed/contoh contract is one shared parser', async () => {
    const parse = (params: Record<string, string>) =>
      parseSeedVisibility((name) => params[name] ?? null);
    expect(parse({})).toEqual({ includeSeed: true, seedParamPresent: false });
    expect(parse({ contoh: '0' }).includeSeed).toBe(false);
    expect(parse({ seed: '0' }).includeSeed).toBe(false);
    expect(parse({ includeSeed: 'false' }).includeSeed).toBe(false);
    expect(parse({ includeSeed: 'tidak' }).includeSeed).toBe(false);
    expect(parse({ contoh: '1' }).includeSeed).toBe(true);
    expect(parse({ seed: '1', includeSeed: 'true', contoh: '1' }).includeSeed).toBe(true);
    expect(parse({ seed: '0', includeSeed: 'false', contoh: '0' }).includeSeed).toBe(false);
    // First alias wins, consistently everywhere.
    expect(parse({ contoh: '0', seed: '1' }).includeSeed).toBe(false);
    expect(parse({ contoh: '1', seed: '0' }).includeSeed).toBe(true);

    const route = await readSource('src/app/api/reports/route.ts');
    expect(route).toContain('parseSeedVisibility((name) => searchParams.get(name))');
    expect(route).not.toContain("searchParams.get('seed') !== '0'");
    for (const file of ['src/app/page.tsx', 'src/app/daerah/[slug]/page.tsx']) {
      expect(await readSource(file)).toContain('parseSeedVisibility');
    }
  });
});
