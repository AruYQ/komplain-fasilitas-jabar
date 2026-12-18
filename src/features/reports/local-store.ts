import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ActiveSession } from '@/lib/auth-session';
import {
  getPublicWebsiteUserByAuthorId,
  getWebsiteUserByUsername,
  getWebsiteUsersAvatarMap,
  listWebsiteUserProfileMedia,
  listWebsiteUsersForSearch,
} from '@/lib/auth-users-store';
import { getLocalDataDir } from '@/lib/storage-dir';
import { calculateUrgencyScore, type CategorySlug, type ReportStatus } from '@/lib/constants';
import { DUMMY_PERSONAS, isModeratorRole } from '@/lib/dummy-personas-utils';
import { getCategoryBySlug, getRegionBySlug } from '@/lib/format';
import {
  graphemeLength,
  isAllowedReportMediaUrl,
  sanitizeBlurDataUrl,
  sanitizeIdentityText,
  sanitizePlainText,
} from '@/lib/security/input-sanitizer';
import type { ContentReportState, ContentReportTarget, PhotoKind } from '@/lib/supabase/types';
import { toSupabaseUserUuid } from '@/lib/supabase/uuid';
import {
  AUTO_VERIFY_PHOTO_VOTES,
  AUTO_VERIFY_TEXT_VOTES,
  COMMENT_MAX,
  COMMENT_MIN,
  FLAG_AUTO_HIDE_THRESHOLD,
  MAX_COMMENT_DEPTH,
  MAX_COMMENTS_PER_HOUR,
  MAX_IDENTICAL_COMMENTS_PER_HOUR,
  MAX_REPORTS_PER_HOUR,
  RepositoryError,
  assertGraphemeLength,
  assertStatusTransition,
  buildSearchPayload,
  buildStatisticsPayload,
  detectSensitiveOrSpamReason,
  matchesAllTokens,
  searchTokens,
  validateReportContentEdit,
  validateReportPhotoInputs,
  validateReportText,
  type SearchProfileCandidate,
} from './shared';
import type {
  ContentFlagItem,
  FeedQueryParams,
  FeedQueryResult,
  NotificationItem,
  NotificationType,
  NotificationsPayload,
  PublicProfileCommentItem,
  PublicUserProfile,
  RegionRatingSummary,
  ReportCommentItem,
  ReportContent,
  ReportDetailItem,
  ReportFeedItem,
  ReportPhotoItem,
  SearchResultsPayload,
  SearchScope,
  StatisticsPayload,
  StatusHistoryItem,
  UpdateReportContentInput,
  VoteValue,
} from './types';

const NOTIFICATION_UPVOTE_COOLDOWN_MS = 15 * 60 * 1000;
const NOTIFICATION_COMMENT_COOLDOWN_MS = 45 * 1000;
const NOTIFICATION_MAX_PER_HOUR = 25;
const NOTIFICATION_MAX_PER_USER = 50;

const STORE_VERSION = 5;
export const UPLOAD_TTL_MS = 24 * 3600 * 1000;

export { MAX_COMMENTS_PER_HOUR, MAX_REPORTS_PER_HOUR, RepositoryError };

interface StoredReport {
  id: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  regionSlug: string;
  categorySlug: CategorySlug;
  title: string;
  body: string;
  status: ReportStatus;
  districtName: string | null;
  locationLabel: string | null;
  isSeed: boolean;
  createdAt: string;
  updatedAt: string;
  editedAt?: string | null;
  editCount?: number;
  resolvedAt: string | null;
  /** Status to restore when unhidden; set while disembunyikan. */
  statusBeforeHide?: ReportStatus | null;
  /** True when hidden by flag threshold rather than a moderator. */
  autoHidden?: boolean;
}

interface StoredEditHistory {
  id: string;
  reportId: string;
  editorId: string;
  previousTitle: string;
  previousBody: string;
  newTitle: string;
  newBody: string;
  /** Storage paths of the initial photos before/after (photo edits). */
  previousPhotos?: string[];
  newPhotos?: string[];
  substantive: boolean;
  resetVoteCount: number;
  createdAt: string;
}

export interface StoredUpload {
  storagePath: string;
  thumbPath: string;
  ownerId: string;
  purpose: string;
  usedAt: string | null;
  usedByReportId: string | null;
  expiresAt: string;
  createdAt: string;
}

interface StoredAudit {
  id: string;
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  reason: string | null;
  createdAt: string;
}

interface StoredVote {
  reportId: string;
  userId: string;
  value: 1 | -1;
  createdAt: string;
}

export interface RegionRatingRecord {
  id: string;
  regionSlug: string;
  userId: string;
  score: 1 | 2 | 3 | 4 | 5;
  note: string | null;
  isSeed: boolean;
  createdAt: string;
  updatedAt: string;
}

interface StoredPhoto extends ReportPhotoItem {
  reportId: string;
  /** Status-history entry this proof photo is bound to (bukti_selesai). */
  statusHistoryId?: string | null;
}

interface StoredFlag {
  id: string;
  reporterId: string;
  reporterName: string;
  targetType: ContentReportTarget;
  targetId: string;
  reason: string;
  state: ContentReportState;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

interface StoredNotification extends NotificationItem {
  recipientId: string;
}

interface StoredRegionFollow {
  userId: string;
  regionSlug: string;
  createdAt: string;
}

interface LocalDbSchema {
  version: number;
  reports: StoredReport[];
  photos: StoredPhoto[];
  votes: StoredVote[];
  comments: ReportCommentItem[];
  statusHistory: StatusHistoryItem[];
  flags: StoredFlag[];
  regionRatings: RegionRatingRecord[];
  notifications?: StoredNotification[];
  regionFollows?: StoredRegionFollow[];
  editHistory?: StoredEditHistory[];
  uploads?: StoredUpload[];
  auditLog?: StoredAudit[];
}

function getStorePath(): string {
  if (process.env.KFJ_LOCAL_STORE_PATH) {
    return path.resolve(process.env.KFJ_LOCAL_STORE_PATH);
  }
  return path.join(getLocalDataDir(), 'store.json');
}

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86400 * 1000).toISOString();
}

const EXAMPLE_MEDIA = {
  'bandung-pothole': {
    storagePath: '/examples/bandung-pothole.webp',
    thumbPath: '/examples/bandung-pothole-thumb.webp',
    blurDataUrl:
      'data:image/webp;base64,UklGRkIAAABXRUJQVlA4IDYAAACQAQCdASoQAAkABIByJYwAAWn4eAAA/s9zXaj17r7tOuJ/f7AQ0FkM6MqJG7tT3SVK9EDgAAA=',
  },
  'bekasi-pju': {
    storagePath: '/examples/bekasi-pju.webp',
    thumbPath: '/examples/bekasi-pju-thumb.webp',
    blurDataUrl:
      'data:image/webp;base64,UklGRj4AAABXRUJQVlA4IDIAAADQAQCdASoQAAkABIByJYwCdAEJJo0CAAD+h2ZfvzKPerIV8iP9I9tUtIjzyx4vQ6qAAA==',
  },
  'kab-bandung-drain': {
    storagePath: '/examples/kab-bandung-drain.webp',
    thumbPath: '/examples/kab-bandung-drain-thumb.webp',
    blurDataUrl:
      'data:image/webp;base64,UklGRkgAAABXRUJQVlA4IDwAAADwAQCdASoQAAkABIByJYwAAxbkqKTUHwAAziQuQqvdpzlOSWs6ZSDPeyzdCY4kZRUUnN6t5oZl2WAAAAA=',
  },
  'bogor-halte-before': {
    storagePath: '/examples/bogor-halte-before.webp',
    thumbPath: '/examples/bogor-halte-before-thumb.webp',
    blurDataUrl:
      'data:image/webp;base64,UklGRkQAAABXRUJQVlA4IDgAAACQAQCdASoQAAkABIByJYwC7ABNDAAA/oblGcEMMiH36NxbF7eCbWgseN6cRoQ0RcedOwSzAQZkAA==',
  },
  'bogor-halte-after': {
    storagePath: '/examples/bogor-halte-after.webp',
    thumbPath: '/examples/bogor-halte-after-thumb.webp',
    blurDataUrl:
      'data:image/webp;base64,UklGRkIAAABXRUJQVlA4IDYAAACwAQCdASoQAAkABIByJQBdgB075kJgAP7p6j1Q97UbdZBWDXiXnKNIZFogmT5ReJqd4yn0AAA=',
  },
  'garut-water-pipe': {
    storagePath: '/examples/garut-water-pipe.webp',
    thumbPath: '/examples/garut-water-pipe-thumb.webp',
    blurDataUrl:
      'data:image/webp;base64,UklGRkgAAABXRUJQVlA4IDwAAACwAQCdASoQAAkABIByJZQC7ACovVsAAP6jeBI2O/CBpSlHUWXxLs8QCLYnVeLsjbSTPYxLi5HGJbEeAAA=',
  },
  'depok-trash': {
    storagePath: '/examples/depok-trash.webp',
    thumbPath: '/examples/depok-trash-thumb.webp',
    blurDataUrl:
      'data:image/webp;base64,UklGRkwAAABXRUJQVlA4IEAAAADQAQCdASoQAAkABIByJQBdgCP/91l7UADOPdqO8EaXuAyT3i6HZkGC8pr1+rPK0F38XLrC5nGewdBZWFrKMAAA',
  },
  'sukabumi-taman': {
    storagePath: '/examples/sukabumi-taman.webp',
    thumbPath: '/examples/sukabumi-taman-thumb.webp',
    blurDataUrl:
      'data:image/webp;base64,UklGRkgAAABXRUJQVlA4IDwAAACQAQCdASoQAAkABIByJQBdgB0vVSAA/rw3JAJyf2quuutibhi4byAJkPlNlb1yl3YKZcjdEpE3vw5KAAA=',
  },
  'cianjur-fasilitas': {
    storagePath: '/examples/cianjur-fasilitas.webp',
    thumbPath: '/examples/cianjur-fasilitas-thumb.webp',
    blurDataUrl:
      'data:image/webp;base64,UklGRlAAAABXRUJQVlA4IEQAAADQAQCdASoQAAkABIByJZACdADRHnXoAAD+3W+ScJpVvsosptUtA9VZO7fH7QtkRcS3mleDKEzFAyPR+bI4jDWKlwAAAA==',
  },
  'cirebon-rambu': {
    storagePath: '/examples/cirebon-rambu.webp',
    thumbPath: '/examples/cirebon-rambu-thumb.webp',
    blurDataUrl:
      'data:image/webp;base64,UklGRkwAAABXRUJQVlA4IEAAAADwAQCdASoQAAkABIByJQBOgCIioaGmvAAA/Pv7xoPhRSZHbBW9YVW8Gu+PGHaPTRJzeCggfuqjTxR65NpSIAAA',
  },
  'karawang-banjir': {
    storagePath: '/examples/karawang-banjir.webp',
    thumbPath: '/examples/karawang-banjir-thumb.webp',
    blurDataUrl:
      'data:image/webp;base64,UklGRkgAAABXRUJQVlA4IDwAAACQAQCdASoQAAkABIByJZQAASbKlwAA/tn8OpBu12bso8f5dxeiZFqgqlkjZmqOmxX/qJfwNVlCtKEAAAA=',
  },
  'pangandaran-promenade': {
    storagePath: '/examples/pangandaran-promenade.webp',
    thumbPath: '/examples/pangandaran-promenade-thumb.webp',
    blurDataUrl:
      'data:image/webp;base64,UklGRk4AAABXRUJQVlA4IEIAAACQAQCdASoQAAkABIByJYwCdABV8gAA+EXdhY4mkyVGvJGPH/dCpkEWx4NCVZc8tJnVpPOOb2SyHpOkaD+T1bYwAAA=',
  },
  'cimahi-trotoar': {
    storagePath: '/examples/cimahi-trotoar.webp',
    thumbPath: '/examples/cimahi-trotoar-thumb.webp',
    blurDataUrl:
      'data:image/webp;base64,UklGRkYAAABXRUJQVlA4IDoAAADQAQCdASoQAAkABIByJZQC7ADhRRO+sAD+qS82Q4iP8GOChYlPNg4wLQpLtsfoprUMdRqj6+2BJ4AA',
  },
} as const;

type ExampleMediaKey = keyof typeof EXAMPLE_MEDIA;

const SEED_VOTER_POOL: readonly string[] = [
  'dummy-warga-1',
  'dummy-warga-2',
  ...Array.from({ length: 40 }, (_, i) => `seed-voter-${i + 1}`),
];

function createSeedPhoto(input: {
  id: string;
  reportId: string;
  mediaKey: ExampleMediaKey;
  kind: PhotoKind;
  uploaderId: string;
  createdAt: string;
}): StoredPhoto {
  const media = EXAMPLE_MEDIA[input.mediaKey];
  return {
    id: input.id,
    reportId: input.reportId,
    storagePath: media.storagePath,
    thumbPath: media.thumbPath,
    blurDataUrl: media.blurDataUrl,
    kind: input.kind,
    uploaderId: input.uploaderId,
    createdAt: input.createdAt,
  };
}

function buildSeedVotesForReports(
  reports: StoredReport[],
  voteCounts: Record<string, number>,
): StoredVote[] {
  const votes: StoredVote[] = [];
  const nowMs = Date.now();

  for (const report of reports) {
    const targetCount = voteCounts[report.id] ?? 1;
    const createdMs = Date.parse(report.createdAt);
    const spanMs = Math.max(3600 * 1000, nowMs - createdMs);

    const chosen: string[] = [report.authorId];
    for (const candidate of SEED_VOTER_POOL) {
      if (chosen.length >= targetCount) break;
      if (!chosen.includes(candidate)) {
        chosen.push(candidate);
      }
    }

    chosen.forEach((userId, index) => {
      const fraction = chosen.length > 1 ? (index / chosen.length) * 0.85 : 0;
      const voteTime = new Date(Math.min(nowMs, createdMs + spanMs * fraction)).toISOString();
      votes.push({
        reportId: report.id,
        userId,
        value: 1,
        createdAt: voteTime,
      });
    });
  }

  return votes;
}

