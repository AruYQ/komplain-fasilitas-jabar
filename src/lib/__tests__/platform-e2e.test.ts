import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  MAX_REPORTS_PER_HOUR,
  RepositoryError,
  addComment,
  createContentFlag,
  createReport,
  findDuplicateCandidates,
  getRegionRating,
  getReportDetail,
  getStatistics,
  hideComment,
  listModerationData,
  queryFeedReports,
  registerUpload,
  reviewContentFlag,
  searchPlatform,
  submitRegionRating,
  toggleVote,
  updateReportContent,
  updateReportStatus,
} from '@/features/reports/repository';
import type { ActiveSession } from '@/lib/auth-session';
import { FACILITY_CATEGORIES } from '@/lib/constants';
import { formatHonestResolution, formatRelativeTime, formatTrendDelta } from '@/lib/format';
import { DICTIONARIES } from '@/lib/i18n';

const CITIZEN_A: ActiveSession = {
  userId: 'test-warga-a',
  username: 'warga.a',
  displayName: 'Warga A',
  role: 'user',
  mode: 'dummy',
};

const CITIZEN_B: ActiveSession = {
  userId: 'test-warga-b',
  username: 'warga.b',
  displayName: 'Warga B',
  role: 'user',
  mode: 'dummy',
};

const MODERATOR: ActiveSession = {
  userId: 'test-mod-1',
  username: 'mod.jabar',
  displayName: 'Moderator Uji',
  role: 'moderator',
  mode: 'dummy',
};

let tmpDir = '';

beforeAll(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kfj-e2e-'));
  process.env.KFJ_LOCAL_STORE_PATH = path.join(tmpDir, 'store.json');
});

