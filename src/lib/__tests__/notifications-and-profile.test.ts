import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addComment,
  createReport,
  getPublicUserProfile,
  getReportDetail,
  listUserNotifications,
  markUserNotificationsRead,
  queryFeedReports,
  toggleVote,
} from '@/features/reports/repository';
import type { ActiveSession } from '@/lib/auth-session';
import {
  AuthStoreError,
  registerWebsiteUser,
  updateWebsiteUserProfile,
  verifyWebsiteOtp,
} from '@/lib/auth-users-store';
import { checkDistributedRateLimit } from '@/lib/security/request-guard';

const AUTHOR_USER: ActiveSession = {
  userId: 'notif-author-1',
  username: 'notif.author',
  displayName: 'Penulis Laporan',
  role: 'user',
  mode: 'website',
};

const ACTOR_USER: ActiveSession = {
  userId: 'notif-actor-2',
  username: 'notif.actor',
  displayName: 'Warga Pendukung',
  role: 'user',
  mode: 'website',
};

const REPLIER_USER: ActiveSession = {
  userId: 'notif-replier-3',
  username: 'notif.replier',
  displayName: 'Warga Penanggap',
  role: 'user',
  mode: 'website',
};

describe('Notifications anti-spam, profile editing & distributed rate limit', () => {
  let tmpDir: string;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kfj-notif-'));
    process.env.KFJ_LOCAL_STORE_PATH = path.join(tmpDir, 'store.json');
    process.env.KFJ_USERS_STORE_PATH = path.join(tmpDir, 'users.json');
  });

  afterAll(async () => {
    delete process.env.KFJ_LOCAL_STORE_PATH;
    delete process.env.KFJ_USERS_STORE_PATH;
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('creates upvote and comment notifications while blocking toggle-spam duplicates via cooldown', async () => {
    const report = await createReport({
      author: AUTHOR_USER,
      title: 'Lampu taman alun-alun padam total tiga malam',
      body: 'Seluruh sisi utara gelap gulita dan rawan tersandung bagi pejalan kaki.',
      regionSlug: 'kota-bandung',
      categorySlug: 'lampu-jalan',
    });

    // Self-vote or already-voted author should never create self-notification
    const selfNotifs = await listUserNotifications(AUTHOR_USER.userId);
    expect(selfNotifs.items.length).toBe(0);

    // Upvote by actor creates 1 notification
    await toggleVote(report.id, ACTOR_USER.userId, 1, {
      username: ACTOR_USER.username,
      displayName: ACTOR_USER.displayName,
    });
    // Spam toggle off + on within cooldown must NOT spam duplicate upvote notifications
    await toggleVote(report.id, ACTOR_USER.userId, 1, {
      username: ACTOR_USER.username,
      displayName: ACTOR_USER.displayName,
    });
    await toggleVote(report.id, ACTOR_USER.userId, 1, {
      username: ACTOR_USER.username,
      displayName: ACTOR_USER.displayName,
    });

    // Comment by actor creates report_comment notification; immediate second comment hits 45s cooldown
    const firstComment = await addComment({
      reportId: report.id,
      author: ACTOR_USER,
      body: 'Betul, tadi malam saya lewat sana juga gelap sekali.',
    });
    await addComment({
      reportId: report.id,
      author: ACTOR_USER,
      body: 'Semoga cepat diperbaiki minggu ini.',
    });

    // Reply by third user notifies parent comment author (comment_reply) + report author
    await addComment({
      reportId: report.id,
      author: REPLIER_USER,
      parentId: firstComment.id,
      body: 'Setuju, sudah saya teruskan ke RW setempat.',
    });

    const authorInbox = await listUserNotifications(AUTHOR_USER.userId);
    const upvoteNotifs = authorInbox.items.filter((n) => n.type === 'report_upvote');
    const commentNotifs = authorInbox.items.filter(
      (n) => n.type === 'report_comment' && n.actorId === ACTOR_USER.userId,
    );
    expect(upvoteNotifs.length).toBe(1);
    expect(commentNotifs.length).toBe(1);
    expect(authorInbox.unreadCount).toBeGreaterThanOrEqual(2);

    const actorInbox = await listUserNotifications(ACTOR_USER.userId);
    expect(actorInbox.items.some((n) => n.type === 'comment_reply')).toBe(true);

    // Mark single notification read then mark all read
    const firstId = authorInbox.items[0]?.id;
    expect(firstId).toBeTruthy();
    const afterOne = await markUserNotificationsRead(AUTHOR_USER.userId, firstId);
    expect(afterOne.unreadCount).toBe(authorInbox.unreadCount - 1);

    const afterAll = await markUserNotificationsRead(AUTHOR_USER.userId);
    expect(afterAll.unreadCount).toBe(0);
  });

  it('allows registered users to update displayName, region, and avatarUrl safely', async () => {
    const reg = await registerWebsiteUser({
      displayName: 'Budi Awal',
      username: 'budi.profil',
      email: 'budi.profil@example.id',
      password: 'Password123',
      regionSlug: 'kota-bandung',
      termsAccepted: true,
    });
    const verified = await verifyWebsiteOtp({ email: reg.email, code: reg.devOtpCode });

    const updated = await updateWebsiteUserProfile({
      userId: verified.id,
      username: verified.username,
      role: verified.role,
      mode: 'website',
      displayName: 'Budi Santoso Baru',
      regionSlug: 'kota-cimahi',
      avatarUrl: '/api/media/budi/550e8400-e29b-41d4-a716-446655440000.webp',
      bannerUrl: 'preset:teal',
    });

    expect(updated.displayName).toBe('Budi Santoso Baru');
    expect(updated.initials).toBe('BS');
    expect(updated.regionHint).toBe('Kota Cimahi');
    expect(updated.avatarUrl).toBe('/api/media/budi/550e8400-e29b-41d4-a716-446655440000.webp');
    expect(updated.bannerUrl).toBe('preset:teal');

    const profile = await getPublicUserProfile('budi.profil');
    expect(profile?.displayName).toBe('Budi Santoso Baru');
    expect(profile?.avatarUrl).toBe('/api/media/budi/550e8400-e29b-41d4-a716-446655440000.webp');
    expect(profile?.bannerUrl).toBe('preset:teal');

    // Report and comment created by Budi should hydrate authorAvatarUrl across feed & detail
    const budiSession: ActiveSession = {
      userId: verified.id,
      username: verified.username,
      displayName: updated.displayName,
      role: verified.role,
      mode: 'website',
      avatarUrl: updated.avatarUrl,
      bannerUrl: updated.bannerUrl,
    };
    const budiReport = await createReport({
      author: budiSession,
      title: 'Halte bus kota tanpa atap peneduh hujan',
      body: 'Atap halte sudah lama hilang sehingga warga kehujanan saat menunggu bus.',
      regionSlug: 'kota-cimahi',
      categorySlug: 'transportasi',
    });
    await addComment({
      reportId: budiReport.id,
      author: budiSession,
      body: 'Foto kondisi halte akan saya susulkan besok pagi.',
    });

    const feed = await queryFeedReports({ regionSlug: 'kota-cimahi', sort: 'terbaru' });
    const feedItem = feed.items.find((item) => item.id === budiReport.id);
    expect(feedItem?.authorAvatarUrl).toBe(
      '/api/media/budi/550e8400-e29b-41d4-a716-446655440000.webp',
    );

    const detail = await getReportDetail(budiReport.id);
    expect(detail?.authorAvatarUrl).toBe(
      '/api/media/budi/550e8400-e29b-41d4-a716-446655440000.webp',
    );
    expect(detail?.comments[0]?.authorAvatarUrl).toBe(
      '/api/media/budi/550e8400-e29b-41d4-a716-446655440000.webp',
    );

    const cleared = await updateWebsiteUserProfile({
      userId: verified.id,
      username: verified.username,
      role: verified.role,
      mode: 'website',
      displayName: 'Budi Santoso Baru',
      regionSlug: 'kota-cimahi',
      clearBanner: true,
    });
    expect(cleared.bannerUrl).toBeNull();

    await expect(
      updateWebsiteUserProfile({
        userId: 'dummy-warga-1',
        username: 'raka.bandung',
        role: 'user',
        mode: 'dummy',
        displayName: 'Harus Ditolak',
      }),
    ).rejects.toBeInstanceOf(AuthStoreError);
  });

  it('enforces distributed rate limit burst protection', async () => {
    const req = new Request('https://komplain-fasilitas-jabar.vercel.app/api/search', {
      headers: { 'x-vercel-forwarded-for': '203.0.113.77' },
    });
    expect(await checkDistributedRateLimit(req, 'test-ddos-burst', 2, 60_000)).toBeNull();
    expect(await checkDistributedRateLimit(req, 'test-ddos-burst', 2, 60_000)).toBeNull();
    const blocked = await checkDistributedRateLimit(req, 'test-ddos-burst', 2, 60_000);
    expect(blocked?.status).toBe(429);
  });
});