function buildInitialSeedDb(): LocalDbSchema {
  const reports: StoredReport[] = [
    {
      id: 'seed-bandung-jalan-1',
      authorId: 'dummy-warga-1',
      authorUsername: 'raka.bandung',
      authorDisplayName: 'Raka Pratama',
      regionSlug: 'kota-bandung',
      categorySlug: 'jalan-trotoar',
      title: 'Jalan berlubang sedalam ±15 cm di jalur lambat dekat persimpangan Buahbatu',
      body: 'Lubang melebar sejak hujan deras dua minggu terakhir dan sering membuat pengendara motor mengerem mendadak di malam hari karena genangan menutupi tepi lubang.',
      status: 'terverifikasi',
      districtName: 'Buahbatu',
      locationLabel: 'Jalur arteri selatan dekat simpang lampu merah',
      isSeed: true,
      createdAt: daysAgo(3),
      updatedAt: daysAgo(2),
      resolvedAt: null,
    },
    {
      id: 'seed-bekasi-lampu-2',
      authorId: 'dummy-warga-2',
      authorUsername: 'siti.bekasi',
      authorDisplayName: 'Siti Nurhaliza',
      regionSlug: 'kota-bekasi',
      categorySlug: 'lampu-jalan',
      title: 'Enam tiang lampu PJU mati total sepanjang akses menuju terminal Bekasi Timur',
      body: 'Sudah gelap selama lima malam berturut-turut sehingga pejalan kaki dan angkutan umum kesulitan melihat pembatas jalan di tikungan.',
      status: 'ditangani',
      districtName: 'Bekasi Timur',
      locationLabel: 'Akses jalan utama ke arah terminal',
      isSeed: true,
      createdAt: daysAgo(6),
      updatedAt: daysAgo(1),
      resolvedAt: null,
    },
    {
      id: 'seed-kab-bandung-drainase-3',
      authorId: 'dummy-warga-1',
      authorUsername: 'raka.bandung',
      authorDisplayName: 'Raka Pratama',
      regionSlug: 'kab-bandung',
      categorySlug: 'drainase-banjir',
      title: 'Saluran drainase tersumbat endapan lumpur memicu genangan rutin saat hujan',
      body: 'Setiap hujan deras di atas 30 menit, air meluap setinggi mata kaki ke bahu jalan penghubung dan menghambat akses keluar masuk warga.',
      status: 'baru',
      districtName: 'Dayeuhkolot',
      locationLabel: 'Jalan penghubung selatan dekat jembatan kecil',
      isSeed: true,
      createdAt: hoursAgo(14),
      updatedAt: hoursAgo(14),
      resolvedAt: null,
    },
    {
      id: 'seed-bogor-halte-4',
      authorId: 'dummy-warga-2',
      authorUsername: 'siti.bekasi',
      authorDisplayName: 'Siti Nurhaliza',
      regionSlug: 'kab-bogor',
      categorySlug: 'transportasi',
      title: 'Atap halte bus koridor utara bocor dan bangku tunggu patah satu sisi',
      body: 'Penumpang yang menunggu di jam berangkat kerja terpaksa berdiri di tepi jalan saat hujan karena area teduh tidak memadai.',
      status: 'selesai',
      districtName: 'Cibinong',
      locationLabel: 'Halte koridor utama dekat alun-alun',
      isSeed: true,
      createdAt: daysAgo(14),
      updatedAt: daysAgo(2),
      resolvedAt: daysAgo(2),
    },
    {
      id: 'seed-garut-air-5',
      authorId: 'dummy-warga-1',
      authorUsername: 'raka.bandung',
      authorDisplayName: 'Raka Pratama',
      regionSlug: 'kab-garut',
      categorySlug: 'air-bersih',
      title: 'Pipa distribusi air bersih bocor di trotoar dan menggerus permukaan paving',
      body: 'Kebocoran mengalir terus sejak pagi dan tekanan air di beberapa rumah sekitar ikut menurun drastis.',
      status: 'terverifikasi',
      districtName: 'Tarogong Kidul',
      locationLabel: 'Trotoar simpang jalur protokol',
      isSeed: true,
      createdAt: daysAgo(4),
      updatedAt: daysAgo(3),
      resolvedAt: null,
    },
    {
      id: 'seed-depok-sampah-6',
      authorId: 'dummy-warga-2',
      authorUsername: 'siti.bekasi',
      authorDisplayName: 'Siti Nurhaliza',
      regionSlug: 'kota-depok',
      categorySlug: 'sampah',
      title: 'Tumpukan sampah tidak terangkut 4 hari di pinggir jalan lingkungan dekat pasar',
      body: 'Aroma menyengat sudah terasa hingga jalur pejalan kaki dan sebagian plastik terbawa masuk ke saluran air saat hujan.',
      status: 'baru',
      districtName: 'Beji',
      locationLabel: 'Tepi jalan akses pasar lingkungan',
      isSeed: true,
      createdAt: hoursAgo(26),
      updatedAt: hoursAgo(26),
      resolvedAt: null,
    },
    {
      id: 'seed-cimahi-trotoar-7',
      authorId: 'seed-warga-3',
      authorUsername: 'galih.cimahi',
      authorDisplayName: 'Galih Permana',
      regionSlug: 'kota-cimahi',
      categorySlug: 'jalan-trotoar',
      title: 'Paving trotoar amblas dan ubin pemandu tunanetra terputus di koridor Amir Machmud',
      body: 'Beberapa blok beton penutup saluran di bawah trotoar retak dan bergeser sehingga berbahaya bagi pejalan kaki, lansia, dan pengguna kursi roda di jam sibuk.',
      status: 'terverifikasi',
      districtName: 'Cimahi Tengah',
      locationLabel: 'Trotoar sisi utara dekat pertigaan pasar',
      isSeed: true,
      createdAt: daysAgo(2),
      updatedAt: hoursAgo(20),
      resolvedAt: null,
    },
    {
      id: 'seed-karawang-banjir-8',
      authorId: 'seed-warga-4',
      authorUsername: 'dewi.karawang',
      authorDisplayName: 'Dewi Lestari',
      regionSlug: 'kab-karawang',
      categorySlug: 'drainase-banjir',
      title:
        'Genangan air setinggi betis menutup dua lajur akses utama Karawang Barat selepas hujan',
      body: 'Air tidak surut selama lebih dari empat jam karena gorong-gorong di bawah simpang penuh sedimen dan sampah ranting, memicu antrean kendaraan pekerja pabrik.',
      status: 'terverifikasi',
      districtName: 'Telukjambe Timur',
      locationLabel: 'Ruas akses utama dekat bundaran kawasan industri',
      isSeed: true,
      createdAt: hoursAgo(36),
      updatedAt: hoursAgo(16),
      resolvedAt: null,
    },
    {
      id: 'seed-sukabumi-taman-9',
      authorId: 'seed-warga-5',
      authorUsername: 'asep.sukabumi',
      authorDisplayName: 'Asep Kurniawan',
      regionSlug: 'kab-sukabumi',
      categorySlug: 'ruang-publik',
      title:
        'Bangku taman dan pagar area bermain anak di ruang terbuka Palabuhanratu mulai berkarat',
      body: 'Beberapa papan duduk sudah patah dan ujung besi pagar terbuka tanpa penutup sehingga kurang aman bagi anak-anak yang bermain di sore hari.',
      status: 'baru',
      districtName: 'Palabuhanratu',
      locationLabel: 'Area taman terbuka dekat alun-alun pesisir',
      isSeed: true,
      createdAt: daysAgo(5),
      updatedAt: daysAgo(5),
      resolvedAt: null,
    },
    {
      id: 'seed-cianjur-fasilitas-10',
      authorId: 'seed-warga-6',
      authorUsername: 'nisa.cianjur',
      authorDisplayName: 'Nisa Rahmawati',
      regionSlug: 'kab-cianjur',
      categorySlug: 'layanan-publik',
      title: 'Atap selasar tunggu puskesmas bocor dan jalur landai kursi roda licin saat hujan',
      body: 'Pasien lanjut usia yang menunggu antrean pagi kerap terkena tampias air hujan dan permukaan ramp masuk belum memiliki garis antiselip yang memadai.',
      status: 'ditangani',
      districtName: 'Cianjur',
      locationLabel: 'Area selasar depan puskesmas kecamatan',
      isSeed: true,
      createdAt: daysAgo(7),
      updatedAt: daysAgo(1),
      resolvedAt: null,
    },
    {
      id: 'seed-kab-cirebon-rambu-11',
      authorId: 'seed-warga-7',
      authorUsername: 'fajar.cirebon',
      authorDisplayName: 'Fajar Nugroho',
      regionSlug: 'kab-cirebon',
      categorySlug: 'transportasi',
      title:
        'Tiang rambu penunjuk arah dan peringatan tikungan di jalur Sumber miring tertiup angin',
      body: 'Posisi papan rambu miring hampir 40 derajat dan sebagian tertutup dahan pohon sehingga sulit terbaca pengendara dari arah barat pada malam hari.',
      status: 'terverifikasi',
      districtName: 'Sumber',
      locationLabel: 'Simpang jalur utama penghubung Pantura',
      isSeed: true,
      createdAt: daysAgo(4),
      updatedAt: daysAgo(2),
      resolvedAt: null,
    },
    {
      id: 'seed-pangandaran-promenade-12',
      authorId: 'seed-warga-8',
      authorUsername: 'yusuf.pangandaran',
      authorDisplayName: 'Yusuf Mahendra',
      regionSlug: 'kab-pangandaran',
      categorySlug: 'ruang-publik',
      title:
        'Paving jalur pejalan kaki dan pagar pembatas promenade pesisir barat lepas di tiga titik',
      body: 'Erosi ombak pasang pekan lalu membuat beberapa bagian ubin pinggir amblas dan tiang pembatas goyah di koridor yang ramai dilalui warga serta wisatawan.',
      status: 'ditangani',
      districtName: 'Pangandaran',
      locationLabel: 'Koridor pejalan kaki sisi pantai barat',
      isSeed: true,
      createdAt: daysAgo(5),
      updatedAt: hoursAgo(18),
      resolvedAt: null,
    },
    {
      id: 'seed-bandung-saluran-13',
      authorId: 'seed-warga-3',
      authorUsername: 'galih.cimahi',
      authorDisplayName: 'Galih Permana',
      regionSlug: 'kota-bandung',
      categorySlug: 'drainase-banjir',
      title:
        'Tali air di turunan koridor Cicadas tersumbat sedimen sehingga air meluber ke lajur kiri',
      body: 'Setiap hujan sore, arus air membawa kerikil dari saluran yang dangkal ke badan jalan dan menyulitkan pesepeda maupun pemotor yang melintas.',
      status: 'ditangani',
      districtName: 'Cibeunying Kidul',
      locationLabel: 'Jalur protokol dekat pasar tradisional',
      isSeed: true,
      createdAt: daysAgo(5),
      updatedAt: hoursAgo(22),
      resolvedAt: null,
    },
    {
      id: 'seed-kota-bogor-halte-14',
      authorId: 'seed-warga-9',
      authorUsername: 'intan.bogor',
      authorDisplayName: 'Intan Kusuma',
      regionSlug: 'kota-bogor',
      categorySlug: 'transportasi',
      title: 'Kanopi selter angkutan koridor Pajajaran bocor dan lampu penerangan tunggu mati',
      body: 'Penumpang yang menunggu angkutan sore saat hujan deras kerap kebasahan karena sambungan atap seng terbuka dan penerangan di dalam selter padam.',
      status: 'selesai',
      districtName: 'Bogor Tengah',
      locationLabel: 'Selter angkutan umum dekat simpang kebun raya',
      isSeed: true,
      createdAt: daysAgo(18),
      updatedAt: daysAgo(4),
      resolvedAt: daysAgo(4),
    },
    {
      id: 'seed-kota-cirebon-kabel-15',
      authorId: 'seed-warga-7',
      authorUsername: 'fajar.cirebon',
      authorDisplayName: 'Fajar Nugroho',
      regionSlug: 'kota-cirebon',
      categorySlug: 'lainnya',
      title:
        'Ikatan kabel utilitas menjuntai rendah di atas bahu jalan dekat persimpangan Kejaksan',
      body: 'Gulungan kabel melorot hingga sekitar dua setengah meter dari permukaan aspal dan berisiko tersangkut kendaraan boks atau mengancam pejalan kaki.',
      status: 'baru',
      districtName: 'Kejaksan',
      locationLabel: 'Bahu jalan arteri dekat stasiun kota',
      isSeed: true,
      createdAt: hoursAgo(20),
      updatedAt: hoursAgo(20),
      resolvedAt: null,
    },
    {
      id: 'seed-kota-tasik-puskesmas-16',
      authorId: 'seed-warga-10',
      authorUsername: 'hendra.tasik',
      authorDisplayName: 'Hendra Wijaya',
      regionSlug: 'kota-tasikmalaya',
      categorySlug: 'layanan-publik',
      title:
        'Kanopi antrean luar dan papan informasi layanan puskesmas Cihideung pudar serta rusak',
      body: 'Warga yang datang pagi hari kesulitan membaca alur pendaftaran luar ruangan dan area tunggu tambahan tidak lagi terlindungi dari terik maupun hujan.',
      status: 'baru',
      districtName: 'Cihideung',
      locationLabel: 'Halaman depan fasilitas kesehatan kecamatan',
      isSeed: true,
      createdAt: daysAgo(3),
      updatedAt: daysAgo(3),
      resolvedAt: null,
    },
    {
      id: 'seed-subang-lampu-17',
      authorId: 'seed-warga-4',
      authorUsername: 'dewi.karawang',
      authorDisplayName: 'Dewi Lestari',
      regionSlug: 'kab-subang',
      categorySlug: 'lampu-jalan',
      title: 'Delapan titik lampu PJU sepanjang koridor penghubung Pamanukan padam beruntun',
      body: 'Ruas jalan antar-kecamatan menjadi gelap gulita selepas magrib, menyulitkan pengendara melihat penyeberang jalan dan marka bahu jalan.',
      status: 'terverifikasi',
      districtName: 'Pamanukan',
      locationLabel: 'Ruas jalan utama dekat jembatan sungai',
      isSeed: true,
      createdAt: daysAgo(8),
      updatedAt: daysAgo(5),
      resolvedAt: null,
    },
    {
      id: 'seed-sumedang-selter-18',
      authorId: 'seed-warga-10',
      authorUsername: 'hendra.tasik',
      authorDisplayName: 'Hendra Wijaya',
      regionSlug: 'kab-sumedang',
      categorySlug: 'transportasi',
      title: 'Bangku tunggu dan pelindung hujan selter pelajar di koridor Jatinangor rusak berat',
      body: 'Pelajar dan mahasiswa yang menunggu angkutan lintas kota tidak memiliki tempat duduk layak karena rangka besi lepas dan atap bocor di beberapa sisi.',
      status: 'selesai',
      districtName: 'Jatinangor',
      locationLabel: 'Selter angkutan jalur utama kawasan pendidikan',
      isSeed: true,
      createdAt: daysAgo(21),
      updatedAt: daysAgo(6),
      resolvedAt: daysAgo(6),
    },
  ];

  // Honest seed votes (distinct seed voter IDs ranging from 4 up to 34 for natural ranking & urgency contrast)
  const seedVoteCounts: Record<string, number> = {
    'seed-bandung-jalan-1': 34,
    'seed-karawang-banjir-8': 31,
    'seed-bogor-halte-4': 29,
    'seed-depok-sampah-6': 27,
    'seed-bekasi-lampu-2': 24,
    'seed-cianjur-fasilitas-10': 23,
    'seed-cimahi-trotoar-7': 22,
    'seed-kab-bandung-drainase-3': 21,
    'seed-pangandaran-promenade-12': 19,
    'seed-kota-bogor-halte-14': 18,
    'seed-garut-air-5': 17,
    'seed-bandung-saluran-13': 16,
    'seed-kab-cirebon-rambu-11': 15,
    'seed-sukabumi-taman-9': 12,
    'seed-kota-tasik-puskesmas-16': 11,
    'seed-kota-cirebon-kabel-15': 8,
    'seed-subang-lampu-17': 6,
    'seed-sumedang-selter-18': 4,
  };
  const votes: StoredVote[] = buildSeedVotesForReports(reports, seedVoteCounts);

  const comments: ReportCommentItem[] = [
    {
      id: 'seed-comment-1',
      reportId: 'seed-bandung-jalan-1',
      parentId: null,
      authorId: 'dummy-warga-2',
      authorUsername: 'siti.bekasi',
      authorDisplayName: 'Siti Nurhaliza',
      authorRole: 'user',
      body: 'Kemarin malam lewat sini memang masih tergenang dan belum ada rambu peringatan di pinggir lubang.',
      isHidden: false,
      hiddenReason: null,
      hiddenBy: null,
      hiddenAt: null,
      createdAt: daysAgo(2),
    },
    {
      id: 'seed-comment-2',
      reportId: 'seed-bandung-jalan-1',
      parentId: 'seed-comment-1',
      authorId: 'dummy-warga-1',
      authorUsername: 'raka.bandung',
      authorDisplayName: 'Raka Pratama',
      authorRole: 'user',
      body: 'Betul, warga sekitar sempat pasang traffic cone pinjaman supaya pengendara motor tidak terperosok.',
      isHidden: false,
      hiddenReason: null,
      hiddenBy: null,
      hiddenAt: null,
      createdAt: daysAgo(1),
    },
    {
      id: 'seed-comment-2b',
      reportId: 'seed-bandung-jalan-1',
      parentId: 'seed-comment-2',
      authorId: 'seed-warga-3',
      authorUsername: 'galih.cimahi',
      authorDisplayName: 'Galih Permana',
      authorRole: 'user',
      body: 'Pagi ini traffic cone masih berdiri di sisi kiri, tapi tepi aspalnya makin rontok tergilas truk.',
      isHidden: false,
      hiddenReason: null,
      hiddenBy: null,
      hiddenAt: null,
      createdAt: hoursAgo(15),
    },
    {
      id: 'seed-comment-3',
      reportId: 'seed-bekasi-lampu-2',
      parentId: null,
      authorId: 'dummy-mod-1',
      authorUsername: 'mod.jabar',
      authorDisplayName: 'Moderator Jabar',
      authorRole: 'moderator',
      body: 'Terpantau sudah ada petugas pengecekan panel PJU di ujung tikungan pagi tadi. Mohon kabari jika malam ini sudah menyala.',
      isHidden: false,
      hiddenReason: null,
      hiddenBy: null,
      hiddenAt: null,
      createdAt: hoursAgo(10),
    },
    {
      id: 'seed-comment-4',
      reportId: 'seed-bekasi-lampu-2',
      parentId: 'seed-comment-3',
      authorId: 'dummy-warga-2',
      authorUsername: 'siti.bekasi',
      authorDisplayName: 'Siti Nurhaliza',
      authorRole: 'user',
      body: 'Barusan melintas jam 7 malam, dua tiang paling dekat simpang sudah menyala tapi empat tiang sisanya masih padam.',
      isHidden: false,
      hiddenReason: null,
      hiddenBy: null,
      hiddenAt: null,
      createdAt: hoursAgo(5),
    },
    {
      id: 'seed-comment-5',
      reportId: 'seed-karawang-banjir-8',
      parentId: null,
      authorId: 'seed-warga-6',
      authorUsername: 'nisa.cianjur',
      authorDisplayName: 'Nisa Rahmawati',
      authorRole: 'user',
      body: 'Kalau hujan sore lebih dari setengah jam, motor dari arah bundaran hampir selalu mogok di titik ini.',
      isHidden: false,
      hiddenReason: null,
      hiddenBy: null,
      hiddenAt: null,
      createdAt: hoursAgo(24),
    },
    {
      id: 'seed-comment-6',
      reportId: 'seed-karawang-banjir-8',
      parentId: 'seed-comment-5',
      authorId: 'seed-warga-4',
      authorUsername: 'dewi.karawang',
      authorDisplayName: 'Dewi Lestari',
      authorRole: 'user',
      body: 'Iya, mulut gorong-gorong di sisi timur terlihat tertutup lumpur padat. Butuh pengerukan sebelum puncak musim hujan.',
      isHidden: false,
      hiddenReason: null,
      hiddenBy: null,
      hiddenAt: null,
      createdAt: hoursAgo(18),
    },
    {
      id: 'seed-comment-7',
      reportId: 'seed-bogor-halte-4',
      parentId: null,
      authorId: 'seed-warga-9',
      authorUsername: 'intan.bogor',
      authorDisplayName: 'Intan Kusuma',
      authorRole: 'user',
      body: 'Tadi pagi sudah sempat duduk di sini waktu gerimis, atap barunya tidak bocor lagi dan bangku sudah kokoh.',
      isHidden: false,
      hiddenReason: null,
      hiddenBy: null,
      hiddenAt: null,
      createdAt: daysAgo(1),
    },
    {
      id: 'seed-comment-8',
      reportId: 'seed-bogor-halte-4',
      parentId: 'seed-comment-7',
      authorId: 'dummy-mod-1',
      authorUsername: 'mod.jabar',
      authorDisplayName: 'Moderator Jabar',
      authorRole: 'moderator',
      body: 'Terima kasih konfirmasinya! Foto bukti sesudah sudah kami lampirkan sebagai verifikasi komunitas.',
      isHidden: false,
      hiddenReason: null,
      hiddenBy: null,
      hiddenAt: null,
      createdAt: hoursAgo(19),
    },
    {
      id: 'seed-comment-9',
      reportId: 'seed-depok-sampah-6',
      parentId: null,
      authorId: 'seed-warga-9',
      authorUsername: 'intan.bogor',
      authorDisplayName: 'Intan Kusuma',
      authorRole: 'user',
      body: 'Tiap akhir pekan tumpukan memang selalu meluber karena kontainer di dekat pasar kapasitasnya kurang.',
      isHidden: false,
      hiddenReason: null,
      hiddenBy: null,
      hiddenAt: null,
      createdAt: hoursAgo(16),
    },
    {
      id: 'seed-comment-10',
      reportId: 'seed-cimahi-trotoar-7',
      parentId: null,
      authorId: 'dummy-warga-1',
      authorUsername: 'raka.bandung',
      authorDisplayName: 'Raka Pratama',
      authorRole: 'user',
      body: 'Ubin pemandu kuning di dekat pertigaan ini memang sempat terangkat akar pohon dan makin miring minggu ini.',
      isHidden: false,
      hiddenReason: null,
      hiddenBy: null,
      hiddenAt: null,
      createdAt: hoursAgo(30),
    },
    {
      id: 'seed-comment-11',
      reportId: 'seed-cimahi-trotoar-7',
      parentId: 'seed-comment-10',
      authorId: 'seed-warga-3',
      authorUsername: 'galih.cimahi',
      authorDisplayName: 'Galih Permana',
      authorRole: 'user',
      body: 'Betul, kemarin ada pejalan kaki yang hampir tersandung karena celah blok betonnya cukup dalam.',
      isHidden: false,
      hiddenReason: null,
      hiddenBy: null,
      hiddenAt: null,
      createdAt: hoursAgo(22),
    },
    {
      id: 'seed-comment-12',
      reportId: 'seed-cianjur-fasilitas-10',
      parentId: null,
      authorId: 'dummy-mod-1',
      authorUsername: 'mod.jabar',
      authorDisplayName: 'Moderator Jabar',
      authorRole: 'moderator',
      body: 'Info dari warga setempat, tukang sudah mulai mengukur rangka talang air di selasar depan. Kami pantau sampai selesai.',
      isHidden: false,
      hiddenReason: null,
      hiddenBy: null,
      hiddenAt: null,
      createdAt: daysAgo(1),
    },
    {
      id: 'seed-comment-13',
      reportId: 'seed-pangandaran-promenade-12',
      parentId: null,
      authorId: 'seed-warga-5',
      authorUsername: 'asep.sukabumi',
      authorDisplayName: 'Asep Kurniawan',
      authorRole: 'user',
      body: 'Sudah dipasangi garis pembatas sementara di dua titik yang paling amblas, semoga perbaikan permanen segera rampung.',
      isHidden: false,
      hiddenReason: null,
      hiddenBy: null,
      hiddenAt: null,
      createdAt: hoursAgo(14),
    },
  ];

  const statusHistory: StatusHistoryItem[] = [
    {
      id: 'seed-hist-1',
      reportId: 'seed-bandung-jalan-1',
      fromStatus: null,
      toStatus: 'baru',
      actorId: 'dummy-warga-1',
      actorName: 'Raka Pratama',
      note: 'Laporan contoh dibuat',
      createdAt: daysAgo(3),
    },
    {
      id: 'seed-hist-2',
      reportId: 'seed-bandung-jalan-1',
      fromStatus: 'baru',
      toStatus: 'terverifikasi',
      actorId: 'dummy-mod-1',
      actorName: 'Moderator Jabar',
      note: 'Dikonfirmasi warga sekitar dengan detail lokasi jelas.',
      createdAt: daysAgo(2),
    },
    {
      id: 'seed-hist-3',
      reportId: 'seed-bekasi-lampu-2',
      fromStatus: null,
      toStatus: 'baru',
      actorId: 'dummy-warga-2',
      actorName: 'Siti Nurhaliza',
      note: 'Laporan contoh dibuat',
      createdAt: daysAgo(6),
    },
    {
      id: 'seed-hist-4',
      reportId: 'seed-bekasi-lampu-2',
      fromStatus: 'baru',
      toStatus: 'ditangani',
      actorId: 'dummy-mod-1',
      actorName: 'Moderator Jabar',
      note: 'Terlihat pengecekan lapangan pada panel PJU.',
      createdAt: daysAgo(1),
    },
    {
      id: 'seed-hist-4a',
      reportId: 'seed-kab-bandung-drainase-3',
      fromStatus: null,
      toStatus: 'baru',
      actorId: 'dummy-warga-1',
      actorName: 'Raka Pratama',
      note: 'Laporan contoh dibuat',
      createdAt: hoursAgo(14),
    },
    {
      id: 'seed-hist-4b',
      reportId: 'seed-bogor-halte-4',
      fromStatus: null,
      toStatus: 'baru',
      actorId: 'dummy-warga-2',
      actorName: 'Siti Nurhaliza',
      note: 'Laporan contoh dibuat',
      createdAt: daysAgo(14),
    },
    {
      id: 'seed-hist-4c',
      reportId: 'seed-bogor-halte-4',
      fromStatus: 'baru',
      toStatus: 'ditangani',
      actorId: 'dummy-mod-1',
      actorName: 'Moderator Jabar',
      note: 'Perbaikan rangka atap dan bangku mulai dilakukan di lokasi.',
      createdAt: daysAgo(6),
    },
    {
      id: 'seed-hist-5',
      reportId: 'seed-bogor-halte-4',
      fromStatus: 'ditangani',
      toStatus: 'selesai',
      actorId: 'dummy-mod-1',
      actorName: 'Moderator Jabar',
      note: 'Atap halte sudah ditambal dan bangku diganti (klaim komunitas contoh).',
      createdAt: daysAgo(2),
    },
    {
      id: 'seed-hist-6',
      reportId: 'seed-garut-air-5',
      fromStatus: null,
      toStatus: 'baru',
      actorId: 'dummy-warga-1',
      actorName: 'Raka Pratama',
      note: 'Laporan contoh dibuat',
      createdAt: daysAgo(4),
    },
    {
      id: 'seed-hist-7',
      reportId: 'seed-garut-air-5',
      fromStatus: 'baru',
      toStatus: 'terverifikasi',
      actorId: 'dummy-mod-1',
      actorName: 'Moderator Jabar',
      note: 'Foto kebocoran jelas dan lokasi mudah ditemukan petugas.',
      createdAt: daysAgo(3),
    },
    {
      id: 'seed-hist-8',
      reportId: 'seed-depok-sampah-6',
      fromStatus: null,
      toStatus: 'baru',
      actorId: 'dummy-warga-2',
      actorName: 'Siti Nurhaliza',
      note: 'Laporan contoh dibuat',
      createdAt: hoursAgo(26),
    },
    {
      id: 'seed-hist-9',
      reportId: 'seed-cimahi-trotoar-7',
      fromStatus: null,
      toStatus: 'baru',
      actorId: 'seed-warga-3',
      actorName: 'Galih Permana',
      note: 'Laporan contoh dibuat',
      createdAt: daysAgo(2),
    },
    {
      id: 'seed-hist-10',
      reportId: 'seed-cimahi-trotoar-7',
      fromStatus: 'baru',
      toStatus: 'terverifikasi',
      actorId: 'dummy-mod-1',
      actorName: 'Moderator Jabar',
      note: 'Kerusakan trotoar dan guiding block terkonfirmasi warga sekitar.',
      createdAt: hoursAgo(20),
    },
    {
      id: 'seed-hist-11',
      reportId: 'seed-karawang-banjir-8',
      fromStatus: null,
      toStatus: 'baru',
      actorId: 'seed-warga-4',
      actorName: 'Dewi Lestari',
      note: 'Laporan contoh dibuat',
      createdAt: hoursAgo(36),
    },
    {
      id: 'seed-hist-12',
      reportId: 'seed-karawang-banjir-8',
      fromStatus: 'baru',
      toStatus: 'terverifikasi',
      actorId: 'dummy-mod-1',
      actorName: 'Moderator Jabar',
      note: 'Genangan berulang dikonfirmasi beberapa pelintas kawasan industri.',
      createdAt: hoursAgo(16),
    },
    {
      id: 'seed-hist-13',
      reportId: 'seed-sukabumi-taman-9',
      fromStatus: null,
      toStatus: 'baru',
      actorId: 'seed-warga-5',
      actorName: 'Asep Kurniawan',
      note: 'Laporan contoh dibuat',
      createdAt: daysAgo(5),
    },
    {
      id: 'seed-hist-14',
      reportId: 'seed-cianjur-fasilitas-10',
      fromStatus: null,
      toStatus: 'baru',
      actorId: 'seed-warga-6',
      actorName: 'Nisa Rahmawati',
      note: 'Laporan contoh dibuat',
      createdAt: daysAgo(7),
    },
    {
      id: 'seed-hist-15',
      reportId: 'seed-cianjur-fasilitas-10',
      fromStatus: 'baru',
      toStatus: 'ditangani',
      actorId: 'dummy-mod-1',
      actorName: 'Moderator Jabar',
      note: 'Perbaikan talang dan permukaan jalur landai terpantau sedang dikerjakan.',
      createdAt: daysAgo(1),
    },
    {
      id: 'seed-hist-16',
      reportId: 'seed-kab-cirebon-rambu-11',
      fromStatus: null,
      toStatus: 'baru',
      actorId: 'seed-warga-7',
      actorName: 'Fajar Nugroho',
      note: 'Laporan contoh dibuat',
      createdAt: daysAgo(4),
    },
    {
      id: 'seed-hist-17',
      reportId: 'seed-kab-cirebon-rambu-11',
      fromStatus: 'baru',
      toStatus: 'terverifikasi',
      actorId: 'dummy-mod-1',
      actorName: 'Moderator Jabar',
      note: 'Posisi rambu miring di simpang Pantura terverifikasi melalui foto lapangan.',
      createdAt: daysAgo(2),
    },
    {
      id: 'seed-hist-18',
      reportId: 'seed-pangandaran-promenade-12',
      fromStatus: null,
      toStatus: 'baru',
      actorId: 'seed-warga-8',
      actorName: 'Yusuf Mahendra',
      note: 'Laporan contoh dibuat',
      createdAt: daysAgo(5),
    },
    {
      id: 'seed-hist-19',
      reportId: 'seed-pangandaran-promenade-12',
      fromStatus: 'baru',
      toStatus: 'ditangani',
      actorId: 'dummy-mod-1',
      actorName: 'Moderator Jabar',
      note: 'Garis pengaman sementara sudah dipasang dan material paving mulai dikirim.',
      createdAt: hoursAgo(18),
    },
    {
      id: 'seed-hist-20',
      reportId: 'seed-bandung-saluran-13',
      fromStatus: null,
      toStatus: 'baru',
      actorId: 'seed-warga-3',
      actorName: 'Galih Permana',
      note: 'Laporan contoh dibuat',
      createdAt: daysAgo(5),
    },
    {
      id: 'seed-hist-21',
      reportId: 'seed-bandung-saluran-13',
      fromStatus: 'baru',
      toStatus: 'ditangani',
      actorId: 'dummy-mod-1',
      actorName: 'Moderator Jabar',
      note: 'Pengerukan sedimen tali air terlihat mulai dilakukan di sisi barat.',
      createdAt: hoursAgo(22),
    },
    {
      id: 'seed-hist-22',
      reportId: 'seed-kota-bogor-halte-14',
      fromStatus: null,
      toStatus: 'baru',
      actorId: 'seed-warga-9',
      actorName: 'Intan Kusuma',
      note: 'Laporan contoh dibuat',
      createdAt: daysAgo(18),
    },
    {
      id: 'seed-hist-23',
      reportId: 'seed-kota-bogor-halte-14',
      fromStatus: 'baru',
      toStatus: 'selesai',
      actorId: 'dummy-mod-1',
      actorName: 'Moderator Jabar',
      note: 'Atap dan lampu selter sudah diperbaiki sesuai foto bukti lapangan (klaim komunitas contoh).',
      createdAt: daysAgo(4),
    },
    {
      id: 'seed-hist-24',
      reportId: 'seed-kota-cirebon-kabel-15',
      fromStatus: null,
      toStatus: 'baru',
      actorId: 'seed-warga-7',
      actorName: 'Fajar Nugroho',
      note: 'Laporan contoh dibuat',
      createdAt: hoursAgo(20),
    },
    {
      id: 'seed-hist-25',
      reportId: 'seed-kota-tasik-puskesmas-16',
      fromStatus: null,
      toStatus: 'baru',
      actorId: 'seed-warga-10',
      actorName: 'Hendra Wijaya',
      note: 'Laporan contoh dibuat',
      createdAt: daysAgo(3),
    },
    {
      id: 'seed-hist-26',
      reportId: 'seed-subang-lampu-17',
      fromStatus: null,
      toStatus: 'baru',
      actorId: 'seed-warga-4',
      actorName: 'Dewi Lestari',
      note: 'Laporan contoh dibuat',
      createdAt: daysAgo(8),
    },
    {
      id: 'seed-hist-27',
      reportId: 'seed-subang-lampu-17',
      fromStatus: 'baru',
      toStatus: 'terverifikasi',
      actorId: 'dummy-mod-1',
      actorName: 'Moderator Jabar',
      note: 'Kondisi padamnya PJU dikonfirmasi pelintas jalur Pantura.',
      createdAt: daysAgo(5),
    },
    {
      id: 'seed-hist-28',
      reportId: 'seed-sumedang-selter-18',
      fromStatus: null,
      toStatus: 'baru',
      actorId: 'seed-warga-10',
      actorName: 'Hendra Wijaya',
      note: 'Laporan contoh dibuat',
      createdAt: daysAgo(21),
    },
    {
      id: 'seed-hist-29',
      reportId: 'seed-sumedang-selter-18',
      fromStatus: 'baru',
      toStatus: 'selesai',
      actorId: 'dummy-mod-1',
      actorName: 'Moderator Jabar',
      note: 'Selter koridor pendidikan telah diperbaiki dengan bukti foto sesudah (klaim komunitas contoh).',
      createdAt: daysAgo(6),
    },
  ];

  const photos: StoredPhoto[] = [
    createSeedPhoto({
      id: 'seed-photo-1',
      reportId: 'seed-bandung-jalan-1',
      mediaKey: 'bandung-pothole',
      kind: 'awal',
      uploaderId: 'dummy-warga-1',
      createdAt: daysAgo(3),
    }),
    createSeedPhoto({
      id: 'seed-photo-2',
      reportId: 'seed-bekasi-lampu-2',
      mediaKey: 'bekasi-pju',
      kind: 'awal',
      uploaderId: 'dummy-warga-2',
      createdAt: daysAgo(6),
    }),
    createSeedPhoto({
      id: 'seed-photo-3',
      reportId: 'seed-kab-bandung-drainase-3',
      mediaKey: 'kab-bandung-drain',
      kind: 'awal',
      uploaderId: 'dummy-warga-1',
      createdAt: hoursAgo(14),
    }),
    createSeedPhoto({
      id: 'seed-photo-4a',
      reportId: 'seed-bogor-halte-4',
      mediaKey: 'bogor-halte-before',
      kind: 'awal',
      uploaderId: 'dummy-warga-2',
      createdAt: daysAgo(14),
    }),
    createSeedPhoto({
      id: 'seed-photo-4b',
      reportId: 'seed-bogor-halte-4',
      mediaKey: 'bogor-halte-after',
      kind: 'bukti_selesai',
      uploaderId: 'dummy-mod-1',
      createdAt: daysAgo(2),
    }),
    createSeedPhoto({
      id: 'seed-photo-5',
      reportId: 'seed-garut-air-5',
      mediaKey: 'garut-water-pipe',
      kind: 'awal',
      uploaderId: 'dummy-warga-1',
      createdAt: daysAgo(4),
    }),
    createSeedPhoto({
      id: 'seed-photo-6',
      reportId: 'seed-depok-sampah-6',
      mediaKey: 'depok-trash',
      kind: 'awal',
      uploaderId: 'dummy-warga-2',
      createdAt: hoursAgo(26),
    }),
    createSeedPhoto({
      id: 'seed-photo-7',
      reportId: 'seed-cimahi-trotoar-7',
      mediaKey: 'cimahi-trotoar',
      kind: 'awal',
      uploaderId: 'seed-warga-3',
      createdAt: daysAgo(2),
    }),
    createSeedPhoto({
      id: 'seed-photo-8',
      reportId: 'seed-karawang-banjir-8',
      mediaKey: 'karawang-banjir',
      kind: 'awal',
      uploaderId: 'seed-warga-4',
      createdAt: hoursAgo(36),
    }),
    createSeedPhoto({
      id: 'seed-photo-9',
      reportId: 'seed-sukabumi-taman-9',
      mediaKey: 'sukabumi-taman',
      kind: 'awal',
      uploaderId: 'seed-warga-5',
      createdAt: daysAgo(5),
    }),
    createSeedPhoto({
      id: 'seed-photo-10',
      reportId: 'seed-cianjur-fasilitas-10',
      mediaKey: 'cianjur-fasilitas',
      kind: 'awal',
      uploaderId: 'seed-warga-6',
      createdAt: daysAgo(7),
    }),
    createSeedPhoto({
      id: 'seed-photo-11',
      reportId: 'seed-kab-cirebon-rambu-11',
      mediaKey: 'cirebon-rambu',
      kind: 'awal',
      uploaderId: 'seed-warga-7',
      createdAt: daysAgo(4),
    }),
    createSeedPhoto({
      id: 'seed-photo-12',
      reportId: 'seed-pangandaran-promenade-12',
      mediaKey: 'pangandaran-promenade',
      kind: 'awal',
      uploaderId: 'seed-warga-8',
      createdAt: daysAgo(5),
    }),
    createSeedPhoto({
      id: 'seed-photo-13',
      reportId: 'seed-bandung-saluran-13',
      mediaKey: 'kab-bandung-drain',
      kind: 'awal',
      uploaderId: 'seed-warga-3',
      createdAt: daysAgo(5),
    }),
    createSeedPhoto({
      id: 'seed-photo-14',
      reportId: 'seed-kota-bogor-halte-14',
      mediaKey: 'bogor-halte-after',
      kind: 'bukti_selesai',
      uploaderId: 'dummy-mod-1',
      createdAt: daysAgo(4),
    }),
    createSeedPhoto({
      id: 'seed-photo-18',
      reportId: 'seed-sumedang-selter-18',
      mediaKey: 'bogor-halte-after',
      kind: 'bukti_selesai',
      uploaderId: 'dummy-mod-1',
      createdAt: daysAgo(6),
    }),
  ];

  return {
    version: STORE_VERSION,
    reports,
    photos,
    votes,
    comments,
    statusHistory,
    flags: [],
    regionRatings: buildSeedRegionRatings(),
    notifications: [],
    regionFollows: [],
  };
}