afterAll(async () => {
  delete process.env.KFJ_LOCAL_STORE_PATH;
  if (tmpDir) {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

describe('Alur End-to-End Platform Reddit-Civic Jawa Barat', () => {
  it('statistik publik awal mengecualikan seluruh data contoh (is_seed = true)', async () => {
    const publicStats = await getStatistics({ includeSeed: false });
    expect(publicStats.summary.totalReports).toBe(0);
    expect(publicStats.summary.seedReportsCount).toBeGreaterThan(0);
    expect(publicStats.summary.totalRegions).toBe(27);
    expect(publicStats.regions).toHaveLength(27);
    expect(publicStats.regions.every((r) => r.normalizedUrgency === 0)).toBe(true);
  });

  it('menjalankan alur lapor -> cek duplikat -> vote idempoten -> nested comment -> moderasi berbukti -> statistik jujur', async () => {
    // 1. Citizen A creates a real report in Kota Bandung
    const created = await createReport({
      author: CITIZEN_A,
      title: 'Lampu penerangan jalan mati total di persimpangan Cibiru',
      body: 'Sudah tiga malam jalanan gelap gulita sehingga pengendara motor sangat rawan kecelakaan.',
      regionSlug: 'kota-bandung',
      categorySlug: 'lampu-jalan',
      districtName: 'Cibiru',
      locationLabel: 'Dekat bundaran timur',
    });

    expect(created.isSeed).toBe(false);
    expect(created.status).toBe('baru');
    expect(created.voteCount).toBe(1); // author auto-endorse

    // 2. Smart duplicate check detects it for same region + category
    const dups = await findDuplicateCandidates({
      regionSlug: 'kota-bandung',
      categorySlug: 'lampu-jalan',
      title: 'Lampu mati di Cibiru',
    });
    expect(dups.some((d) => d.id === created.id)).toBe(true);

    // 3. Citizen B endorses, switches to downvote, then cancels vote (idempotent)
    const up = await toggleVote(created.id, CITIZEN_B.userId, 1);
    expect(up).toMatchObject({ voted: true, viewerVote: 1, voteCount: 2, autoVerified: false });
    const switchedDown = await toggleVote(created.id, CITIZEN_B.userId, -1);
    expect(switchedDown).toMatchObject({
      voted: false,
      viewerVote: -1,
      voteCount: 0,
      autoVerified: false,
    });
    const cleared = await toggleVote(created.id, CITIZEN_B.userId, -1);
    expect(cleared).toMatchObject({
      voted: false,
      viewerVote: 0,
      voteCount: 1,
      autoVerified: false,
    });

    // 4. Nested comment thread (root + reply)
    const rootComment = await addComment({
      reportId: created.id,
      author: CITIZEN_B,
      body: 'Benar, malam ini masih gelap total.',
    });
    const replyComment = await addComment({
      reportId: created.id,
      author: CITIZEN_A,
      parentId: rootComment.id,
      body: 'Terima kasih konfirmasinya!',
    });
    expect(replyComment.parentId).toBe(rootComment.id);

    // 5. Normal user is blocked from moderator actions & admin queue
    await expect(listModerationData(CITIZEN_B)).rejects.toThrow(RepositoryError);
    await expect(
      updateReportStatus({
        reportId: created.id,
        actor: CITIZEN_B,
        toStatus: 'terverifikasi',
      }),
    ).rejects.toThrow(RepositoryError);

    // 6. Moderator cannot set 'selesai' without proof photo
    await expect(
      updateReportStatus({
        reportId: created.id,
        actor: MODERATOR,
        toStatus: 'selesai',
        note: 'Coba tanpa foto',
      }),
    ).rejects.toThrow(RepositoryError);

    // 7. Moderator succeeds with a registered bukti_selesai upload
    await registerUpload({
      ownerId: MODERATOR.userId,
      storagePath: '/api/media/test/proof.webp',
      thumbPath: '/api/media/test/proof_thumb.webp',
      purpose: 'bukti_selesai',
    });
    const resolved = await updateReportStatus({
      reportId: created.id,
      actor: MODERATOR,
      toStatus: 'selesai',
      note: 'Lampu PJU sudah menyala kembali dengan bukti foto.',
      proofPhoto: {
        storagePath: '/api/media/test/proof.webp',
        thumbPath: '/api/media/test/proof_thumb.webp',
      },
    });
    expect(resolved.status).toBe('selesai');
    expect(resolved.resolvedAt).not.toBeNull();
    expect(resolved.statusHistory.length).toBeGreaterThanOrEqual(2);

    // 8. Public statistics now reflect EXACTLY 1 real resolved report in Kota Bandung
    const statsAfter = await getStatistics({ includeSeed: false });
    expect(statsAfter.summary.totalReports).toBe(1);
    expect(statsAfter.summary.resolvedReports).toBe(1);
    expect(statsAfter.summary.activeReports).toBe(0);
    const bandung = statsAfter.regions.find((r) => r.regionSlug === 'kota-bandung');
    expect(bandung?.totalReports).toBe(1);
    expect(bandung?.resolvedReports).toBe(1);
    expect(bandung?.medianResolutionDays).toBeNull(); // < 5 resolved sample safeguard

    // 9. Content flag deduplication + moderator review
    const flag = await createContentFlag({
      reporter: CITIZEN_A,
      targetType: 'comment',
      targetId: rootComment.id,
      reason: 'Pengujian antrean aduan konten moderasi',
    });
    await expect(
      createContentFlag({
        reporter: CITIZEN_A,
        targetType: 'comment',
        targetId: rootComment.id,
        reason: 'Duplikat aduan harus ditolak',
      }),
    ).rejects.toThrow(RepositoryError);

    const reviewed = await reviewContentFlag({
      flagId: flag.id,
      actor: MODERATOR,
      state: 'reviewed',
    });
    expect(reviewed.state).toBe('reviewed');

    // 10. Moderator hides comment with audit reason & detail excludes it for public
    await hideComment({
      commentId: replyComment.id,
      actor: MODERATOR,
      reason: 'Pengujian penyembunyian komentar dengan alasan audit',
    });
    const publicDetail = await getReportDetail(created.id, CITIZEN_A.userId, false);
    expect(publicDetail?.comments.some((c) => c.id === replyComment.id)).toBe(false);
  });

  it('menahan spam pembuatan laporan melebihi batas rate limit server per jam', async () => {
    const spammer: ActiveSession = {
      userId: 'test-spammer',
      username: 'spammer.test',
      displayName: 'Spammer Uji',
      role: 'user',
      mode: 'dummy',
    };

    for (let i = 0; i < MAX_REPORTS_PER_HOUR; i++) {
      await createReport({
        author: spammer,
        title: `Laporan uji rate limit nomor ${i + 1} di wilayah Garut`,
        body: 'Deskripsi laporan cukup panjang untuk melewati validasi minimum 15 karakter.',
        regionSlug: 'kab-garut',
        categorySlug: 'jalan-trotoar',
      });
    }

    await expect(
      createReport({
        author: spammer,
        title: 'Laporan keenam dalam satu jam harus ditolak server',
        body: 'Deskripsi laporan cukup panjang untuk melewati validasi minimum 15 karakter.',
        regionSlug: 'kab-garut',
        categorySlug: 'jalan-trotoar',
      }),
    ).rejects.toThrow(/maksimal/i);

    // Also verify single active region urgency normalization does not produce NaN
    const stats = await getStatistics({ includeSeed: false });
    const garut = stats.regions.find((r) => r.regionSlug === 'kab-garut');
    expect(garut?.activeReports).toBe(MAX_REPORTS_PER_HOUR);
    expect(Number.isFinite(garut?.normalizedUrgency)).toBe(true);
    expect(garut?.normalizedUrgency).toBeGreaterThan(0);

    // Feed Trending places active Garut reports above resolved Kota Bandung report
    const feed = await queryFeedReports({ sort: 'trending', includeSeed: false });
    expect(feed.items[0]?.regionSlug).toBe('kab-garut');
  });

  it('mendukung downvote dengan lantai skor nol, rating wilayah 27 kab/kota, pencarian global, dan statusBreakdown statistik', async () => {
    // 1. Downvotes cannot push the public score below zero
    const feed = await queryFeedReports({ sort: 'terbaru', includeSeed: false });
    const target = feed.items[0];
    expect(target).toBeDefined();
    if (target) {
      await toggleVote(target.id, 'voter-neg-1', -1);
      const neg2 = await toggleVote(target.id, 'voter-neg-2', -1);
      expect(neg2.viewerVote).toBe(-1);
      expect(neg2.voteCount).toBe(0);
    }

    // 2. Region rating: empty region has no seed ratings; seeded region has seed ratings
    const emptyRating = await getRegionRating('kab-majalengka', null, true);
    expect(emptyRating.totalRatings).toBe(0);
    expect(emptyRating.averageScore).toBeNull();
    expect(emptyRating.includesSeed).toBe(false);

    const seededRating = await getRegionRating('kota-bandung', null, true);
    expect(seededRating.totalRatings).toBeGreaterThanOrEqual(6);
    expect(seededRating.includesSeed).toBe(true);

    // Real user rating on Majalengka updates real-only summary
    const submitted = await submitRegionRating('kab-majalengka', CITIZEN_A.userId, 4, 'Cukup baik');
    expect(submitted.viewerRating).toBe(4);
    expect(submitted.totalRatings).toBe(1);
    expect(submitted.averageScore).toBe(4);
    expect(submitted.isSmallSample).toBe(true);

    // 3. Global search groups regions, categories, and reports
    const searchRes = await searchPlatform('bandung');
    expect(searchRes.regions.some((r) => r.slug === 'kota-bandung')).toBe(true);
    expect(searchRes.reports.length).toBeGreaterThan(0);

    // 4. Statistics payload includes statusBreakdown & provincial ratings
    const statsReal = await getStatistics({ includeSeed: false });
    expect(statsReal.statusBreakdown.selesai).toBeGreaterThanOrEqual(1);
    expect(statsReal.totalProvinceRatings).toBe(1);
    expect(statsReal.averageProvinceRating).toBe(4);

    const statsSeed = await getStatistics({ includeSeed: true });
    expect(statsSeed.totalProvinceRatings).toBeGreaterThan(100);
    expect(statsSeed.averageProvinceRating).not.toBeNull();
  });
  it('mengizinkan pemilik menyunting laporan baru/terverifikasi dengan versi terbaru', async () => {
    const report = await createReport({
      author: CITIZEN_A,
      title: 'Contoh uji lampu jalan redup',
      body: 'Contoh isi laporan yang akan dikoreksi oleh penulis.',
      regionSlug: 'kota-bandung',
      categorySlug: 'lampu-jalan',
    });
    const edit = {
      reportId: report.id,
      actorId: CITIZEN_A.userId,
      expectedUpdatedAt: report.updatedAt,
      title: 'Contoh uji lampu jalan mati',
      body: 'Contoh deskripsi yang telah dikoreksi oleh penulis.',
    };

    await expect(updateReportContent({ ...edit, actorId: CITIZEN_B.userId })).rejects.toMatchObject(
      {
        statusCode: 404,
      },
    );
    await expect(updateReportContent({ ...edit, title: 'Pendek' })).rejects.toMatchObject({
      statusCode: 400,
    });
    await expect(
      updateReportContent({
        ...edit,
        body: 'Contoh pola sensitif 0000000000000000 untuk uji saja.',
      }),
    ).rejects.toMatchObject({ statusCode: 422 });

    const [first, second] = await Promise.allSettled([
      updateReportContent(edit),
      updateReportContent({ ...edit, title: 'Contoh suntingan bersamaan' }),
    ]);
    expect(first.status).toBe('fulfilled');
    expect(second).toMatchObject({ status: 'rejected', reason: { statusCode: 409 } });
    const edited = await getReportDetail(report.id, CITIZEN_A.userId);
    expect(edited).toMatchObject({
      title: edit.title,
      body: edit.body,
      status: report.status,
      voteCount: report.voteCount,
      photos: report.photos,
      statusHistory: report.statusHistory,
    });

    const reviewed = await updateReportStatus({
      reportId: report.id,
      actor: MODERATOR,
      toStatus: 'terverifikasi',
      note: 'Contoh verifikasi moderator.',
    });
    // Edit after verification is allowed and recorded; with no non-author
    // support to protect, verification status is retained.
    const reverified = await updateReportContent({
      ...edit,
      expectedUpdatedAt: reviewed.updatedAt,
      title: 'Contoh uji lampu jalan padam total',
    });
    expect(reverified.editCount).toBeGreaterThan(0);
    expect(reverified.editedAt).not.toBeNull();
    const afterEdit = await getReportDetail(report.id, CITIZEN_A.userId);
    expect(afterEdit?.status).toBe('terverifikasi');
  });
});

describe('Kejujuran Formatter & Paritas Multi-Bahasa (ID / EN)', () => {
  it('menerapkan aturan sampel kecil < 5 dan guard pembagian nol', () => {
    expect(formatHonestResolution(0, 0, 'id')).toBe('Belum ada data');
    expect(formatHonestResolution(0, 0, 'en')).toBe('No data yet');
    expect(formatHonestResolution(2, 3, 'id')).toBe('2 dari 3 selesai');
    expect(formatHonestResolution(2, 3, 'en')).toBe('2 of 3 resolved');
    expect(formatHonestResolution(4, 8, 'id')).toBe('50%');
    expect(formatTrendDelta(3, 0, 'id')).toBe('+3 laporan baru');
    expect(formatRelativeTime(new Date().toISOString(), 'id')).toBe('baru saja');
    expect(formatRelativeTime(new Date().toISOString(), 'en')).toBe('just now');
  });

  it('memiliki kamus lengkap ID dan EN untuk seluruh 9 kategori dan 5 status', () => {
    for (const locale of ['id', 'en'] as const) {
      const dict = DICTIONARIES[locale];
      expect(dict.appName.length).toBeGreaterThan(0);
      for (const cat of FACILITY_CATEGORIES) {
        expect(dict.categories[cat.slug].length).toBeGreaterThan(0);
      }
      for (const st of [
        'baru',
        'terverifikasi',
        'ditangani',
        'selesai',
        'disembunyikan',
      ] as const) {
        expect(dict.status[st].length).toBeGreaterThan(0);
      }
    }
  });
});
