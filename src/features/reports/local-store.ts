import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ActiveSession } from '@/lib/auth-session';
import { getWebsiteUserByUsername, getWebsiteUsersAvatarMap } from '@/lib/auth-users-store';
import { getLocalDataDir } from '@/lib/storage-dir';
import {
  FACILITY_CATEGORIES,
  WEST_JAVA_REGIONS,
  calculateUrgencyScore,
  type CategorySlug,
  type ReportStatus,
} from '@/lib/constants';
import { DUMMY_PERSONAS, isModeratorRole } from '@/lib/dummy-personas-utils';
import { getCategoryBySlug, getRegionBySlug } from '@/lib/format';
import {
  isAllowedReportMediaUrl,
  sanitizeBlurDataUrl,
  sanitizePlainText,
} from '@/lib/security/input-sanitizer';
import type { ContentReportState, ContentReportTarget, PhotoKind } from '@/lib/supabase/types';
import {
  AUTO_VERIFY_PHOTO_VOTES,
  AUTO_VERIFY_TEXT_VOTES,
  MAX_COMMENTS_PER_HOUR,
  MAX_REPORTS_PER_HOUR,
  RepositoryError,
  detectSensitiveOrSpamReason,
  validateReportContentEdit,
} from './shared';
import type {
  CategoryStatsItem,
  ContentFlagItem,
  FeedQueryParams,
  FeedQueryResult,
  NotificationItem,
  NotificationType,
  NotificationsPayload,
  PublicProfileCommentItem,
  PublicUserProfile,
  RegionRatingSummary,
  RegionStatsItem,
  ReportCommentItem,
  ReportContent,
  ReportDetailItem,
  ReportFeedItem,
  ReportPhotoItem,
  SearchResultsPayload,
  StatisticsPayload,
  StatusBreakdown,
  StatusHistoryItem,
  TrendPoint,
  UpdateReportContentInput,
  VoteValue,
} from './types';

const NOTIFICATION_UPVOTE_COOLDOWN_MS = 15 * 60 * 1000;
const NOTIFICATION_COMMENT_COOLDOWN_MS = 45 * 1000;
const NOTIFICATION_MAX_PER_HOUR = 25;
const NOTIFICATION_MAX_PER_USER = 50;

const STORE_VERSION = 4;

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
  resolvedAt: string | null;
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

let writeQueue: Promise<unknown> = Promise.resolve();