function buildSeedRegionRatings(): RegionRatingRecord[] {
  // Realistic seed ratings for the 17 regions with seed reports.
  // The remaining 10 regions stay empty (0 ratings) so they honestly show "Belum ada data".
  const seedScoreMap: Record<string, readonly (1 | 2 | 3 | 4 | 5)[]> = {
    'kota-bandung': [4, 4, 3, 4, 3, 4, 3, 5, 3, 3],
    'kota-bogor': [5, 4, 4, 4, 5, 3, 4, 4, 4],
    'kota-depok': [3, 3, 4, 2, 3, 4, 3, 4, 3],
    'kota-bekasi': [3, 2, 4, 3, 3, 4, 3, 3, 3],
    'kab-pangandaran': [5, 4, 5, 4, 4, 4, 4],
    'kab-bandung': [3, 4, 3, 3, 4, 3, 3, 4, 3],
    'kab-bogor': [3, 4, 3, 3, 4, 2, 4, 3],
    'kab-garut': [4, 3, 4, 4, 3, 3, 4],
    'kota-cimahi': [4, 4, 3, 4, 4, 5, 3, 4],
    'kab-karawang': [3, 2, 3, 4, 3, 2, 3, 4],
    'kab-sukabumi': [4, 3, 3, 4, 4, 3],
    'kab-cianjur': [3, 4, 3, 3, 4, 4, 3],
    'kab-cirebon': [3, 4, 3, 3, 4, 3, 3],
    'kota-cirebon': [4, 4, 3, 4, 4, 3, 4],
    'kota-tasikmalaya': [4, 4, 4, 3, 4, 4, 3],
    'kab-subang': [3, 3, 4, 3, 3, 4],
    'kab-sumedang': [4, 4, 3, 4, 5, 4, 4],
  };

  const ratings: RegionRatingRecord[] = [];
  for (const [regionSlug, scores] of Object.entries(seedScoreMap)) {
    scores.forEach((score, idx) => {
      const ts = daysAgo(20 - (idx % 14));
      ratings.push({
        id: `seed-rating-${regionSlug}-${idx + 1}`,
        regionSlug,
        userId: `seed-rater-${idx + 1}`,
        score,
        note: null,
        isSeed: true,
        createdAt: ts,
        updatedAt: ts,
      });
    });
  }
  return ratings;
}

