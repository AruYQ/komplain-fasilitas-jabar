import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addComment,
  createContentFlag,
  createReport,
  findDuplicateCandidates,
  getFollowedRegions,
  listUserNotifications,
  setFollowedRegions,
} from '@/features/reports/repository';
import type { ActiveSession } from '@/lib/auth-session';
import { isReservedUsername, registerWebsiteUser } from '@/lib/auth-users-store';
import { detectSensitiveOrSpamReason } from '@/features/reports/shared';
import { nextFollowedRegions } from '@/lib/followed-regions-store';

const SITI: ActiveSession = {
  userId: 'dummy-warga-2',
  username: 'siti.bekasi',
  displayName: 'Siti Nurhaliza',
  role: 'user',
  mode: 'dummy',
};

const GOOGLE_AUTHOR: ActiveSession = {
  userId: 'google-author-qa',
  username: 'aru.google',
  displayName: 'Aru Google',
  role: 'user',
  mode: 'google',
};

describe('Adversarial QA regressions', () => {
  let tmpDir: string;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kfj-adversarial-'));
    process.env.KFJ_LOCAL_STORE_PATH = path.join(tmpDir, 'store.json');
    process.env.KFJ_USERS_STORE_PATH = path.join(tmpDir, 'users.json');
  });

  afterAll(async () => {
    delete process.env.KFJ_LOCAL_STORE_PATH;
    delete process.env.KFJ_USERS_STORE_PATH;
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('Siti demo receives a region notification when her follow is stored server-side', async () => {
    await setFollowedRegions(SITI.userId, ['kota-bekasi']);
    expect(await getFollowedRegions(SITI.userId)).toEqual(['kota-bekasi']);

    const report = await createReport({
      author: GOOGLE_AUTHOR,
      title: 'Lampu jalan mati total di dekat terminal Bekasi Timur',
      body: 'Sudah tiga malam gelap dan membahayakan pejalan kaki yang melintas.',
      regionSlug: 'kota-bekasi',
      categorySlug: 'lampu-jalan',
    });

    const inbox = await listUserNotifications(SITI.userId);
    const regionNotifs = inbox.items.filter((n) => n.type === 'region_new_report');
    expect(regionNotifs).toHaveLength(1);
    expect(regionNotifs[0]?.reportId).toBe(report.id);
    expect(regionNotifs[0]?.regionSlug).toBe('kota-bekasi');
  });

  it('follow toggle math is per-account list based, never pin-default based', () => {
    // Default sidebar pins (Bandung/Bekasi) must not count as follows:
    // starting from an empty server list, joining Bekasi adds exactly Bekasi.
    expect(nextFollowedRegions([], 'kota-bekasi')).toEqual(['kota-bekasi']);
    expect(nextFollowedRegions(['kota-bekasi'], 'kota-bekasi')).toEqual([]);
    expect(nextFollowedRegions(['kota-bekasi'], 'kab-bandung')).toEqual([
      'kota-bekasi',
      'kab-bandung',
    ]);
  });

  it('duplicate detection stays silent for unrelated or empty titles', async () => {
    const unrelated = await findDuplicateCandidates({
      regionSlug: 'kota-bekasi',
      categorySlug: 'lampu-jalan',
      title: 'Zebra quantum xylophone unik sekali',
    });
    expect(unrelated).toEqual([]);

    const empty = await findDuplicateCandidates({
      regionSlug: 'kota-bekasi',
      categorySlug: 'lampu-jalan',
      title: '',
    });
    expect(empty).toEqual([]);

    const similar = await findDuplicateCandidates({
      regionSlug: 'kota-bekasi',
      categorySlug: 'lampu-jalan',
      title: 'Lampu jalan mati total dekat terminal',
    });
    expect(similar.length).toBeGreaterThan(0);
  });

  it('demo/seed usernames cannot be registered by a real account', async () => {
    expect(isReservedUsername('ADMIN.JABAR')).toBe(true);
    expect(isReservedUsername('siti.bekasi')).toBe(true);
    expect(isReservedUsername('galih.cimahi')).toBe(true);
    expect(isReservedUsername('warga.baru')).toBe(false);
    await expect(
      registerWebsiteUser({
        displayName: 'Penyamar Admin',
        username: 'admin.jabar',
        email: 'penyamar@example.com',
        password: 'PasswordKuat123!',
        termsAccepted: true,
      }),
    ).rejects.toThrow('tidak dapat digunakan');
  });

  it('PII is rejected at create/comment time, including grouped digits', async () => {
    expect(detectSensitiveOrSpamReason('Jalan rusak', 'hubungi +62 812-3456-7890')).toContain(
      'telepon',
    );
    expect(detectSensitiveOrSpamReason('Jalan rusak', 'NIK 3201 0101 0101 0001')).toContain('NIK');
    expect(detectSensitiveOrSpamReason('Jalan rusak', 'di km 12.5 dekat pos 0812')).toBeNull();
    await expect(
      createReport({
        author: {
          userId: 'google-pii',
          username: 'pii.user',
          displayName: 'Pii',
          role: 'user',
          mode: 'google',
        },
        title: 'Jalan berlubang besar',
        body: 'Hubungi saya di 0812-3456-7890 untuk detail lokasi lubangnya.',
        regionSlug: 'kota-bekasi',
        categorySlug: 'jalan-trotoar',
      }),
    ).rejects.toThrow('telepon');
    const clean = await createReport({
      author: {
        userId: 'google-clean',
        username: 'clean.user',
        displayName: 'Clean',
        role: 'user',
        mode: 'google',
      },
      title: 'Lampu taman mati total',
      body: 'Lampu taman mati total sejak tiga malam dan area menjadi gelap.',
      regionSlug: 'kota-bekasi',
      categorySlug: 'lampu-jalan',
    });
    await expect(
      addComment({
        reportId: clean.id,
        author: {
          userId: 'google-pii',
          username: 'pii.user',
          displayName: 'Pii',
          role: 'user',
          mode: 'google',
        },
        body: 'nomor saya 081234567890 ya',
      }),
    ).rejects.toThrow('telepon');
  });

  it('flagging content that does not exist is rejected', async () => {
    await expect(
      createContentFlag({
        reporter: GOOGLE_AUTHOR,
        targetType: 'report',
        targetId: 'tidak-ada-sama-sekali',
        reason: 'Konten ini sangat mencurigakan sekali',
      }),
    ).rejects.toThrow('tidak ditemukan');

    await expect(
      createContentFlag({
        reporter: GOOGLE_AUTHOR,
        targetType: 'comment',
        targetId: 'komentar-hantu',
        reason: 'Komentar ini sangat mencurigakan sekali',
      }),
    ).rejects.toThrow('tidak ditemukan');
  });
});