async function readDb(): Promise<LocalDbSchema> {
  const filePath = getStorePath();
  try {
    const raw = await fs.readFile(/*turbopackIgnore: true*/ filePath, 'utf8');
    const parsed = JSON.parse(raw) as LocalDbSchema;
    if (Array.isArray(parsed.reports)) {
      const currentVersion = parsed.version ?? 1;
      if (currentVersion < STORE_VERSION) {
        const seedTemplate = buildInitialSeedDb();
        parsed.photos = Array.isArray(parsed.photos) ? parsed.photos : [];
        parsed.votes = Array.isArray(parsed.votes) ? parsed.votes : [];
        parsed.comments = Array.isArray(parsed.comments) ? parsed.comments : [];
        parsed.statusHistory = Array.isArray(parsed.statusHistory) ? parsed.statusHistory : [];
        parsed.flags = Array.isArray(parsed.flags) ? parsed.flags : [];
        parsed.regionRatings = Array.isArray(parsed.regionRatings) ? parsed.regionRatings : [];

        if (currentVersion < 3) {
          const existingReportIds = new Set(parsed.reports.map((r) => r.id));
          for (const sr of seedTemplate.reports) {
            if (!existingReportIds.has(sr.id)) {
              parsed.reports.push(sr);
              existingReportIds.add(sr.id);
            }
          }

          const existingPhotoIds = new Set(parsed.photos.map((p) => p.id));
          for (const sp of seedTemplate.photos) {
            if (!existingPhotoIds.has(sp.id)) {
              parsed.photos.push(sp);
              existingPhotoIds.add(sp.id);
            }
          }

          const existingVoteKeys = new Set(parsed.votes.map((v) => `${v.reportId}::${v.userId}`));
          for (const sv of seedTemplate.votes) {
            const key = `${sv.reportId}::${sv.userId}`;
            if (!existingVoteKeys.has(key)) {
              parsed.votes.push(sv);
              existingVoteKeys.add(key);
            }
          }

          const existingCommentIds = new Set(parsed.comments.map((c) => c.id));
          for (const sc of seedTemplate.comments) {
            if (!existingCommentIds.has(sc.id)) {
              parsed.comments.push(sc);
              existingCommentIds.add(sc.id);
            }
          }

          const existingHistoryIds = new Set(parsed.statusHistory.map((h) => h.id));
          for (const sh of seedTemplate.statusHistory) {
            if (!existingHistoryIds.has(sh.id)) {
              parsed.statusHistory.push(sh);
              existingHistoryIds.add(sh.id);
            }
          }
        }

        // v3 -> v4: ensure every vote has explicit value (1 | -1) and seed regionRatings exist
        parsed.votes = parsed.votes.map((v) => ({
          ...v,
          value: v.value === -1 ? -1 : 1,
        }));

        const existingRatingKeys = new Set(
          parsed.regionRatings.map((r) => `${r.regionSlug}::${r.userId}`),
        );
        for (const sr of seedTemplate.regionRatings) {
          const key = `${sr.regionSlug}::${sr.userId}`;
          if (!existingRatingKeys.has(key)) {
            parsed.regionRatings.push(sr);
            existingRatingKeys.add(key);
          }
        }

        parsed.version = STORE_VERSION;
        parsed.notifications = Array.isArray(parsed.notifications) ? parsed.notifications : [];
        parsed.regionFollows = Array.isArray(parsed.regionFollows) ? parsed.regionFollows : [];
        await fs.writeFile(
          /*turbopackIgnore: true*/ filePath,
          JSON.stringify(parsed, null, 2),
          'utf8',
        );
      } else {
        parsed.regionRatings = Array.isArray(parsed.regionRatings) ? parsed.regionRatings : [];
        parsed.notifications = Array.isArray(parsed.notifications) ? parsed.notifications : [];
        parsed.regionFollows = Array.isArray(parsed.regionFollows) ? parsed.regionFollows : [];
      }
      return parsed;
    }
  } catch {
    // Initialize fresh seed DB on first run
  }
  const initial = buildInitialSeedDb();
  await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(filePath), { recursive: true });
  await fs.writeFile(/*turbopackIgnore: true*/ filePath, JSON.stringify(initial, null, 2), 'utf8');
  return initial;
}

async function writeFileAtomically(filePath: string, payload: string): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(/*turbopackIgnore: true*/ dir, { recursive: true });
  const tempPath = `${filePath}.${randomUUID()}.tmp`;
  await fs.writeFile(/*turbopackIgnore: true*/ tempPath, payload, 'utf8');
  await fs.rename(/*turbopackIgnore: true*/ tempPath, filePath);
}