function getVoteValue(vote: StoredVote): 1 | -1 {
  return vote.value === -1 ? -1 : 1;
}

function computeNetVoteScore(votes: StoredVote[]): number {
  return votes.reduce((sum, v) => sum + getVoteValue(v), 0);
}

/** Public vote score never goes below zero. */
function publicVoteScore(votes: StoredVote[]): number {
  return Math.max(0, computeNetVoteScore(votes));
}

/**
 * Local JSON store concurrency model: mutations are serialized per store
 * path inside this process (promise queue) AND across processes on the same
 * host via an O_EXCL lockfile with stale-lock stealing. It is still a
 * single-host dev/demo store: no cross-host locking, whole-file rewrites,
 * so production must use Supabase. Reads are lock-free snapshots; a torn
 * read is impossible because writes are atomic renames.
 */
const writeQueues = new Map<string, Promise<unknown>>();

function normalizeDbShape(parsed: LocalDbSchema): LocalDbSchema {
  parsed.photos = Array.isArray(parsed.photos) ? parsed.photos : [];
  parsed.votes = Array.isArray(parsed.votes) ? parsed.votes : [];
  parsed.comments = Array.isArray(parsed.comments) ? parsed.comments : [];
  parsed.statusHistory = Array.isArray(parsed.statusHistory) ? parsed.statusHistory : [];
  parsed.flags = Array.isArray(parsed.flags) ? parsed.flags : [];
  parsed.regionRatings = Array.isArray(parsed.regionRatings) ? parsed.regionRatings : [];
  parsed.notifications = Array.isArray(parsed.notifications) ? parsed.notifications : [];
  parsed.regionFollows = Array.isArray(parsed.regionFollows) ? parsed.regionFollows : [];
  parsed.editHistory = Array.isArray(parsed.editHistory) ? parsed.editHistory : [];
  parsed.uploads = Array.isArray(parsed.uploads) ? parsed.uploads : [];
  parsed.auditLog = Array.isArray(parsed.auditLog) ? parsed.auditLog : [];
  parsed.votes = parsed.votes.map((v) => ({ ...v, value: v.value === -1 ? -1 : 1 }));
  return parsed;
}

function isValidDbShape(value: unknown): value is LocalDbSchema {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const db = value as Record<string, unknown>;
  if (!Array.isArray(db.reports)) return false;
  return db.reports.every(
    (r) =>
      r !== null &&
      typeof r === 'object' &&
      typeof (r as Record<string, unknown>).id === 'string' &&
      typeof (r as Record<string, unknown>).title === 'string' &&
      typeof (r as Record<string, unknown>).status === 'string',
  );
}

