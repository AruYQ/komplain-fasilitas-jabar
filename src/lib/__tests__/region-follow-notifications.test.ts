import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createReport,
  getFollowedRegions,
  listUserNotifications,
  setFollowedRegions,
} from '@/features/reports/repository';
import type { ActiveSession } from '@/lib/auth-session';

const AUTHOR: ActiveSession = {
  userId: 'region-author-1',
  username: 'region.author',
  displayName: 'Penulis Wilayah',
  role: 'user',
  mode: 'website',
};

const FOLLOWER: ActiveSession = {
  userId: 'region-follower-2',
  username: 'region.follower',
  displayName: 'Pengikut Wilayah',
  role: 'user',
  mode: 'website',
};

const OUTSIDER: ActiveSession = {
  userId: 'region-outsider-3',
  username: 'region.outsider',
  displayName: 'Warga Lain',
  role: 'user',
  mode: 'website',
};

describe('Region follow notifications', () => {
  let tmpDir: string;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kfj-region-follow-'));
    process.env.KFJ_LOCAL_STORE_PATH = path.join(tmpDir, 'store.json');
    process.env.KFJ_USERS_STORE_PATH = path.join(tmpDir, 'users.json');
  });

  afterAll(async () => {
    delete process.env.KFJ_LOCAL_STORE_PATH;
    delete process.env.KFJ_USERS_STORE_PATH;
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('notifies followers of a new report, never the author or non-followers, without duplicates', async () => {
    // Invalid slugs are dropped; duplicates collapse.
    const saved = await setFollowedRegions(FOLLOWER.userId, [
      'kota-bekasi',
      'kota-bekasi',
      'wilayah-ngawur',
    ]);
    expect(saved).toEqual(['kota-bekasi']);
    expect(await getFollowedRegions(FOLLOWER.userId)).toEqual(['kota-bekasi']);

    // The author also follows the region but must not notify themselves.
    await setFollowedRegions(AUTHOR.userId, ['kota-bekasi']);

    const report = await createReport({
      author: AUTHOR,
      title: 'Enam tiang lampu PJU mati total sepanjang jalan utama',
      body: 'Sudah tiga malam gelap total dan membahayakan pengendara motor yang melintas.',
      regionSlug: 'kota-bekasi',
      categorySlug: 'lampu-jalan',
    });

    const followerInbox = await listUserNotifications(FOLLOWER.userId);
    const regionNotifs = followerInbox.items.filter((n) => n.type === 'region_new_report');
    expect(regionNotifs.length).toBe(1);
    expect(regionNotifs[0]?.reportId).toBe(report.id);
    expect(regionNotifs[0]?.regionSlug).toBe('kota-bekasi');
    expect(regionNotifs[0]?.regionDisplayName).toBeTruthy();
    expect(followerInbox.unreadCount).toBe(1);

    const authorInbox = await listUserNotifications(AUTHOR.userId);
    expect(authorInbox.items.filter((n) => n.type === 'region_new_report').length).toBe(0);

    const outsiderInbox = await listUserNotifications(OUTSIDER.userId);
    expect(outsiderInbox.items.length).toBe(0);

    // A report in a region nobody follows creates no region notification.
    await createReport({
      author: AUTHOR,
      title: 'Trotoar rusak parah di depan pasar tradisional kota',
      body: 'Ubin trotoar banyak yang lepas dan membahayakan pejalan kaki lanjut usia.',
      regionSlug: 'kota-bogor',
      categorySlug: 'jalan-trotoar',
    });
    const after = await listUserNotifications(FOLLOWER.userId);
    expect(after.items.filter((n) => n.type === 'region_new_report').length).toBe(1);

    // Unfollowing stops future notifications.
    await setFollowedRegions(FOLLOWER.userId, []);
    await createReport({
      author: AUTHOR,
      title: 'Drainase tersumbat menyebabkan genangan di persimpangan',
      body: 'Setiap hujan deras air meluap ke badan jalan dan mengganggu arus lalu lintas.',
      regionSlug: 'kota-bekasi',
      categorySlug: 'drainase-banjir',
    });
    const final = await listUserNotifications(FOLLOWER.userId);
    expect(final.items.filter((n) => n.type === 'region_new_report').length).toBe(1);
  });
});