async function mutateDb<T>(mutator: (db: LocalDbSchema) => T | Promise<T>): Promise<T> {
  const run = writeQueue.then(async () => {
    const db = await readDb();
    const result = await mutator(db);
    const filePath = getStorePath();
    await writeFileAtomically(filePath, JSON.stringify(db, null, 2));
    return result;
  });
  writeQueue = run.catch(() => {});
  return run;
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
  const voteCount = computeNetVoteScore(reportVotes);
  const viewerVoteRecord = viewerUserId
    ? reportVotes.find((v) => v.userId === viewerUserId)
    : undefined;
  const viewerVote: VoteValue = viewerVoteRecord ? getVoteValue(viewerVoteRecord) : 0;

  const visibleComments = db.comments.filter((c) => c.reportId === report.id && !c.isHidden);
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
    districtName: report.districtName,
    locationLabel: report.locationLabel,
    isSeed: report.isSeed,
    createdAt: report.createdAt,
    updatedAt: report.updatedAt,
    resolvedAt: report.resolvedAt,
    voteCount,
    commentCount: visibleComments.length,
    hasPhoto: reportPhotos.length > 0,
    primaryPhoto,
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

  const normalizedQuery = query?.trim().toLowerCase() ?? '';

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
      if (normalizedQuery) {
        const region = getRegionBySlug(report.regionSlug);
        const category = getCategoryBySlug(report.categorySlug);
        const haystack = [
          report.title,
          report.body,
          report.districtName ?? '',
          report.locationLabel ?? '',
          region?.displayName ?? '',
          category?.name ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(normalizedQuery)) return false;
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
    .filter((w) => w.length >= 4);

  const candidates = db.reports
    .filter(
      (r) =>
        r.status !== 'disembunyikan' &&
        r.status !== 'selesai' &&
        r.regionSlug === params.regionSlug &&
        r.categorySlug === params.categorySlug,
    )
    .map((r) => {
      const item = toFeedItem(r, db, null);
      const text = `${r.title} ${r.locationLabel ?? ''}`.toLowerCase();
      const overlap = keywords.reduce((sum, kw) => sum + (text.includes(kw) ? 1 : 0), 0);
      return { item, overlap };
    })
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
  const comments = db.comments
    .filter((c) => c.reportId === id && (includeHiddenForMod || !c.isHidden))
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

export async function updateReportContent(input: UpdateReportContentInput): Promise<ReportContent> {
  const content = validateReportContentEdit(input);
  return mutateDb((db) => {
    const report = db.reports.find(
      (item) => item.id === input.reportId && item.authorId === input.actorId,
    );
    if (!report || report.status === 'disembunyikan') {
      throw new RepositoryError('Laporan tidak ditemukan.', 404);
    }
    if (report.isSeed || report.status !== 'baru' || report.updatedAt !== input.expectedUpdatedAt) {
      throw new RepositoryError('Laporan telah berubah atau tidak dapat diedit.', 409);
    }

    // Use a distinct revision even when a report is edited within the same millisecond.
    const updatedAt = new Date(
      Math.max(Date.now(), Date.parse(report.updatedAt) + 1),
    ).toISOString();
    Object.assign(report, content, { updatedAt });
    return { ...content, updatedAt };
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
  const title = sanitizePlainText(input.title, 160);
  const body = sanitizePlainText(input.body, 4000);
  const districtName = input.districtName
    ? sanitizePlainText(input.districtName, 80) || null
    : null;
  const locationLabel = input.locationLabel
    ? sanitizePlainText(input.locationLabel, 140) || null
    : null;

  if (title.length < 8 || title.length > 160) {
    throw new RepositoryError('Judul laporan harus antara 8 hingga 160 karakter.', 400);
  }
  if (body.length < 15 || body.length > 4000) {
    throw new RepositoryError('Deskripsi laporan harus antara 15 hingga 4000 karakter.', 400);
  }
  if (!getRegionBySlug(input.regionSlug)) {
    throw new RepositoryError('Wilayah kabupaten/kota Jawa Barat tidak valid.', 400);
  }
  if (!getCategoryBySlug(input.categorySlug)) {
    throw new RepositoryError('Kategori fasilitas tidak valid.', 400);
  }
  if (districtName && districtName.length > 80) {
    throw new RepositoryError('Nama kecamatan terlalu panjang (maks. 80 karakter).', 400);
  }
  if (locationLabel && locationLabel.length > 140) {
    throw new RepositoryError('Label lokasi kasar terlalu panjang (maks. 140 karakter).', 400);
  }
  if (input.photos && input.photos.length > 3) {
    throw new RepositoryError('Maksimal 3 foto awal per laporan.', 400);
  }

  const sanitizedPhotos = (input.photos ?? []).map((photo) => {
    if (!isAllowedReportMediaUrl(photo.storagePath) || !isAllowedReportMediaUrl(photo.thumbPath)) {
      throw new RepositoryError(
        'Tautan foto tidak valid atau tidak melalui jalur unggah resmi.',
        400,
      );
    }
    return {
      storagePath: photo.storagePath,
      thumbPath: photo.thumbPath,
      blurDataUrl: sanitizeBlurDataUrl(photo.blurDataUrl),
      kind: 'awal' as const,
    };
  });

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
    const newReport: StoredReport = {
      id,
      authorId: input.author.userId,
      authorUsername: input.author.username,
      authorDisplayName: input.author.displayName,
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
  if (!report || report.status !== 'baru') return false;
  if (report.title.trim().length < 12 || report.body.trim().length < 25) return false;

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

  const netVotes = computeNetVoteScore(db.votes.filter((v) => v.reportId === report.id));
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
    const voteCount = computeNetVoteScore(db.votes.filter((v) => v.reportId === reportId));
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
  const body = sanitizePlainText(input.body, 1500);
  if (body.length < 2 || body.length > 1500) {
    throw new RepositoryError('Komentar harus antara 2 hingga 1500 karakter.', 400);
  }

  return mutateDb((db) => {
    const report = db.reports.find((r) => r.id === input.reportId && r.status !== 'disembunyikan');
    if (!report) {
      throw new RepositoryError('Laporan tidak ditemukan.', 404);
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
      authorUsername: input.author.username,
      authorDisplayName: input.author.displayName,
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
    );
  }

  const note = input.note ? sanitizePlainText(input.note, 500) || null : null;
  if (input.toStatus === 'disembunyikan' && (!note || note.length < 5)) {
    throw new RepositoryError(
      'Alasan penyembunyian wajib diisi (min. 5 karakter) untuk jejak audit moderasi.',
      400,
    );
  }

  let validatedProofPhoto: {
    storagePath: string;
    thumbPath: string;
    blurDataUrl?: string;
  } | null = null;
  if (input.proofPhoto) {
    if (
      !isAllowedReportMediaUrl(input.proofPhoto.storagePath) ||
      !isAllowedReportMediaUrl(input.proofPhoto.thumbPath)
    ) {
      throw new RepositoryError('Tautan foto bukti tidak valid.', 400);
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
      throw new RepositoryError('Laporan tidak ditemukan.', 404);
    }

    const existingProof = db.photos.some(
      (p) => p.reportId === report.id && p.kind === 'bukti_selesai',
    );
    if (input.toStatus === 'selesai' && !input.proofPhoto && !existingProof) {
      throw new RepositoryError('Status Selesai wajib disertai unggahan foto bukti sesudah.', 400);
    }

    const nowIso = new Date().toISOString();
    const fromStatus = report.status;
    report.status = input.toStatus;
    report.updatedAt = nowIso;
    report.resolvedAt = input.toStatus === 'selesai' ? nowIso : null;

    if (validatedProofPhoto) {
      db.photos.push({
        id: randomUUID(),
        reportId: report.id,
        storagePath: validatedProofPhoto.storagePath,
        thumbPath: validatedProofPhoto.thumbPath,
        blurDataUrl: validatedProofPhoto.blurDataUrl,
        kind: 'bukti_selesai',
        uploaderId: input.actor.userId,
        createdAt: nowIso,
      });
    }

    db.statusHistory.push({
      id: randomUUID(),
      reportId: report.id,
      fromStatus,
      toStatus: input.toStatus,
      actorId: input.actor.userId,
      actorName: input.actor.displayName,
      note,
      createdAt: nowIso,
    });

    const base = toFeedItem(report, db, input.actor.userId);
    return {
      ...base,
      photos: db.photos.filter((p) => p.reportId === report.id),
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
}): Promise<ReportCommentItem> {
  if (!isModeratorRole(input.actor.role)) {
    throw new RepositoryError(
      'Hanya moderator atau admin yang dapat menyembunyikan komentar.',
      403,
    );
  }
  const reason = input.reason.trim();
  if (reason.length < 5) {
    throw new RepositoryError('Alasan penyembunyian komentar minimal 5 karakter.', 400);
  }

  return mutateDb((db) => {
    const comment = db.comments.find((c) => c.id === input.commentId);
    if (!comment) {
      throw new RepositoryError('Komentar tidak ditemukan.', 404);
    }
    comment.isHidden = true;
    comment.hiddenReason = reason;
    comment.hiddenBy = input.actor.userId;
    comment.hiddenAt = new Date().toISOString();
    return comment;
  });
}

export async function createContentFlag(input: {
  reporter: ActiveSession;
  targetType: ContentReportTarget;
  targetId: string;
  reason: string;
}): Promise<ContentFlagItem> {
  const reason = input.reason.trim();
  if (reason.length < 5 || reason.length > 500) {
    throw new RepositoryError('Alasan aduan konten harus antara 5 hingga 500 karakter.', 400);
  }

  return mutateDb((db) => {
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

    const flag: StoredFlag = {
      id: randomUUID(),
      reporterId: input.reporter.userId,
      reporterName: input.reporter.displayName,
      targetType: input.targetType,
      targetId: input.targetId,
      reason,
      state: 'open',
      reviewedBy: null,
      reviewedAt: null,
      createdAt: new Date().toISOString(),
    };
    db.flags.unshift(flag);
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
}): Promise<ContentFlagItem> {
  if (!isModeratorRole(input.actor.role)) {
    throw new RepositoryError('Hanya moderator atau admin yang dapat meninjau aduan.', 403);
  }

  return mutateDb((db) => {
    const flag = db.flags.find((f) => f.id === input.flagId);
    if (!flag) {
      throw new RepositoryError('Data aduan tidak ditemukan.', 404);
    }
    flag.state = input.state;
    flag.reviewedBy = input.actor.userId;
    flag.reviewedAt = new Date().toISOString();
    return toFlagItem(flag, db);
  });
}

function computeMedian(values: number[]): number | null {
  if (values.length < 5) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    const left = sorted[mid - 1] ?? 0;
    const right = sorted[mid] ?? 0;
    return Number(((left + right) / 2).toFixed(1));
  }
  return Number((sorted[mid] ?? 0).toFixed(1));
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
  const cleanNote = note?.trim() ? note.trim().slice(0, 300) : null;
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
): Promise<SearchResultsPayload> {
  const db = await readDb();
  const normalizedQuery = query.trim().toLowerCase();
  const scopedRegionSlug =
    regionSlug && regionSlug !== 'all' && getRegionBySlug(regionSlug) ? regionSlug : null;

  const visibleReports = db.reports.filter((r) => r.status !== 'disembunyikan');

  // Regions matching query
  const regions = normalizedQuery
    ? WEST_JAVA_REGIONS.filter((reg) => {
        const haystack = `${reg.name} ${reg.displayName} ${reg.slug}`.toLowerCase();
        return haystack.includes(normalizedQuery);
      })
        .map((reg) => ({
          slug: reg.slug,
          displayName: reg.displayName,
          type: reg.type,
          activeReports: visibleReports.filter(
            (r) => r.regionSlug === reg.slug && r.status !== 'selesai',
          ).length,
        }))
        .sort(
          (a, b) => b.activeReports - a.activeReports || a.displayName.localeCompare(b.displayName),
        )
        .slice(0, 6)
    : [];

  // Categories matching query
  const regionScopedReports = scopedRegionSlug
    ? visibleReports.filter((r) => r.regionSlug === scopedRegionSlug)
    : visibleReports;

  const categories = normalizedQuery
    ? FACILITY_CATEGORIES.filter((cat) => {
        const haystack = `${cat.name} ${cat.slug} ${cat.examples}`.toLowerCase();
        return haystack.includes(normalizedQuery);
      })
        .map((cat) => ({
          slug: cat.slug,
          name: cat.name,
          count: regionScopedReports.filter((r) => r.categorySlug === cat.slug).length,
        }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5)
    : [];

  // Reports matching query (scoped by region if provided)
  const matchingReports = normalizedQuery
    ? regionScopedReports
        .filter((r) => {
          const reg = getRegionBySlug(r.regionSlug);
          const cat = getCategoryBySlug(r.categorySlug);
          const haystack = [
            r.title,
            r.body,
            r.districtName ?? '',
            r.locationLabel ?? '',
            reg?.displayName ?? '',
            cat?.name ?? '',
          ]
            .join(' ')
            .toLowerCase();
          return haystack.includes(normalizedQuery);
        })
        .map((r) => {
          const item = toFeedItem(r, db, null);
          return {
            id: item.id,
            title: item.title,
            regionSlug: item.regionSlug,
            regionDisplayName: item.regionDisplayName,
            categorySlug: item.categorySlug,
            status: item.status,
            voteCount: item.voteCount,
            thumbPath: item.primaryPhoto?.thumbPath ?? null,
            createdAt: item.createdAt,
          };
        })
        .sort(
          (a, b) => b.voteCount - a.voteCount || Date.parse(b.createdAt) - Date.parse(a.createdAt),
        )
        .slice(0, 6)
        .map((entry) => ({
          id: entry.id,
          title: entry.title,
          regionSlug: entry.regionSlug,
          regionDisplayName: entry.regionDisplayName,
          categorySlug: entry.categorySlug,
          status: entry.status,
          voteCount: entry.voteCount,
          thumbPath: entry.thumbPath,
        }))
    : [];

  return {
    query: query.trim(),
    regionSlug: scopedRegionSlug,
    regions,
    categories,
    reports: matchingReports,
  };
}

export async function getStatistics(
  options?: { includeSeed?: boolean } | boolean,
): Promise<StatisticsPayload> {
  const includeSeed = typeof options === 'boolean' ? options : (options?.includeSeed ?? false);
  const db = await readDb();
  const now = Date.now();
  const ms30d = 30 * 86400 * 1000;

  const seedReportsCount = db.reports.filter(
    (r) => r.isSeed && r.status !== 'disembunyikan',
  ).length;

  const scopedReports = db.reports
    .filter((r) => r.status !== 'disembunyikan' && (includeSeed || !r.isSeed))
    .map((r) => toFeedItem(r, db, null));

  const scopedRatings = (db.regionRatings ?? []).filter((r) => (includeSeed ? true : !r.isSeed));

  const statusBreakdown: StatusBreakdown = {
    baru: scopedReports.filter((r) => r.status === 'baru').length,
    ditinjau: scopedReports.filter((r) => r.status === 'terverifikasi').length,
    diproses: scopedReports.filter((r) => r.status === 'ditangani').length,
    selesai: scopedReports.filter((r) => r.status === 'selesai').length,
  };

  // Build 27 West Java regional indicators (LEFT JOIN semantics)
  const rawRegions: Omit<RegionStatsItem, 'normalizedUrgency'>[] = WEST_JAVA_REGIONS.map((reg) => {
    const inRegion = scopedReports.filter((r) => r.regionSlug === reg.slug);
    const active = inRegion.filter((r) => r.status !== 'selesai');
    const resolved = inRegion.filter((r) => r.status === 'selesai');

    const regionRatings = scopedRatings.filter((r) => r.regionSlug === reg.slug);
    const ratingCount = regionRatings.length;
    const ratingAvg =
      ratingCount > 0
        ? Number((regionRatings.reduce((sum, r) => sum + r.score, 0) / ratingCount).toFixed(1))
        : null;

    const catCounts = new Map<CategorySlug, number>();
    for (const r of active) {
      catCounts.set(r.categorySlug, (catCounts.get(r.categorySlug) ?? 0) + 1);
    }
    let dominantSlug: CategorySlug | null = null;
    let dominantMax = 0;
    for (const [slug, count] of catCounts.entries()) {
      if (count > dominantMax) {
        dominantMax = count;
        dominantSlug = slug;
      }
    }

    const resolutionDurations = resolved
      .filter((r) => r.resolvedAt)
      .map((r) =>
        Math.max(0, (Date.parse(r.resolvedAt as string) - Date.parse(r.createdAt)) / 86400000),
      );

    const avgActiveUrgency =
      active.length > 0 ? active.reduce((sum, r) => sum + r.urgencyScore, 0) / active.length : 0;

    const reportsLast30d = inRegion.filter((r) => now - Date.parse(r.createdAt) <= ms30d).length;
    const reportsPrev30d = inRegion.filter((r) => {
      const age = now - Date.parse(r.createdAt);
      return age > ms30d && age <= ms30d * 2;
    }).length;

    return {
      regionSlug: reg.slug,
      regionName: reg.name,
      regionDisplayName: reg.displayName,
      regionType: reg.type,
      tileX: reg.tileX,
      tileY: reg.tileY,
      totalReports: inRegion.length,
      activeReports: active.length,
      resolvedReports: resolved.length,
      resolvedPct:
        inRegion.length === 0
          ? null
          : Number(((resolved.length / inRegion.length) * 100).toFixed(1)),
      avgActiveUrgency: Number(avgActiveUrgency.toFixed(2)),
      dominantCategorySlug: dominantSlug,
      dominantCategoryName: dominantSlug ? (getCategoryBySlug(dominantSlug)?.name ?? null) : null,
      reportsLast30d,
      reportsPrev30d,
      medianResolutionDays: computeMedian(resolutionDurations),
      ratingAvg,
      ratingCount,
    };
  });

  // Safe urgency normalization across active regions (guard max === min to avoid NaN)
  const activeUrgencies = rawRegions
    .filter((r) => r.activeReports > 0)
    .map((r) => r.avgActiveUrgency);
  const minU = activeUrgencies.length > 0 ? Math.min(...activeUrgencies) : 0;
  const maxU = activeUrgencies.length > 0 ? Math.max(...activeUrgencies) : 0;

  const regions: RegionStatsItem[] = rawRegions.map((r) => {
    let normalizedUrgency = 0;
    if (r.activeReports > 0) {
      normalizedUrgency =
        maxU === minU
          ? 0.65
          : Math.max(0.15, Math.min(1, (r.avgActiveUrgency - minU) / (maxU - minU)));
    }
    return { ...r, normalizedUrgency: Number(normalizedUrgency.toFixed(3)) };
  });

  // 9 Categories distribution
  const categories: CategoryStatsItem[] = FACILITY_CATEGORIES.map((cat) => {
    const inCat = scopedReports.filter((r) => r.categorySlug === cat.slug);
    const activeCount = inCat.filter((r) => r.status !== 'selesai').length;
    const resolvedCount = inCat.filter((r) => r.status === 'selesai').length;
    return {
      slug: cat.slug,
      name: cat.name,
      totalReports: inCat.length,
      activeReports: activeCount,
      resolvedReports: resolvedCount,
    };
  });

  // 30-day trend (10 buckets of 3 days for crisp visual readability)
  const trend30d: TrendPoint[] = [];
  for (let i = 9; i >= 0; i--) {
    const bucketEnd = now - i * 3 * 86400 * 1000;
    const bucketStart = bucketEnd - 3 * 86400 * 1000;
    const d = new Date(bucketEnd);
    const label = `${d.getDate()}/${d.getMonth() + 1}`;
    const count = scopedReports.filter((r) => {
      const ts = Date.parse(r.createdAt);
      return ts > bucketStart && ts <= bucketEnd;
    }).length;
    trend30d.push({
      date: d.toISOString().slice(0, 10),
      label,
      count,
    });
  }

  const totalReports = scopedReports.length;
  const activeReports = scopedReports.filter((r) => r.status !== 'selesai').length;
  const resolvedReports = scopedReports.filter((r) => r.status === 'selesai').length;
  const regionsWithData = regions.filter((r) => r.totalReports > 0).length;

  const totalProvinceRatings = scopedRatings.length;
  const averageProvinceRating =
    totalProvinceRatings > 0
      ? Number(
          (scopedRatings.reduce((sum, r) => sum + r.score, 0) / totalProvinceRatings).toFixed(1),
        )
      : null;

  return {
    includeSeed,
    summary: {
      totalReports,
      activeReports,
      resolvedReports,
      resolvedPct:
        totalReports === 0 ? null : Number(((resolvedReports / totalReports) * 100).toFixed(1)),
      seedReportsCount,
      regionsWithData,
      totalRegions: WEST_JAVA_REGIONS.length,
    },
    statusBreakdown,
    averageProvinceRating,
    totalProvinceRatings,
    regions,
    categories,
    trend30d,
  };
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

  const userReportsRaw = db.reports
    .filter((r) => r.authorUsername.toLowerCase() === normalized && r.status !== 'disembunyikan')
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const userCommentsRaw = db.comments
    .filter((c) => c.authorUsername.toLowerCase() === normalized && !c.isHidden)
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
      totalComments: comments.length,
    },
    reports,
    comments,
  };
}

export async function listUserNotifications(
  userId: string,
  limit = 25,
): Promise<NotificationsPayload> {
  const db = await readDb();
  const mine = (db.notifications ?? [])
    .filter((n) => n.recipientId === userId)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  return {
    unreadCount: mine.filter((n) => !n.isRead).length,
    items: mine.slice(0, Math.min(50, Math.max(1, limit))).map((entry) => ({
      id: entry.id,
      type: entry.type,
      actorId: entry.actorId,
      actorName: entry.actorName,
      actorUsername: entry.actorUsername,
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