async function quarantineCorruptStore(filePath: string): Promise<string> {
  const quarantinePath = `${filePath}.corrupt-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  try {
    await fs.rename(/*turbopackIgnore: true*/ filePath, quarantinePath);
  } catch {
    // Another process may have quarantined it first; still surface the error.
  }
  console.error(JSON.stringify({ event: 'local_store_corrupt_quarantined', quarantinePath }));
  return quarantinePath;
}

async function readDb(): Promise<LocalDbSchema> {
  const filePath = getStorePath();
  let raw: string;
  try {
    raw = await fs.readFile(/*turbopackIgnore: true*/ filePath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      const initial = buildInitialSeedDb();
      await writeFileAtomically(filePath, JSON.stringify(initial, null, 2));
      return initial;
    }
    throw new RepositoryError('Penyimpanan lokal tidak dapat dibaca.', 503);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    await quarantineCorruptStore(filePath);
    throw new RepositoryError(
      'Penyimpanan lokal rusak dan telah dikarantina. Hubungi pengelola untuk pemulihan.',
      503,
    );
  }
  if (!isValidDbShape(parsed)) {
    await quarantineCorruptStore(filePath);
    throw new RepositoryError(
      'Penyimpanan lokal rusak dan telah dikarantina. Hubungi pengelola untuk pemulihan.',
      503,
    );
  }

  const db = normalizeDbShape(parsed);
  const currentVersion = db.version ?? 1;
  if (currentVersion < STORE_VERSION) {
    if (currentVersion < 3) {
      const seedTemplate = buildInitialSeedDb();
      const mergeBy = <T>(existing: T[], seed: T[], key: (item: T) => string): T[] => {
        const seen = new Set(existing.map(key));
        return [...existing, ...seed.filter((item) => !seen.has(key(item)))];
      };
      db.reports = mergeBy(db.reports, seedTemplate.reports, (r) => r.id);
      db.photos = mergeBy(db.photos, seedTemplate.photos, (ph) => ph.id);
      db.votes = mergeBy(db.votes, seedTemplate.votes, (v) => `${v.reportId}::${v.userId}`);
      db.comments = mergeBy(db.comments, seedTemplate.comments, (c) => c.id);
      db.statusHistory = mergeBy(db.statusHistory, seedTemplate.statusHistory, (h) => h.id);
    }
    if (currentVersion < 4) {
      const seedTemplate = buildInitialSeedDb();
      const seen = new Set(db.regionRatings.map((r) => `${r.regionSlug}::${r.userId}`));
      for (const sr of seedTemplate.regionRatings) {
        if (!seen.has(`${sr.regionSlug}::${sr.userId}`)) db.regionRatings.push(sr);
      }
    }
    db.version = STORE_VERSION;
    await writeFileAtomically(filePath, JSON.stringify(db, null, 2));
  }
  return db;
}

async function writeFileAtomically(filePath: string, payload: string): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(/*turbopackIgnore: true*/ dir, { recursive: true });
  const tempPath = `${filePath}.${randomUUID()}.tmp`;
  const handle = await fs.open(/*turbopackIgnore: true*/ tempPath, 'w');
  try {
    await handle.writeFile(payload, 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
  await fs.rename(/*turbopackIgnore: true*/ tempPath, filePath);
  // Best-effort directory fsync so the rename itself is durable.
  try {
    const dirHandle = await fs.open(/*turbopackIgnore: true*/ dir, 'r');
    try {
      await dirHandle.sync();
    } finally {
      await dirHandle.close();
    }
  } catch {
    // Some platforms/filesystems do not support directory fsync.
  }
}

async function acquireFileLock(filePath: string): Promise<() => Promise<void>> {
  const lockPath = `${filePath}.lock`;
  const deadline = Date.now() + 10_000;
  for (;;) {
    try {
      const handle = await fs.open(/*turbopackIgnore: true*/ lockPath, 'wx');
      await handle.writeFile(String(process.pid), 'utf8');
      await handle.close();
      return async () => {
        await fs.unlink(/*turbopackIgnore: true*/ lockPath).catch(() => undefined);
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      // Steal locks abandoned by a crashed process (>15s old).
      try {
        const stat = await fs.stat(/*turbopackIgnore: true*/ lockPath);
        if (Date.now() - stat.mtimeMs > 15_000) {
          await fs.unlink(/*turbopackIgnore: true*/ lockPath).catch(() => undefined);
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() > deadline) {
        throw new RepositoryError('Penyimpanan lokal sedang sibuk. Coba lagi sebentar lagi.', 503);
      }
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
  }
}

async function mutateDb<T>(mutator: (db: LocalDbSchema) => T | Promise<T>): Promise<T> {
  const filePath = getStorePath();
  const previous = writeQueues.get(filePath) ?? Promise.resolve();
  const run = previous.then(async () => {
    await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(filePath), { recursive: true });
    const release = await acquireFileLock(filePath);
    try {
      const db = await readDb();
      const result = await mutator(db);
      await writeFileAtomically(filePath, JSON.stringify(db, null, 2));
      return result;
    } finally {
      await release();
    }
  });
  writeQueues.set(
    filePath,
    run.catch(() => undefined),
  );
  return run;
}

/** Append-only moderation audit (local mirror of moderation_audit table). */
function appendAudit(db: LocalDbSchema, entry: Omit<StoredAudit, 'id' | 'createdAt'>): void {
  db.auditLog = Array.isArray(db.auditLog) ? db.auditLog : [];
  db.auditLog.push({ ...entry, id: randomUUID(), createdAt: new Date().toISOString() });
}

/**
 * Removes expired, unused uploads from the registry; returns their paths.
 * Avatar/banner orphans expire too, but only when includeProfileMedia is
 * set by cleanupExpiredUploads after legacy referenced media is claimed;
 * incidental GC on other paths never deletes profile media blindly.
 */
function gcExpiredUploads(
  db: LocalDbSchema,
  now = Date.now(),
  includeProfileMedia = false,
): StoredUpload[] {
  db.uploads = Array.isArray(db.uploads) ? db.uploads : [];
  const expired = db.uploads.filter(
    (u) =>
      !u.usedAt &&
      (includeProfileMedia || (u.purpose !== 'avatar' && u.purpose !== 'banner')) &&
      Date.parse(u.expiresAt) <= now,
  );
  if (expired.length > 0) {
    const expiredPaths = new Set(expired.map((u) => u.storagePath));
    db.uploads = db.uploads.filter((u) => !expiredPaths.has(u.storagePath));
  }
  return expired;
}

async function deleteUploadFiles(uploads: StoredUpload[]): Promise<void> {
  const uploadsRoot = path.join(getLocalDataDir(), 'uploads');
  for (const upload of uploads) {
    for (const candidate of [upload.storagePath, upload.thumbPath]) {
      const match =
        /^\/api\/media\/([a-zA-Z0-9_-]{1,64})\/([a-zA-Z0-9-]{3,64}(?:_thumb)?\.webp)$/.exec(
          candidate,
        );
      if (!match) continue;
      const resolved = path.resolve(uploadsRoot, match[1] as string, match[2] as string);
      if (resolved.startsWith(uploadsRoot + path.sep)) {
        await fs.unlink(/*turbopackIgnore: true*/ resolved).catch(() => undefined);
      }
    }
  }
}

export async function registerUpload(input: {
  ownerId: string;
  storagePath: string;
  thumbPath: string;
  purpose: string;
}): Promise<StoredUpload> {
  return mutateDb(async (db) => {
    const expired = gcExpiredUploads(db);
    if (expired.length > 0) await deleteUploadFiles(expired);
    db.uploads = (db.uploads ?? []).filter((u) => u.storagePath !== input.storagePath);
    const now = Date.now();
    const record: StoredUpload = {
      storagePath: input.storagePath,
      thumbPath: input.thumbPath,
      ownerId: input.ownerId,
      purpose: input.purpose,
      usedAt: null,
      usedByReportId: null,
      expiresAt: new Date(now + UPLOAD_TTL_MS).toISOString(),
      createdAt: new Date(now).toISOString(),
    };
    db.uploads.push(record);
    return record;
  });
}

export async function cleanupExpiredUploads(): Promise<number> {
  // Legacy safety: avatar/banner saved before registry claiming existed is
  // still referenced by its owner's account. Claim those (owner must match)
  // before expiring true orphans, so GC never deletes a live profile image.
  const referenced = await listWebsiteUserProfileMedia().catch(() => []);
  return mutateDb(async (db) => {
    const nowIso = new Date().toISOString();
    for (const upload of db.uploads ?? []) {
      if (upload.usedAt) continue;
      if (upload.purpose !== 'avatar' && upload.purpose !== 'banner') continue;
      const owner = referenced.find(
        (entry) =>
          entry.userId === upload.ownerId ||
          toSupabaseUserUuid(entry.userId) === upload.ownerId ||
          entry.userId === toSupabaseUserUuid(upload.ownerId),
      );
      if (!owner) continue;
      const referencedUrl = upload.purpose === 'avatar' ? owner.avatarUrl : owner.bannerUrl;
      if (referencedUrl === upload.storagePath || referencedUrl === upload.thumbPath) {
        upload.usedAt = nowIso;
      }
    }
    const expired = gcExpiredUploads(db, Date.now(), true);
    if (expired.length > 0) await deleteUploadFiles(expired);
    return expired.length;
  });
}

/**
 * Normalizes a profile media value to its registry path. Returns null for
 * values that need no claim (banner presets, shipped examples).
 */
function profileMediaRegistryPath(mediaUrl: string): string | null {
  const value = mediaUrl.trim();
  if (value.startsWith('preset:') || value.startsWith('/examples/')) return null;
  if (value.startsWith('/api/media/')) return value;
  const supabaseMatch =
    /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/report-photos\/(.+\.webp)$/i.exec(
      value,
    );
  if (supabaseMatch) return `/api/media/${supabaseMatch[1]}`;
  return value;
}

/**
 * Claims a registered avatar/banner upload for its owner's profile.
 * The URL may be the storage or thumb path (the avatar UI saves the
 * thumb). Other people's, unknown, expired-unused, or wrong-purpose
 * uploads are rejected; re-claiming your own already-claimed image is
 * idempotent so re-saving a profile never breaks.
 */
export async function claimProfileUpload(
  ownerId: string,
  mediaUrl: string,
  purpose: 'avatar' | 'banner',
): Promise<{ claimed: boolean }> {
  const registryPath = profileMediaRegistryPath(mediaUrl);
  if (registryPath === null) return { claimed: false };
  return mutateDb((db) => {
    gcExpiredUploads(db);
    const record = (db.uploads ?? []).find(
      (u) => u.storagePath === registryPath || u.thumbPath === registryPath,
    );
    const ownerMatches =
      record !== undefined &&
      (record.ownerId === ownerId ||
        toSupabaseUserUuid(record.ownerId) === ownerId ||
        record.ownerId === toSupabaseUserUuid(ownerId));
    if (
      !record ||
      !ownerMatches ||
      record.purpose !== purpose ||
      (!record.usedAt && Date.parse(record.expiresAt) <= Date.now())
    ) {
      throw new RepositoryError(
        purpose === 'avatar'
          ? 'Foto profil harus berasal dari unggahan akun Anda sendiri yang belum kedaluwarsa.'
          : 'Banner profil harus berasal dari unggahan akun Anda sendiri yang belum kedaluwarsa.',
        400,
      );
    }
    if (!record.usedAt) {
      record.usedAt = new Date().toISOString();
    }
    return { claimed: true };
  });
}

/**
 * Claims registry uploads for a report/proof: every photo must be an
 * unexpired, unused upload owned by the actor with the expected purpose.
 * Ghost URLs and other people's uploads are rejected.
 */
function claimUploads(
  db: LocalDbSchema,
  actorId: string,
  photos: Array<{ storagePath: string; thumbPath: string }>,
  purpose: string,
  reportId: string,
): void {
  gcExpiredUploads(db);
  const uploads = db.uploads ?? [];
  for (const photo of photos) {
    const record = uploads.find((u) => u.storagePath === photo.storagePath);
    if (
      !record ||
      record.thumbPath !== photo.thumbPath ||
      record.ownerId !== actorId ||
      record.purpose !== purpose ||
      record.usedAt !== null
    ) {
      throw new RepositoryError(
        'Foto harus berasal dari unggahan akun Anda sendiri yang belum dipakai.',
        400,
      );
    }
  }
  const nowIso = new Date().toISOString();
  for (const photo of photos) {
    const record = uploads.find((u) => u.storagePath === photo.storagePath) as StoredUpload;
    record.usedAt = nowIso;
    record.usedByReportId = reportId;
  }
}

export type MediaVisibility =
  { allowed: true; isSeed: boolean; isPublic: boolean } | { allowed: false };

/** Decides whether a media path may be served to this viewer. */
export async function getMediaVisibility(
  mediaPath: string,
  viewer: { userId: string; isModerator: boolean } | null,
): Promise<MediaVisibility> {
  const db = await readDb();
  const photo = db.photos.find((p) => p.storagePath === mediaPath || p.thumbPath === mediaPath);
  if (photo) {
    const report = db.reports.find((r) => r.id === photo.reportId);
    if (!report) return { allowed: false };
    if (report.isSeed) return { allowed: true, isSeed: true, isPublic: true };
    if (report.status === 'disembunyikan') {
      const allowed = Boolean(viewer && (viewer.isModerator || viewer.userId === report.authorId));
      return allowed ? { allowed: true, isSeed: false, isPublic: false } : { allowed: false };
    }
    return { allowed: true, isSeed: false, isPublic: true };
  }
  const upload = (db.uploads ?? []).find(
    (u) => u.storagePath === mediaPath || u.thumbPath === mediaPath,
  );
  if (upload) {
    if (upload.purpose === 'avatar' || upload.purpose === 'banner') {
      return { allowed: true, isSeed: false, isPublic: true };
    }
    const allowed = Boolean(viewer && (viewer.isModerator || viewer.userId === upload.ownerId));
    return allowed ? { allowed: true, isSeed: false, isPublic: false } : { allowed: false };
  }
  return { allowed: false };
}

/**
 * Visible comments with hidden subtrees pruned: children of a hidden
 * comment never dangle in public views.
 */
function visibleCommentTree(db: LocalDbSchema, reportId: string): ReportCommentItem[] {
  const all = db.comments.filter((c) => c.reportId === reportId);
  const hiddenIds = new Set(all.filter((c) => c.isHidden).map((c) => c.id));
  const hasHiddenAncestor = (comment: ReportCommentItem): boolean => {
    let parentId = comment.parentId;
    const seen = new Set<string>();
    while (parentId && !seen.has(parentId)) {
      if (hiddenIds.has(parentId)) return true;
      seen.add(parentId);
      parentId = all.find((c) => c.id === parentId)?.parentId ?? null;
    }
    return false;
  };
  return all.filter((c) => !c.isHidden && !hasHiddenAncestor(c));
}

function toFeedItem(
  report: StoredReport,
  db: LocalDbSchema,
  viewerUserId?: string | null,
  avatarMap?: Map<string, string | null>,
): ReportFeedItem {
  const region = getRegionBySlug(report.regionSlug);
  const category = getCategoryBySlug(report.categorySlug);
  const reportVotes = db.votes.filter((v) => v.reportId === report.id);
  const voteCount = publicVoteScore(reportVotes);
  const viewerVoteRecord = viewerUserId
    ? reportVotes.find((v) => v.userId === viewerUserId)
    : undefined;
  const viewerVote: VoteValue = viewerVoteRecord ? getVoteValue(viewerVoteRecord) : 0;

  const visibleComments = visibleCommentTree(db, report.id);
  const reportPhotos = db.photos.filter((p) => p.reportId === report.id);
  const primaryPhoto = reportPhotos.find((p) => p.kind === 'awal') ?? reportPhotos[0] ?? null;

  const ageDays = Math.max(0, (Date.now() - Date.parse(report.createdAt)) / 86400000);
  const urgencyScore = calculateUrgencyScore({
    votes: voteCount,
    ageDays,
    status: report.status,
    hasPhoto: reportPhotos.length > 0,
  });

  return {
    id: report.id,
    authorId: report.authorId,
    authorUsername: report.authorUsername,
    authorDisplayName: report.authorDisplayName,
    authorAvatarUrl:
      avatarMap?.get(report.authorId) ??
      avatarMap?.get(report.authorUsername.toLowerCase()) ??
      null,
    regionSlug: report.regionSlug,
    regionDisplayName: region?.displayName ?? report.regionSlug,
    categorySlug: report.categorySlug,
    categoryName: category?.name ?? report.categorySlug,
    title: report.title,
    body: report.body,
    status: report.status,
    statusBeforeHide: report.statusBeforeHide ?? null,
    districtName: report.districtName,
    locationLabel: report.locationLabel,
    isSeed: report.isSeed,
    createdAt: report.createdAt,
    updatedAt: report.updatedAt,
    editedAt: report.editedAt ?? null,
    editCount: report.editCount ?? 0,
    resolvedAt: report.resolvedAt,
    voteCount,
    commentCount: visibleComments.length,
    hasPhoto: reportPhotos.length > 0,
    primaryPhoto,
    photos: reportPhotos,
    urgencyScore,
    viewerHasVoted: viewerVote === 1,
    viewerVote,
  };
}

export async function queryFeedReports(params: FeedQueryParams = {}): Promise<FeedQueryResult> {
  const [db, avatarMap] = await Promise.all([readDb(), getWebsiteUsersAvatarMap()]);
  const {
    sort = 'trending',
    categorySlug,
    regionSlug,
    authorId,
    status = 'all',
    query,
    includeSeed = true,
    viewerUserId,
    limit = 20,
    offset = 0,
  } = params;

  const tokens = searchTokens(query ?? '');

  const filtered = db.reports
    .filter((report) => {
      if (report.status === 'disembunyikan') return false;
      if (!includeSeed && report.isSeed) return false;
      if (authorId && report.authorId !== authorId) return false;
      if (categorySlug && categorySlug !== 'all' && report.categorySlug !== categorySlug) {
        return false;
      }
      if (regionSlug && regionSlug !== 'all' && report.regionSlug !== regionSlug) {
        return false;
      }
      if (status === 'active') {
        if (report.status === 'selesai') return false;
      } else if (status !== 'all' && report.status !== status) {
        return false;
      }
      if (tokens.length > 0) {
        const region = getRegionBySlug(report.regionSlug);
        const category = getCategoryBySlug(report.categorySlug);
        const haystack = [
          report.title,
          report.body,
          report.districtName ?? '',
          report.locationLabel ?? '',
          region?.displayName ?? '',
          category?.name ?? '',
        ].join(' ');
        if (!matchesAllTokens(haystack, tokens)) return false;
      }
      return true;
    })
    .map((report) => toFeedItem(report, db, viewerUserId, avatarMap));

  filtered.sort((a, b) => {
    if (sort === 'terbaru') {
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    }
    if (sort === 'didukung') {
      if (b.voteCount !== a.voteCount) return b.voteCount - a.voteCount;
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    }
    // Trending: active reports always rank above resolved reports so closed cases don't bury active hazards
    const aActive = a.status !== 'selesai' ? 1 : 0;
    const bActive = b.status !== 'selesai' ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;
    if (b.urgencyScore !== a.urgencyScore) return b.urgencyScore - a.urgencyScore;
    return Date.parse(b.createdAt) - Date.parse(a.createdAt);
  });

  const sliced = filtered.slice(offset, offset + limit);
  return {
    items: sliced,
    total: filtered.length,
    hasMore: offset + sliced.length < filtered.length,
  };
}

export async function findDuplicateCandidates(params: {
  regionSlug: string;
  categorySlug: string;
  title?: string;
}): Promise<ReportFeedItem[]> {
  const db = await readDb();
  const keywords = (params.title ?? '')
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => graphemeLength(w) >= 4);

  const candidates = db.reports
    .filter(
      (r) =>
        r.status !== 'disembunyikan' &&
        r.regionSlug === params.regionSlug &&
        r.categorySlug === params.categorySlug,
    )
    .map((r) => {
      const item = toFeedItem(r, db, null);
      const text = `${r.title} ${r.locationLabel ?? ''}`.toLowerCase();
      const overlap = keywords.reduce((sum, kw) => sum + (text.includes(kw) ? 1 : 0), 0);
      return { item, overlap };
    })
    .filter((entry) => entry.overlap >= Math.max(1, Math.min(2, keywords.length)))
    .sort((a, b) => b.overlap - a.overlap || b.item.voteCount - a.item.voteCount)
    .slice(0, 3)
    .map((entry) => entry.item);

  return candidates;
}

export async function getReportDetail(
  id: string,
  viewerUserId?: string | null,
  includeHiddenForMod = false,
): Promise<ReportDetailItem | null> {
  const [db, avatarMap] = await Promise.all([readDb(), getWebsiteUsersAvatarMap()]);
  const report = db.reports.find((r) => r.id === id);
  if (!report) return null;
  if (
    report.status === 'disembunyikan' &&
    !includeHiddenForMod &&
    report.authorId !== viewerUserId
  ) {
    return null;
  }

  const base = toFeedItem(report, db, viewerUserId, avatarMap);
  const photos = db.photos
    .filter((p) => p.reportId === id)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const comments = (
    includeHiddenForMod ? db.comments.filter((c) => c.reportId === id) : visibleCommentTree(db, id)
  )
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
    .map((c) => ({
      ...c,
      authorAvatarUrl:
        c.authorAvatarUrl ??
        avatarMap.get(c.authorId) ??
        avatarMap.get(c.authorUsername.toLowerCase()) ??
        null,
    }));
  const statusHistory = db.statusHistory
    .filter((h) => h.reportId === id)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));

  return {
    ...base,
    photos,
    comments,
    statusHistory,
  };
}

function normalizeForEditCompare(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export async function updateReportContent(input: UpdateReportContentInput): Promise<ReportContent> {
  const content = validateReportContentEdit(input);
  // null/omitted photos = unchanged; an array is the desired final set of
  // initial photos (max 3, same validation as create).
  const desiredPhotos =
    input.photos === null || input.photos === undefined
      ? null
      : validateReportPhotoInputs(input.photos);
  return mutateDb((db) => {
    const report = db.reports.find(
      (item) => item.id === input.reportId && item.authorId === input.actorId,
    );
    if (!report || report.status === 'disembunyikan') {
      throw new RepositoryError('Laporan tidak ditemukan.', 404);
    }
    if (
      report.isSeed ||
      (report.status !== 'baru' && report.status !== 'terverifikasi') ||
      report.updatedAt !== input.expectedUpdatedAt
    ) {
      throw new RepositoryError('Laporan telah berubah atau tidak dapat diedit.', 409);
    }

    const currentInitialPhotos = db.photos.filter(
      (photo) => photo.reportId === report.id && photo.kind === 'awal',
    );
    const currentByPath = new Map(currentInitialPhotos.map((photo) => [photo.storagePath, photo]));
    const keptPhotos: StoredPhoto[] = [];
    const addedPhotos: Array<{ storagePath: string; thumbPath: string; blurDataUrl?: string }> = [];
    if (desiredPhotos) {
      for (const photo of desiredPhotos) {
        const existing = currentByPath.get(photo.storagePath);
        // A kept photo must be this report's own current photo, thumb
        // included; anything else is a new upload that must be claimed.
        if (existing && existing.thumbPath === photo.thumbPath) keptPhotos.push(existing);
        else addedPhotos.push(photo);
      }
    }
    const keptPaths = new Set(keptPhotos.map((photo) => photo.storagePath));
    const removedPhotos = desiredPhotos
      ? currentInitialPhotos.filter((photo) => !keptPaths.has(photo.storagePath))
      : [];
    const photosChanged = addedPhotos.length > 0 || removedPhotos.length > 0;

    const textSubstantive =
      normalizeForEditCompare(report.title) !== normalizeForEditCompare(content.title) ||
      normalizeForEditCompare(report.body) !== normalizeForEditCompare(content.body);
    // Changing the evidence photos is always substantive: citizens who
    // supported/commented on the old photos must not endorse the new set.
    const substantive = textSubstantive || photosChanged;
    const nonAuthorVotes = db.votes.filter(
      (v) => v.reportId === report.id && v.userId !== report.authorId,
    );
    const hasComments = db.comments.some((c) => c.reportId === report.id && !c.isHidden);
    // A substantive edit after other citizens supported/commented must not
    // inherit their endorsement: reset non-author votes, keep comments,
    // and send the report back through verification. A photo change does
    // this unconditionally, even before any vote/comment arrived.
    const resetVotes =
      photosChanged || (textSubstantive && (nonAuthorVotes.length > 0 || hasComments));

    const updatedAt = new Date(
      Math.max(Date.now(), Date.parse(report.updatedAt) + 1),
    ).toISOString();

    if (desiredPhotos && photosChanged) {
      // Registry claim is atomic with the edit inside the mutation lock:
      // new photos must be unused uploads owned by the author (another
      // citizen's upload, a ghost URL, or an already-used photo fails the
      // whole edit before anything changes).
      claimUploads(db, input.actorId, addedPhotos, 'awal', report.id);
      const removedPaths = new Set(removedPhotos.map((photo) => photo.storagePath));
      db.photos = db.photos.filter(
        (photo) => !(photo.reportId === report.id && removedPaths.has(photo.storagePath)),
      );
      db.photos.push(
        ...addedPhotos.map((photo) => ({
          id: randomUUID(),
          reportId: report.id,
          storagePath: photo.storagePath,
          thumbPath: photo.thumbPath,
          blurDataUrl: photo.blurDataUrl,
          kind: 'awal' as const,
          uploaderId: input.actorId,
          createdAt: updatedAt,
        })),
      );
      // Removed photos leave public view with the row; expire their
      // registry entries (when no other photo still references the path)
      // so orphan GC deletes the files instead of keeping removed
      // evidence around.
      for (const upload of db.uploads ?? []) {
        if (
          removedPaths.has(upload.storagePath) &&
          upload.usedByReportId === report.id &&
          !db.photos.some((photo) => photo.storagePath === upload.storagePath)
        ) {
          upload.usedAt = null;
          upload.usedByReportId = null;
          upload.expiresAt = updatedAt;
        }
      }
    }

    db.editHistory = Array.isArray(db.editHistory) ? db.editHistory : [];
    db.editHistory.push({
      id: randomUUID(),
      reportId: report.id,
      editorId: input.actorId,
      previousTitle: report.title,
      previousBody: report.body,
      newTitle: content.title,
      newBody: content.body,
      previousPhotos: currentInitialPhotos.map((photo) => photo.storagePath),
      newPhotos: desiredPhotos
        ? desiredPhotos.map((photo) => photo.storagePath)
        : currentInitialPhotos.map((photo) => photo.storagePath),
      substantive,
      resetVoteCount: resetVotes ? nonAuthorVotes.length : 0,
      createdAt: updatedAt,
    });
    if (resetVotes) {
      db.votes = db.votes.filter(
        (v) => !(v.reportId === report.id && v.userId !== report.authorId),
      );
      if (report.status === 'terverifikasi') {
        report.status = 'baru';
        db.statusHistory.push({
          id: randomUUID(),
          reportId: report.id,
          fromStatus: 'terverifikasi',
          toStatus: 'baru',
          actorId: input.actorId,
          actorName: report.authorDisplayName,
          note: 'Suntingan substantif penulis: dukungan warga direset dan laporan menunggu verifikasi ulang.',
          createdAt: updatedAt,
        });
      }
    }
    report.title = content.title;
    report.body = content.body;
    report.updatedAt = updatedAt;
    report.editedAt = updatedAt;
    report.editCount = (report.editCount ?? 0) + 1;

    const photos = db.photos
      .filter((photo) => photo.reportId === report.id)
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    const primaryPhoto = photos.find((photo) => photo.kind === 'awal') ?? photos[0] ?? null;
    return {
      ...content,
      status: report.status,
      updatedAt,
      editedAt: report.editedAt,
      editCount: report.editCount,
      voteCount: publicVoteScore(db.votes.filter((v) => v.reportId === report.id)),
      hasPhoto: photos.length > 0,
      primaryPhoto,
      photos,
    };
  });
}

export async function createReport(input: {
  author: ActiveSession;
  title: string;
  body: string;
  regionSlug: string;
  categorySlug: string;
  districtName?: string | null;
  locationLabel?: string | null;
  photos?: Array<{
    storagePath: string;
    thumbPath: string;
    blurDataUrl?: string;
    kind?: PhotoKind;
  }>;
}): Promise<ReportDetailItem> {
  const { title, body } = validateReportText(input);
  const districtName = input.districtName ? sanitizePlainText(input.districtName) || null : null;
  const locationLabel = input.locationLabel ? sanitizePlainText(input.locationLabel) || null : null;
  if (districtName) {
    assertGraphemeLength(
      districtName,
      1,
      80,
      'Nama kecamatan terlalu panjang (maks. 80 karakter).',
    );
  }
  if (locationLabel) {
    assertGraphemeLength(
      locationLabel,
      1,
      140,
      'Label lokasi kasar terlalu panjang (maks. 140 karakter).',
    );
  }
  if (!getRegionBySlug(input.regionSlug)) {
    throw new RepositoryError('Wilayah kabupaten/kota Jawa Barat tidak valid.', 400);
  }
  if (!getCategoryBySlug(input.categorySlug)) {
    throw new RepositoryError('Kategori fasilitas tidak valid.', 400);
  }
  const sensitiveReason = detectSensitiveOrSpamReason(
    title,
    [body, districtName ?? '', locationLabel ?? ''].join('\n'),
  );
  if (sensitiveReason) {
    throw new RepositoryError(sensitiveReason, 422);
  }
  const sanitizedPhotos = validateReportPhotoInputs(input.photos);

  return mutateDb((db) => {
    // Server-side anti-spam rate limit: max 5 reports per user per hour
    const oneHourAgo = Date.now() - 3600 * 1000;
    const recentByUser = db.reports.filter(
      (r) =>
        !r.isSeed && r.authorId === input.author.userId && Date.parse(r.createdAt) >= oneHourAgo,
    ).length;

    if (recentByUser >= MAX_REPORTS_PER_HOUR) {
      throw new RepositoryError(
        `Batas aman tercapai: maksimal ${MAX_REPORTS_PER_HOUR} laporan per jam untuk mencegah spam.`,
        429,
      );
    }

    const nowIso = new Date().toISOString();
    const id = randomUUID();
    // Registry claim is atomic with creation inside the mutation lock.
    claimUploads(db, input.author.userId, sanitizedPhotos, 'awal', id);
    const newReport: StoredReport = {
      id,
      authorId: input.author.userId,
      authorUsername: sanitizeIdentityText(input.author.username, 40),
      authorDisplayName: sanitizeIdentityText(input.author.displayName, 80),
      regionSlug: input.regionSlug,
      categorySlug: input.categorySlug as CategorySlug,
      title,
      body,
      status: 'baru',
      districtName,
      locationLabel,
      isSeed: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      editedAt: null,
      editCount: 0,
      resolvedAt: null,
    };
    db.reports.unshift(newReport);

    // Author automatically endorses their own report
    db.votes.push({
      reportId: id,
      userId: input.author.userId,
      value: 1,
      createdAt: nowIso,
    });

    const createdPhotos: StoredPhoto[] = sanitizedPhotos.map((photo) => ({
      id: randomUUID(),
      reportId: id,
      storagePath: photo.storagePath,
      thumbPath: photo.thumbPath,
      blurDataUrl: photo.blurDataUrl,
      kind: 'awal',
      uploaderId: input.author.userId,
      createdAt: nowIso,
    }));
    db.photos.push(...createdPhotos);

    const initHistory: StatusHistoryItem = {
      id: randomUUID(),
      reportId: id,
      fromStatus: null,
      toStatus: 'baru',
      actorId: input.author.userId,
      actorName: input.author.displayName,
      note: 'Laporan diterbitkan oleh warga.',
      createdAt: nowIso,
    };
    db.statusHistory.push(initHistory);

    // In-app notification for citizens following this region (never the author,
    // never twice for the same report + recipient).
    const region = getRegionBySlug(input.regionSlug);
    const followerIds = new Set(
      (db.regionFollows ?? [])
        .filter((f) => f.regionSlug === input.regionSlug && f.userId !== input.author.userId)
        .map((f) => f.userId),
    );
    for (const followerId of followerIds) {
      const alreadyNotified = (db.notifications ?? []).some(
        (n) => n.recipientId === followerId && n.type === 'region_new_report' && n.reportId === id,
      );
      if (alreadyNotified) continue;
      emitLocalNotification(db, {
        recipientId: followerId,
        actorId: input.author.userId,
        actorName: input.author.displayName,
        actorUsername: input.author.username,
        type: 'region_new_report',
        reportId: id,
        reportTitle: title,
        regionSlug: input.regionSlug,
        regionDisplayName: region?.displayName ?? input.regionSlug,
        cooldownMs: 0,
      });
    }

    const base = toFeedItem(newReport, db, input.author.userId);
    return {
      ...base,
      photos: createdPhotos,
      comments: [],
      statusHistory: [initHistory],
    };
  });
}

export { AUTO_VERIFY_PHOTO_VOTES, AUTO_VERIFY_TEXT_VOTES, detectSensitiveOrSpamReason };

function evaluateAutoVerifyReport(db: LocalDbSchema, reportId: string): boolean {
  const report = db.reports.find((r) => r.id === reportId);
  if (!report || report.status !== 'baru' || report.isSeed) return false;
  // Same minimum lengths as create (8/15 graphemes), no stricter hidden bar.
  if (graphemeLength(report.title.trim()) < 8 || graphemeLength(report.body.trim()) < 15) {
    return false;
  }

  const hasOpenFlag = db.flags.some(
    (f) => f.targetType === 'report' && f.targetId === report.id && f.state === 'open',
  );
  if (hasOpenFlag) return false;

  const piiOrSpamReason = detectSensitiveOrSpamReason(report.title, report.body);
  if (piiOrSpamReason) {
    // Queue suspicious report for human moderator review instead of auto-verifying
    const alreadyFlagged = db.flags.some(
      (f) =>
        f.reporterId === 'system-guard' &&
        f.targetType === 'report' &&
        f.targetId === report.id &&
        f.state === 'open',
    );
    if (!alreadyFlagged) {
      db.flags.unshift({
        id: randomUUID(),
        reporterId: 'system-guard',
        reporterName: 'Penjaga Privasi Otomatis',
        targetType: 'report',
        targetId: report.id,
        reason: piiOrSpamReason,
        state: 'open',
        reviewedBy: null,
        reviewedAt: null,
        createdAt: new Date().toISOString(),
      });
    }
    return false;
  }

  // The author's automatic self-vote never counts toward the threshold.
  const netVotes = computeNetVoteScore(
    db.votes.filter((v) => v.reportId === report.id && v.userId !== report.authorId),
  );
  const hasPhoto = db.photos.some((p) => p.reportId === report.id);
  const threshold = hasPhoto ? AUTO_VERIFY_PHOTO_VOTES : AUTO_VERIFY_TEXT_VOTES;

  if (netVotes < threshold) return false;

  const nowIso = new Date().toISOString();
  report.status = 'terverifikasi';
  report.updatedAt = nowIso;

  db.statusHistory.push({
    id: randomUUID(),
    reportId: report.id,
    fromStatus: 'baru',
    toStatus: 'terverifikasi',
    actorId: 'system-autoverify',
    actorName: 'Sistem Verifikasi Otomatis',
    note: hasPhoto
      ? `Terverifikasi otomatis: memiliki bukti foto lapangan, dukungan >= ${AUTO_VERIFY_PHOTO_VOTES} suara warga, serta lolos pemeriksaan privasi & anti-spam.`
      : `Terverifikasi otomatis: mencapai konsensus >= ${AUTO_VERIFY_TEXT_VOTES} suara warga serta lolos pemeriksaan privasi & anti-spam.`,
    createdAt: nowIso,
  });

  return true;
}

function emitLocalNotification(
  db: LocalDbSchema,
  input: {
    recipientId: string;
    actorId: string;
    actorName: string;
    actorUsername: string;
    type: NotificationType;
    reportId: string;
    reportTitle: string;
    commentId?: string | null;
    preview?: string | null;
    regionSlug?: string | null;
    regionDisplayName?: string | null;
    cooldownMs: number;
  },
) {
  if (!input.recipientId || !input.actorId || input.recipientId === input.actorId) return;
  if (!Array.isArray(db.notifications)) {
    db.notifications = [];
  }

  const now = Date.now();
  const hasCooldown = db.notifications.some(
    (n) =>
      n.recipientId === input.recipientId &&
      n.actorId === input.actorId &&
      n.type === input.type &&
      n.reportId === input.reportId &&
      now - Date.parse(n.createdAt) < input.cooldownMs,
  );
  if (hasCooldown) return;

  const oneHourAgo = now - 3600 * 1000;
  const hourlyCount = db.notifications.filter(
    (n) => n.recipientId === input.recipientId && Date.parse(n.createdAt) >= oneHourAgo,
  ).length;
  if (hourlyCount >= NOTIFICATION_MAX_PER_HOUR) return;

  db.notifications.unshift({
    id: randomUUID(),
    userId: input.recipientId,
    recipientId: input.recipientId,
    type: input.type,
    actorId: input.actorId,
    actorName: input.actorName,
    actorUsername: input.actorUsername,
    reportId: input.reportId,
    reportTitle: input.reportTitle.slice(0, 180),
    commentId: input.commentId ?? null,
    messagePreview: input.preview ? input.preview.slice(0, 180) : null,
    regionSlug: input.regionSlug ?? null,
    regionDisplayName: input.regionDisplayName ?? null,
    isRead: false,
    readAt: null,
    createdAt: new Date(now).toISOString(),
  });

  // Enforce strict per-recipient stored cap
  let seenForRecipient = 0;
  db.notifications = db.notifications.filter((n) => {
    if (n.recipientId !== input.recipientId) return true;
    seenForRecipient += 1;
    return seenForRecipient <= NOTIFICATION_MAX_PER_USER;
  });
}

export async function toggleVote(
  reportId: string,
  userId: string,
  direction: 1 | -1 = 1,
  actor?: { username?: string; displayName?: string },
): Promise<{
  voted: boolean;
  viewerVote: VoteValue;
  voteCount: number;
  autoVerified: boolean;
}> {
  if (direction !== 1 && direction !== -1) {
    throw new RepositoryError('Arah suara tidak valid.', 400);
  }

  return mutateDb((db) => {
    const report = db.reports.find((r) => r.id === reportId && r.status !== 'disembunyikan');
    if (!report) {
      throw new RepositoryError('Laporan tidak ditemukan.', 404);
    }
    if (report.isSeed) {
      throw new RepositoryError('Laporan contoh tidak dapat diberi suara.', 409);
    }
    if (report.status === 'selesai') {
      throw new RepositoryError('Laporan selesai terkunci untuk suara baru.', 409);
    }
    if (direction === -1 && report.authorId === userId) {
      throw new RepositoryError('Penulis tidak dapat menurunkan suara laporannya sendiri.', 403);
    }

    const existingIdx = db.votes.findIndex((v) => v.reportId === reportId && v.userId === userId);
    let viewerVote: VoteValue;

    if (existingIdx >= 0) {
      const existing = db.votes[existingIdx];
      if (existing && getVoteValue(existing) === direction) {
        db.votes.splice(existingIdx, 1);
        viewerVote = 0;
      } else if (existing) {
        existing.value = direction;
        existing.createdAt = new Date().toISOString();
        viewerVote = direction;
      } else {
        viewerVote = 0;
      }
    } else {
      db.votes.push({
        reportId,
        userId,
        value: direction,
        createdAt: new Date().toISOString(),
      });
      viewerVote = direction;
    }

    if (direction === 1 && viewerVote === 1 && report.authorId !== userId) {
      const persona = DUMMY_PERSONAS.find((p) => p.id === userId);
      emitLocalNotification(db, {
        recipientId: report.authorId,
        actorId: userId,
        actorName: actor?.displayName?.trim() || persona?.displayName || 'Warga Jabar',
        actorUsername: actor?.username?.trim() || persona?.username || 'warga',
        type: 'report_upvote',
        reportId: report.id,
        reportTitle: report.title,
        cooldownMs: NOTIFICATION_UPVOTE_COOLDOWN_MS,
      });
    }

    const autoVerified = evaluateAutoVerifyReport(db, reportId);
    const voteCount = publicVoteScore(db.votes.filter((v) => v.reportId === reportId));
    return { voted: viewerVote === 1, viewerVote, voteCount, autoVerified };
  });
}

export async function runAutoVerificationSweep(actor: ActiveSession): Promise<{
  scannedCount: number;
  verifiedIds: string[];
  flaggedCount: number;
}> {
  if (!isModeratorRole(actor.role)) {
    throw new RepositoryError('Akses ditolak: khusus moderator/admin.', 403);
  }

  return mutateDb((db) => {
    const pendingIds = db.reports.filter((r) => r.status === 'baru').map((r) => r.id);
    const flagsBefore = db.flags.length;
    const verifiedIds: string[] = [];

    for (const id of pendingIds) {
      if (evaluateAutoVerifyReport(db, id)) {
        verifiedIds.push(id);
      }
    }

    return {
      scannedCount: pendingIds.length,
      verifiedIds,
      flaggedCount: Math.max(0, db.flags.length - flagsBefore),
    };
  });
}

export async function addComment(input: {
  reportId: string;
  author: ActiveSession;
  body: string;
  parentId?: string | null;
}): Promise<ReportCommentItem> {
  const body = sanitizePlainText(input.body);
  assertGraphemeLength(
    body,
    COMMENT_MIN,
    COMMENT_MAX,
    'Komentar harus antara 2 hingga 1500 karakter.',
  );
  const commentSensitiveReason = detectSensitiveOrSpamReason('', body);
  if (commentSensitiveReason) {
    throw new RepositoryError(commentSensitiveReason, 422);
  }

  return mutateDb((db) => {
    const report = db.reports.find((r) => r.id === input.reportId && r.status !== 'disembunyikan');
    if (!report) {
      throw new RepositoryError('Laporan tidak ditemukan.', 404);
    }
    if (report.isSeed) {
      throw new RepositoryError('Laporan contoh tidak dapat dikomentari.', 409);
    }
    if (report.status === 'selesai') {
      throw new RepositoryError('Laporan selesai terkunci untuk komentar baru.', 409);
    }

    let parentAuthorId: string | null = null;
    if (input.parentId) {
      const parent = db.comments.find(
        (c) => c.id === input.parentId && c.reportId === input.reportId && !c.isHidden,
      );
      if (!parent) {
        throw new RepositoryError('Komentar induk yang dibalas tidak ditemukan.', 404);
      }
      parentAuthorId = parent.authorId;
      let depth = 1;
      let cursor: ReportCommentItem | undefined = parent;
      const seen = new Set<string>();
      while (cursor?.parentId && !seen.has(cursor.id)) {
        seen.add(cursor.id);
        depth += 1;
        cursor = db.comments.find((c) => c.id === cursor?.parentId);
        if (cursor?.isHidden) {
          throw new RepositoryError('Komentar induk yang dibalas tidak ditemukan.', 404);
        }
      }
      if (depth >= MAX_COMMENT_DEPTH) {
        throw new RepositoryError('Balasan komentar sudah mencapai kedalaman maksimum.', 400);
      }
    }

    const normalizedBody = body.toLowerCase().replace(/\s+/g, ' ');
    const identicalRecent = db.comments.filter(
      (c) =>
        c.reportId === input.reportId &&
        c.authorId === input.author.userId &&
        !c.isHidden &&
        c.body.toLowerCase().replace(/\s+/g, ' ') === normalizedBody &&
        Date.parse(c.createdAt) >= Date.now() - 3600 * 1000,
    ).length;
    if (identicalRecent >= MAX_IDENTICAL_COMMENTS_PER_HOUR) {
      throw new RepositoryError('Komentar yang sama berulang terlalu sering.', 429);
    }

    const oneHourAgo = Date.now() - 3600 * 1000;
    const recentComments = db.comments.filter(
      (c) =>
        !c.id.startsWith('seed-') &&
        c.authorId === input.author.userId &&
        Date.parse(c.createdAt) >= oneHourAgo,
    ).length;

    if (recentComments >= MAX_COMMENTS_PER_HOUR) {
      throw new RepositoryError(
        `Batas aman tercapai: maksimal ${MAX_COMMENTS_PER_HOUR} komentar per jam.`,
        429,
      );
    }

    const item: ReportCommentItem = {
      id: randomUUID(),
      reportId: input.reportId,
      parentId: input.parentId ?? null,
      authorId: input.author.userId,
      authorUsername: sanitizeIdentityText(input.author.username, 40),
      authorDisplayName: sanitizeIdentityText(input.author.displayName, 80),
      authorAvatarUrl: input.author.avatarUrl ?? null,
      authorRole: input.author.role,
      body,
      isHidden: false,
      hiddenReason: null,
      hiddenBy: null,
      hiddenAt: null,
      createdAt: new Date().toISOString(),
    };
    db.comments.push(item);

    emitLocalNotification(db, {
      recipientId: report.authorId,
      actorId: input.author.userId,
      actorName: input.author.displayName,
      actorUsername: input.author.username,
      type: 'report_comment',
      reportId: report.id,
      reportTitle: report.title,
      commentId: item.id,
      preview: body.slice(0, 140),
      cooldownMs: NOTIFICATION_COMMENT_COOLDOWN_MS,
    });

    if (parentAuthorId && parentAuthorId !== report.authorId) {
      emitLocalNotification(db, {
        recipientId: parentAuthorId,
        actorId: input.author.userId,
        actorName: input.author.displayName,
        actorUsername: input.author.username,
        type: 'comment_reply',
        reportId: report.id,
        reportTitle: report.title,
        commentId: item.id,
        preview: body.slice(0, 140),
        cooldownMs: NOTIFICATION_COMMENT_COOLDOWN_MS,
      });
    }

    return item;
  });
}

export async function updateReportStatus(input: {
  reportId: string;
  actor: ActiveSession;
  toStatus: ReportStatus;
  note?: string | null;
  proofPhoto?: { storagePath: string; thumbPath: string; blurDataUrl?: string } | null;
}): Promise<ReportDetailItem> {
  if (!isModeratorRole(input.actor.role)) {
    throw new RepositoryError(
      'Hanya moderator atau admin yang dapat mengubah status laporan.',
      403,
      'forbidden',
    );
  }

  const note = input.note ? sanitizePlainText(input.note) || null : null;
  if (note) assertGraphemeLength(note, 1, 500, 'Catatan status maksimal 500 karakter.');
  if (
    (input.toStatus === 'disembunyikan' || input.toStatus === 'ditangani') &&
    (!note || graphemeLength(note) < 5)
  ) {
    // Hide and reopen/unhide-adjacent moves need an audit reason. Reopen
    // (selesai -> ditangani) is checked again below with full context.
    if (input.toStatus === 'disembunyikan') {
      throw new RepositoryError(
        'Alasan penyembunyian wajib diisi (min. 5 karakter) untuk jejak audit moderasi.',
        400,
        'status_reason_required',
      );
    }
  }
  if (input.proofPhoto && input.toStatus !== 'selesai') {
    throw new RepositoryError(
      'Foto bukti selesai hanya boleh disertakan pada transisi ke status selesai.',
      400,
      'status_proof_not_allowed',
    );
  }

  let validatedProofPhoto: {
    storagePath: string;
    thumbPath: string;
    blurDataUrl?: string;
  } | null = null;
  if (input.proofPhoto) {
    if (
      typeof input.proofPhoto.storagePath !== 'string' ||
      typeof input.proofPhoto.thumbPath !== 'string' ||
      input.proofPhoto.storagePath.startsWith('/examples/') ||
      input.proofPhoto.thumbPath.startsWith('/examples/') ||
      !isAllowedReportMediaUrl(input.proofPhoto.storagePath) ||
      !isAllowedReportMediaUrl(input.proofPhoto.thumbPath)
    ) {
      throw new RepositoryError('Tautan foto bukti tidak valid.', 400, 'photo_invalid');
    }
    validatedProofPhoto = {
      storagePath: input.proofPhoto.storagePath,
      thumbPath: input.proofPhoto.thumbPath,
      blurDataUrl: sanitizeBlurDataUrl(input.proofPhoto.blurDataUrl),
    };
  }

  return mutateDb((db) => {
    const report = db.reports.find((r) => r.id === input.reportId);
    if (!report) {
      throw new RepositoryError('Laporan tidak ditemukan.', 404, 'report_not_found');
    }
    assertStatusTransition(report.status, input.toStatus);

    if (report.status === 'disembunyikan') {
      // Unhide: moderator/admin only (checked above), reason mandatory, and
      // only back to the status it was hidden from.
      if (!note || graphemeLength(note) < 5) {
        throw new RepositoryError(
          'Alasan menampilkan kembali wajib diisi (min. 5 karakter).',
          400,
          'status_reason_required',
        );
      }
      const restoreTo = report.statusBeforeHide ?? 'baru';
      if (input.toStatus !== restoreTo) {
        throw new RepositoryError(
          `Laporan hanya dapat ditampilkan kembali ke status ${restoreTo}.`,
          409,
          'status_transition_invalid',
        );
      }
    }
    if (report.status === 'selesai' && input.toStatus === 'ditangani') {
      if (!note || graphemeLength(note) < 5) {
        throw new RepositoryError(
          'Alasan membuka kembali wajib diisi (min. 5 karakter).',
          400,
          'status_reason_required',
        );
      }
    }
    if (input.toStatus === 'selesai' && !validatedProofPhoto) {
      throw new RepositoryError(
        'Status Selesai wajib disertai unggahan foto bukti baru pada transisi ini.',
        400,
        'status_proof_required',
      );
    }

    const nowIso = new Date().toISOString();
    const fromStatus = report.status;
    const historyId = randomUUID();
    if (validatedProofPhoto) {
      claimUploads(db, input.actor.userId, [validatedProofPhoto], 'bukti_selesai', report.id);
      db.photos.push({
        id: randomUUID(),
        reportId: report.id,
        storagePath: validatedProofPhoto.storagePath,
        thumbPath: validatedProofPhoto.thumbPath,
        blurDataUrl: validatedProofPhoto.blurDataUrl,
        kind: 'bukti_selesai',
        uploaderId: input.actor.userId,
        createdAt: nowIso,
        statusHistoryId: historyId,
      });
    }

    if (input.toStatus === 'disembunyikan') {
      report.statusBeforeHide = fromStatus;
      report.autoHidden = false;
    }
    if (fromStatus === 'disembunyikan') {
      report.statusBeforeHide = null;
      report.autoHidden = false;
    }
    report.status = input.toStatus;
    report.updatedAt = nowIso;
    report.resolvedAt = input.toStatus === 'selesai' ? nowIso : null;

    db.statusHistory.push({
      id: historyId,
      reportId: report.id,
      fromStatus,
      toStatus: input.toStatus,
      actorId: input.actor.userId,
      actorName: sanitizeIdentityText(input.actor.displayName, 80),
      note,
      createdAt: nowIso,
    });
    appendAudit(db, {
      actorId: input.actor.userId,
      action: `report_status:${fromStatus}->${input.toStatus}`,
      targetType: 'report',
      targetId: report.id,
      reason: note,
    });

    const base = toFeedItem(report, db, input.actor.userId);
    return {
      ...base,
      photos: db.photos.filter((photo) => photo.reportId === report.id),
      comments: db.comments.filter((c) => c.reportId === report.id),
      statusHistory: db.statusHistory
        .filter((h) => h.reportId === report.id)
        .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)),
    };
  });
}

export async function hideComment(input: {
  commentId: string;
  actor: ActiveSession;
  reason: string;
  action?: 'hide' | 'unhide';
}): Promise<ReportCommentItem> {
  if (!isModeratorRole(input.actor.role)) {
    throw new RepositoryError(
      'Hanya moderator atau admin yang dapat menyembunyikan komentar.',
      403,
    );
  }
  const reason = sanitizePlainText(input.reason);
  if (graphemeLength(reason) < 5) {
    throw new RepositoryError('Alasan penyembunyian komentar minimal 5 karakter.', 400);
  }

  return mutateDb((db) => {
    const comment = db.comments.find((c) => c.id === input.commentId);
    if (!comment) {
      throw new RepositoryError('Komentar tidak ditemukan.', 404);
    }
    if (input.action === 'unhide') {
      if (!comment.isHidden) {
        throw new RepositoryError('Komentar tidak sedang disembunyikan.', 409);
      }
      comment.isHidden = false;
      comment.autoHidden = false;
      comment.hiddenReason = null;
      comment.hiddenBy = null;
      comment.hiddenAt = null;
    } else {
      if (comment.isHidden && !comment.autoHidden) {
        throw new RepositoryError('Komentar sudah disembunyikan.', 409);
      }
      comment.isHidden = true;
      comment.autoHidden = false;
      comment.hiddenReason = reason;
      comment.hiddenBy = input.actor.userId;
      comment.hiddenAt = new Date().toISOString();
    }
    appendAudit(db, {
      actorId: input.actor.userId,
      action: input.action === 'unhide' ? 'comment_unhide' : 'comment_hide',
      targetType: 'comment',
      targetId: comment.id,
      reason,
    });
    return comment;
  });
}

export async function createContentFlag(input: {
  reporter: ActiveSession;
  targetType: ContentReportTarget;
  targetId: string;
  reason: string;
}): Promise<ContentFlagItem> {
  const reason = sanitizePlainText(input.reason);
  assertGraphemeLength(reason, 5, 500, 'Alasan aduan konten harus antara 5 hingga 500 karakter.');

  return mutateDb((db) => {
    let targetAuthorId: string | null = null;
    if (input.targetType === 'report') {
      const report = db.reports.find(
        (r) => r.id === input.targetId && r.status !== 'disembunyikan',
      );
      if (!report) throw new RepositoryError('Konten yang dilaporkan tidak ditemukan.', 404);
      targetAuthorId = report.authorId;
    } else {
      const comment = db.comments.find((c) => c.id === input.targetId && !c.isHidden);
      if (!comment) throw new RepositoryError('Konten yang dilaporkan tidak ditemukan.', 404);
      targetAuthorId = comment.authorId;
    }
    if (targetAuthorId === input.reporter.userId) {
      throw new RepositoryError('Anda tidak dapat melaporkan konten sendiri.', 403);
    }
    const dup = db.flags.find(
      (f) =>
        f.reporterId === input.reporter.userId &&
        f.targetType === input.targetType &&
        f.targetId === input.targetId &&
        f.state === 'open',
    );
    if (dup) {
      throw new RepositoryError('Anda sudah melaporkan konten ini dan sedang dalam antrean.', 409);
    }
    // A previously dismissed flag does not block re-flagging with new evidence.

    const flag: StoredFlag = {
      id: randomUUID(),
      reporterId: input.reporter.userId,
      reporterName: sanitizeIdentityText(input.reporter.displayName, 80),
      targetType: input.targetType,
      targetId: input.targetId,
      reason,
      state: 'open',
      reviewedBy: null,
      reviewedAt: null,
      createdAt: new Date().toISOString(),
    };
    db.flags.unshift(flag);
    appendAudit(db, {
      actorId: input.reporter.userId,
      action: 'flag_create',
      targetType: input.targetType,
      targetId: input.targetId,
      reason,
    });

    const openDistinct = new Set(
      db.flags
        .filter(
          (f) =>
            f.targetType === input.targetType &&
            f.targetId === input.targetId &&
            f.state === 'open',
        )
        .map((f) => f.reporterId),
    ).size;
    if (openDistinct >= FLAG_AUTO_HIDE_THRESHOLD) {
      const nowIso = new Date().toISOString();
      if (input.targetType === 'report') {
        const report = db.reports.find((r) => r.id === input.targetId);
        if (report && report.status !== 'disembunyikan') {
          report.statusBeforeHide = report.status;
          report.status = 'disembunyikan';
          report.autoHidden = true;
          report.updatedAt = nowIso;
          db.statusHistory.push({
            id: randomUUID(),
            reportId: report.id,
            fromStatus: report.statusBeforeHide,
            toStatus: 'disembunyikan',
            actorId: 'system-flag-threshold',
            actorName: 'Sistem Moderasi Otomatis',
            note: `Disembunyikan sementara: ${openDistinct} aduan warga menunggu tinjauan moderator.`,
            createdAt: nowIso,
          });
        }
      } else {
        const comment = db.comments.find((c) => c.id === input.targetId);
        if (comment && !comment.isHidden) {
          comment.isHidden = true;
          comment.autoHidden = true;
          comment.hiddenReason = 'Disembunyikan sementara menunggu tinjauan aduan warga.';
          comment.hiddenBy = 'system-flag-threshold';
          comment.hiddenAt = nowIso;
        }
      }
      appendAudit(db, {
        actorId: 'system-flag-threshold',
        action: 'flag_threshold_auto_hide',
        targetType: input.targetType,
        targetId: input.targetId,
        reason: `${openDistinct} aduan terbuka`,
      });
    }
    return toFlagItem(flag, db);
  });
}

function toFlagItem(flag: StoredFlag, db: LocalDbSchema): ContentFlagItem {
  let targetPreview = flag.targetId;
  if (flag.targetType === 'report') {
    const r = db.reports.find((item) => item.id === flag.targetId);
    if (r) targetPreview = r.title;
  } else {
    const c = db.comments.find((item) => item.id === flag.targetId);
    if (c) targetPreview = c.body.slice(0, 100);
  }
  return {
    ...flag,
    targetPreview,
  };
}

export async function listModerationData(actor: ActiveSession): Promise<{
  reports: ReportFeedItem[];
  hiddenReports: ReportFeedItem[];
  flags: ContentFlagItem[];
}> {
  if (!isModeratorRole(actor.role)) {
    throw new RepositoryError('Akses ditolak: khusus moderator/admin.', 403);
  }
  const db = await readDb();
  const visible = db.reports
    .filter((r) => r.status !== 'disembunyikan')
    .map((r) => toFeedItem(r, db, actor.userId))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const hidden = db.reports
    .filter((r) => r.status === 'disembunyikan')
    .map((r) => toFeedItem(r, db, actor.userId))
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

  const flags = db.flags.map((f) => toFlagItem(f, db));
  return { reports: visible, hiddenReports: hidden, flags };
}

export async function reviewContentFlag(input: {
  flagId: string;
  actor: ActiveSession;
  state: Exclude<ContentReportState, 'open'>;
  reason?: string | null;
}): Promise<ContentFlagItem> {
  if (!isModeratorRole(input.actor.role)) {
    throw new RepositoryError('Hanya moderator atau admin yang dapat meninjau aduan.', 403);
  }

  return mutateDb((db) => {
    const flag = db.flags.find((f) => f.id === input.flagId);
    if (!flag) {
      throw new RepositoryError('Data aduan tidak ditemukan.', 404);
    }
    if (flag.state !== 'open') {
      throw new RepositoryError('Aduan sudah ditinjau sebelumnya.', 409);
    }
    flag.state = input.state;
    flag.reviewedBy = input.actor.userId;
    flag.reviewedAt = new Date().toISOString();
    appendAudit(db, {
      actorId: input.actor.userId,
      action: `flag_${input.state}`,
      targetType: flag.targetType,
      targetId: flag.targetId,
      reason: input.reason ? sanitizePlainText(input.reason, 500) : null,
    });

    if (input.state === 'dismissed') {
      const remainingOpen = db.flags.some(
        (f) =>
          f.targetType === flag.targetType && f.targetId === flag.targetId && f.state === 'open',
      );
      if (!remainingOpen) {
        // Threshold-hidden content returns once every flag is dismissed.
        if (flag.targetType === 'report') {
          const report = db.reports.find((r) => r.id === flag.targetId);
          if (report && report.status === 'disembunyikan' && report.autoHidden) {
            const restoreTo = report.statusBeforeHide ?? 'baru';
            report.status = restoreTo;
            report.statusBeforeHide = null;
            report.autoHidden = false;
            report.updatedAt = new Date().toISOString();
            db.statusHistory.push({
              id: randomUUID(),
              reportId: report.id,
              fromStatus: 'disembunyikan',
              toStatus: restoreTo,
              actorId: input.actor.userId,
              actorName: sanitizeIdentityText(input.actor.displayName, 80),
              note: 'Ditampilkan kembali: seluruh aduan ditolak moderator.',
              createdAt: report.updatedAt,
            });
          }
        } else {
          const comment = db.comments.find((c) => c.id === flag.targetId);
          if (comment && comment.isHidden && comment.autoHidden) {
            comment.isHidden = false;
            comment.autoHidden = false;
            comment.hiddenReason = null;
            comment.hiddenBy = null;
            comment.hiddenAt = null;
          }
        }
      }
    }
    return toFlagItem(flag, db);
  });
}

function buildRegionRatingSummary(
  db: LocalDbSchema,
  regionSlug: string,
  viewerUserId?: string | null,
  includeSeed = true,
): RegionRatingSummary {
  const allForRegion = (db.regionRatings ?? []).filter((r) => r.regionSlug === regionSlug);
  const scoped = allForRegion.filter((r) => includeSeed || !r.isSeed);
  const distribution: [number, number, number, number, number] = [0, 0, 0, 0, 0];

  let scoreSum = 0;
  for (const r of scoped) {
    const idx = Math.max(0, Math.min(4, r.score - 1));
    distribution[idx] = (distribution[idx] ?? 0) + 1;
    scoreSum += r.score;
  }

  const totalRatings = scoped.length;
  const averageScore = totalRatings > 0 ? Number((scoreSum / totalRatings).toFixed(1)) : null;

  const viewerRecord = viewerUserId
    ? allForRegion.find((r) => r.userId === viewerUserId && (includeSeed || !r.isSeed))
    : undefined;

  return {
    regionSlug,
    averageScore,
    totalRatings,
    distribution,
    viewerRating: viewerRecord?.score ?? null,
    isSmallSample: totalRatings > 0 && totalRatings < 5,
    includesSeed: scoped.some((r) => r.isSeed),
  };
}

export async function getRegionRating(
  regionSlug: string,
  viewerUserId?: string | null,
  includeSeed = true,
): Promise<RegionRatingSummary> {
  if (!getRegionBySlug(regionSlug)) {
    throw new RepositoryError('Wilayah kabupaten/kota Jawa Barat tidak valid.', 404);
  }
  const db = await readDb();
  return buildRegionRatingSummary(db, regionSlug, viewerUserId, includeSeed);
}

export async function submitRegionRating(
  regionSlug: string,
  userId: string,
  score: number,
  note?: string | null,
): Promise<RegionRatingSummary> {
  if (!getRegionBySlug(regionSlug)) {
    throw new RepositoryError('Wilayah kabupaten/kota Jawa Barat tidak valid.', 400);
  }
  if (!Number.isInteger(score) || score < 1 || score > 5) {
    throw new RepositoryError('Nilai rating harus berupa bilangan bulat antara 1 hingga 5.', 400);
  }
  const cleanNote = note ? sanitizePlainText(note) || null : null;
  if (cleanNote) assertGraphemeLength(cleanNote, 1, 300, 'Catatan rating maksimal 300 karakter.');
  const typedScore = score as 1 | 2 | 3 | 4 | 5;

  return mutateDb((db) => {
    db.regionRatings = Array.isArray(db.regionRatings) ? db.regionRatings : [];
    const nowIso = new Date().toISOString();
    const existing = db.regionRatings.find(
      (r) => r.regionSlug === regionSlug && r.userId === userId,
    );

    if (existing) {
      existing.score = typedScore;
      existing.note = cleanNote;
      existing.isSeed = false;
      existing.updatedAt = nowIso;
    } else {
      db.regionRatings.push({
        id: randomUUID(),
        regionSlug,
        userId,
        score: typedScore,
        note: cleanNote,
        isSeed: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }

    return buildRegionRatingSummary(db, regionSlug, userId, true);
  });
}

export async function searchPlatform(
  query: string,
  regionSlug?: string | null,
  scope: SearchScope = 'all',
  limitOrOptions: number | { page?: number; pageSize?: number; includeSeed?: boolean } = 6,
): Promise<SearchResultsPayload> {
  const includeSeed =
    typeof limitOrOptions === 'object' ? limitOrOptions.includeSeed !== false : true;
  const db = await readDb();
  const visibleRaw = db.reports.filter(
    (r) => r.status !== 'disembunyikan' && (includeSeed || !r.isSeed),
  );
  const visibleReports = visibleRaw.map((r) => toFeedItem(r, db, null));

  let profileCandidates: SearchProfileCandidate[] = [];
  if (scope === 'all' || scope === 'profiles') {
    // Evidence is keyed by stable authorId, never username: a reused or
    // renamed username must not inherit another person's report count.
    const reportCountByAuthor = new Map<string, number>();
    const authoredRegionsByAuthor = new Map<string, Set<string>>();
    for (const report of visibleRaw) {
      reportCountByAuthor.set(report.authorId, (reportCountByAuthor.get(report.authorId) ?? 0) + 1);
      const regions = authoredRegionsByAuthor.get(report.authorId) ?? new Set<string>();
      regions.add(report.regionSlug);
      authoredRegionsByAuthor.set(report.authorId, regions);
    }
    const evidence = (authorId: string) => {
      const keys = [...new Set([authorId, toSupabaseUserUuid(authorId)])];
      return {
        reportCount: keys.reduce((sum, key) => sum + (reportCountByAuthor.get(key) ?? 0), 0),
        authoredRegionSlugs: [
          ...new Set(keys.flatMap((key) => [...(authoredRegionsByAuthor.get(key) ?? [])])),
        ],
      };
    };

    const websiteUsers = await listWebsiteUsersForSearch().catch((error: unknown) => {
      console.error(
        '[search] local website-user lookup failed; continuing with personas/authors',
        error instanceof Error ? error.message : 'unknown error',
      );
      return [];
    });

    profileCandidates = [
      // Registered website users first (richest public profile), then personas,
      // then report/comment authors so seed/community profiles stay findable.
      ...websiteUsers.map((user) => ({
        authorId: user.id,
        username: user.username,
        displayName: user.displayName,
        role: user.role,
        regionHint: user.regionHint,
        initials: user.initials,
        avatarUrl: user.avatarUrl,
        ...evidence(user.id),
      })),
      ...(includeSeed ? DUMMY_PERSONAS : []).map((persona) => ({
        authorId: persona.id,
        username: persona.username,
        displayName: persona.displayName,
        role: persona.role,
        regionHint: persona.regionHint,
        initials: persona.initials,
        avatarUrl: null,
        ...evidence(persona.id),
      })),
      ...visibleRaw.map((report) => ({
        authorId: report.authorId,
        username: report.authorUsername,
        displayName: report.authorDisplayName,
        role: 'user' as const,
        regionHint: getRegionBySlug(report.regionSlug)?.displayName ?? 'Jawa Barat',
        initials: makeInitials(report.authorDisplayName),
        avatarUrl: null,
        ...evidence(report.authorId),
      })),
      ...db.comments
        .filter(
          (comment) =>
            !comment.isHidden &&
            visibleRaw.some((report) => report.id === comment.reportId) &&
            visibleCommentTree(db, comment.reportId).some((c) => c.id === comment.id),
        )
        .map((comment) => ({
          authorId: comment.authorId,
          username: comment.authorUsername,
          displayName: comment.authorDisplayName,
          role: comment.authorRole,
          regionHint: 'Jawa Barat',
          initials: makeInitials(comment.authorDisplayName),
          avatarUrl: null,
          ...evidence(comment.authorId),
        })),
    ];
  }

  return buildSearchPayload(
    visibleReports,
    query,
    regionSlug,
    scope,
    profileCandidates,
    limitOrOptions,
  );
}

export async function getStatistics(
  options?: { includeSeed?: boolean } | boolean,
): Promise<StatisticsPayload> {
  const includeSeed = typeof options === 'boolean' ? options : (options?.includeSeed ?? false);
  const db = await readDb();
  const seedReportsCount = db.reports.filter(
    (r) => r.isSeed && r.status !== 'disembunyikan',
  ).length;
  // Seed/hidden are excluded BEFORE any aggregation or limiting.
  const scopedReports = db.reports
    .filter((r) => r.status !== 'disembunyikan' && (includeSeed || !r.isSeed))
    .map((r) => toFeedItem(r, db, null));
  const scopedRatings = (db.regionRatings ?? []).filter((r) => includeSeed || !r.isSeed);
  return buildStatisticsPayload({ includeSeed, seedReportsCount, scopedReports, scopedRatings });
}

function makeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]?.charAt(0) ?? ''}${parts[1]?.charAt(0) ?? ''}`.toUpperCase();
  }
  return (parts[0] ?? 'WJ').slice(0, 2).toUpperCase();
}

export async function getPublicUserProfile(
  username: string,
  viewerUserId?: string | null,
): Promise<PublicUserProfile | null> {
  const normalized = username.trim().toLowerCase();
  if (!normalized) return null;

  const [db, registeredUser, avatarMap] = await Promise.all([
    readDb(),
    getWebsiteUserByUsername(normalized),
    getWebsiteUsersAvatarMap(),
  ]);
  const dummyPersona = DUMMY_PERSONAS.find((p) => p.username.toLowerCase() === normalized);

  // Content is linked by stable authorId, never by username alone: a
  // renamed account keeps its own reports/comments under the new name,
  // and a new account reusing an old username inherits nothing.
  const visibleReportIds = new Set(
    db.reports.filter((r) => r.status !== 'disembunyikan').map((r) => r.id),
  );
  const visibleReportsRaw = db.reports.filter((r) => r.status !== 'disembunyikan');
  const visibleCommentsRaw = db.comments.filter(
    (c) =>
      !c.isHidden &&
      visibleReportIds.has(c.reportId) &&
      visibleCommentTree(db, c.reportId).some((visible) => visible.id === c.id),
  );

  let targetAuthorIds: Set<string> | null = null;
  if (registeredUser) {
    targetAuthorIds = new Set([registeredUser.id, toSupabaseUserUuid(registeredUser.id)]);
  } else if (dummyPersona) {
    targetAuthorIds = new Set([dummyPersona.id, toSupabaseUserUuid(dummyPersona.id)]);
  } else {
    // Community/seed author without a registered account: start from the
    // username, then drop every authorId that belongs to a registered
    // account under a different (current) username, and keep only the
    // most recent remaining author so two people never merge.
    const usernameReports = visibleReportsRaw.filter(
      (r) => r.authorUsername.toLowerCase() === normalized,
    );
    const usernameComments = visibleCommentsRaw.filter(
      (c) => c.authorUsername.toLowerCase() === normalized,
    );
    const candidateAuthorIds = [
      ...new Set([
        ...usernameReports.map((r) => r.authorId),
        ...usernameComments.map((c) => c.authorId),
      ]),
    ];
    const unregisteredAuthorIds: string[] = [];
    for (const authorId of candidateAuthorIds) {
      const owner = await getPublicWebsiteUserByAuthorId(authorId).catch(() => null);
      if (!owner) unregisteredAuthorIds.push(authorId);
    }
    if (unregisteredAuthorIds.length > 0) {
      const latestByAuthor = new Map<string, number>();
      for (const item of [...usernameReports, ...usernameComments]) {
        if (!unregisteredAuthorIds.includes(item.authorId)) continue;
        const at = Date.parse(item.createdAt);
        if (at > (latestByAuthor.get(item.authorId) ?? 0)) {
          latestByAuthor.set(item.authorId, at);
        }
      }
      const canonicalAuthorId = [...latestByAuthor.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      targetAuthorIds = canonicalAuthorId
        ? new Set([canonicalAuthorId, toSupabaseUserUuid(canonicalAuthorId)])
        : new Set();
    } else {
      targetAuthorIds = new Set();
    }
  }

  const userReportsRaw = visibleReportsRaw
    .filter((r) => targetAuthorIds.has(r.authorId))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const userCommentsRaw = visibleCommentsRaw
    .filter((c) => targetAuthorIds.has(c.authorId))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const firstReport = userReportsRaw[0];
  const firstComment = userCommentsRaw[0];

  if (!registeredUser && !dummyPersona && !firstReport && !firstComment) {
    return null;
  }

  const displayName =
    registeredUser?.displayName ??
    dummyPersona?.displayName ??
    firstReport?.authorDisplayName ??
    firstComment?.authorDisplayName ??
    normalized;

  const role = registeredUser?.role ?? dummyPersona?.role ?? firstComment?.authorRole ?? 'user';

  const regionHint =
    registeredUser?.regionHint ??
    dummyPersona?.regionHint ??
    (firstReport
      ? (getRegionBySlug(firstReport.regionSlug)?.displayName ?? 'Jawa Barat')
      : 'Jawa Barat');

  const reports = userReportsRaw.map((r) => toFeedItem(r, db, viewerUserId, avatarMap));
  const reportById = new Map(db.reports.map((r) => [r.id, r]));

  const comments: PublicProfileCommentItem[] = [];
  for (const comment of userCommentsRaw.slice(0, 30)) {
    const parentReport = reportById.get(comment.reportId);
    if (!parentReport || parentReport.status === 'disembunyikan') continue;
    comments.push({
      id: comment.id,
      reportId: parentReport.id,
      reportTitle: parentReport.title,
      regionSlug: parentReport.regionSlug,
      regionDisplayName:
        getRegionBySlug(parentReport.regionSlug)?.displayName ?? parentReport.regionSlug,
      body: comment.body,
      createdAt: comment.createdAt,
    });
  }

  const totalVotesReceived = reports.reduce((sum, r) => sum + r.voteCount, 0);
  const resolvedReports = reports.filter((r) => r.status === 'selesai').length;
  const activeReports = reports.length - resolvedReports;

  return {
    username: registeredUser?.username ?? dummyPersona?.username ?? normalized,
    displayName,
    initials: registeredUser?.initials ?? dummyPersona?.initials ?? makeInitials(displayName),
    avatarUrl: registeredUser?.avatarUrl ?? null,
    bannerUrl: registeredUser?.bannerUrl ?? null,
    role,
    regionHint,
    provider: registeredUser
      ? registeredUser.provider === 'google'
        ? 'google'
        : 'website'
      : dummyPersona
        ? 'dummy'
        : 'community',
    isVerifiedAccount: Boolean(registeredUser),
    stats: {
      totalReports: reports.length,
      activeReports,
      resolvedReports,
      totalVotesReceived,
      totalComments: userCommentsRaw.length,
    },
    reports,
    comments,
  };
}

export async function listUserNotifications(
  userId: string,
  limit = 25,
): Promise<NotificationsPayload> {
  const [db, avatarMap] = await Promise.all([
    readDb(),
    getWebsiteUsersAvatarMap().catch(() => new Map<string, string | null>()),
  ]);
  const mine = (db.notifications ?? [])
    .filter((n) => n.recipientId === userId)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  return {
    unreadCount: mine.filter((n) => !n.isRead).length,
    items: mine.slice(0, Math.min(50, Math.max(1, limit))).map((entry) => ({
      id: entry.id,
      userId: entry.recipientId,
      type: entry.type,
      actorId: entry.actorId,
      actorName: entry.actorName,
      actorUsername: entry.actorUsername,
      actorAvatarUrl:
        avatarMap.get(entry.actorId) ?? avatarMap.get(toSupabaseUserUuid(entry.actorId)) ?? null,
      reportId: entry.reportId,
      reportTitle: entry.reportTitle,
      commentId: entry.commentId,
      messagePreview: entry.messagePreview,
      regionSlug: entry.regionSlug ?? null,
      regionDisplayName: entry.regionDisplayName ?? null,
      isRead: entry.isRead,
      readAt: entry.readAt,
      createdAt: entry.createdAt,
    })),
  };
}

export async function markUserNotificationsRead(
  userId: string,
  notificationId?: string | null,
): Promise<{ updatedCount: number; unreadCount: number }> {
  return mutateDb((db) => {
    const list = db.notifications ?? [];
    let updatedCount = 0;
    const nowIso = new Date().toISOString();

    for (const item of list) {
      if (item.recipientId !== userId || item.isRead) continue;
      if (!notificationId || item.id === notificationId) {
        item.isRead = true;
        item.readAt = nowIso;
        updatedCount += 1;
      }
    }

    const unreadCount = list.filter((n) => n.recipientId === userId && !n.isRead).length;
    return { updatedCount, unreadCount };
  });
}

export async function getFollowedRegions(userId: string): Promise<string[]> {
  const db = await readDb();
  return (db.regionFollows ?? []).filter((f) => f.userId === userId).map((f) => f.regionSlug);
}

export async function setFollowedRegions(userId: string, regionSlugs: string[]): Promise<string[]> {
  const valid = [...new Set(regionSlugs)].filter((slug) => getRegionBySlug(slug));
  return mutateDb((db) => {
    const others = (db.regionFollows ?? []).filter((f) => f.userId !== userId);
    const nowIso = new Date().toISOString();
    db.regionFollows = [
      ...others,
      ...valid.map((regionSlug) => ({ userId, regionSlug, createdAt: nowIso })),
    ];
    return valid;
  });
}
