import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ActiveSession } from '@/lib/auth-session';
import {
  FACILITY_CATEGORIES,
  WEST_JAVA_REGIONS,
  calculateUrgencyScore,
  type CategorySlug,
  type ReportStatus,
} from '@/lib/constants';
import { isModeratorRole } from '@/lib/dummy-personas-utils';
import { getCategoryBySlug, getRegionBySlug } from '@/lib/format';
import type { ContentReportState, ContentReportTarget, PhotoKind } from '@/lib/supabase/types';
import type {
  CategoryStatsItem,
  ContentFlagItem,
  FeedQueryParams,
  FeedQueryResult,
  RegionStatsItem,
  ReportCommentItem,
  ReportDetailItem,
  ReportFeedItem,
  ReportPhotoItem,
  StatisticsPayload,
  StatusHistoryItem,
  TrendPoint,
} from './types';

export const MAX_REPORTS_PER_HOUR = 5;
export const MAX_COMMENTS_PER_HOUR = 15;

export class RepositoryError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = 'RepositoryError';
  }
}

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
  createdAt: string;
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

interface LocalDbSchema {
  version: number;
  reports: StoredReport[];
  photos: StoredPhoto[];
  votes: StoredVote[];
  comments: ReportCommentItem[];
  statusHistory: StatusHistoryItem[];
  flags: StoredFlag[];
}

function getStorePath(): string {
  if (process.env.KFJ_LOCAL_STORE_PATH) {
    return path.resolve(process.env.KFJ_LOCAL_STORE_PATH);
  }
  return path.resolve(process.cwd(), '.local-dev', 'store.json');
}

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86400 * 1000).toISOString();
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
  ];

  // Honest seed votes (explicitly tied to seed users)
  const votes: StoredVote[] = [
    { reportId: 'seed-bandung-jalan-1', userId: 'dummy-warga-1', createdAt: daysAgo(3) },
    { reportId: 'seed-bandung-jalan-1', userId: 'dummy-warga-2', createdAt: daysAgo(2) },
    { reportId: 'seed-bandung-jalan-1', userId: 'seed-voter-3', createdAt: daysAgo(2) },
    { reportId: 'seed-bandung-jalan-1', userId: 'seed-voter-4', createdAt: daysAgo(1) },
    { reportId: 'seed-bekasi-lampu-2', userId: 'dummy-warga-2', createdAt: daysAgo(6) },
    { reportId: 'seed-bekasi-lampu-2', userId: 'seed-voter-3', createdAt: daysAgo(5) },
    { reportId: 'seed-kab-bandung-drainase-3', userId: 'dummy-warga-1', createdAt: hoursAgo(12) },
    { reportId: 'seed-garut-air-5', userId: 'seed-voter-3', createdAt: daysAgo(3) },
    { reportId: 'seed-bogor-halte-4', userId: 'dummy-warga-2', createdAt: daysAgo(13) },
  ];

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
      id: 'seed-hist-5',
      reportId: 'seed-bogor-halte-4',
      fromStatus: 'ditangani',
      toStatus: 'selesai',
      actorId: 'dummy-mod-1',
      actorName: 'Moderator Jabar',
      note: 'Atap halte sudah ditambal dan bangku diganti (klaim komunitas contoh).',
      createdAt: daysAgo(2),
    },
  ];

  const photos: StoredPhoto[] = [
    {
      id: 'seed-photo-1',
      reportId: 'seed-bandung-jalan-1',
      storagePath: '/examples/bandung-pothole.webp',
      thumbPath: '/examples/bandung-pothole-thumb.webp',
      blurDataUrl:
        'data:image/webp;base64,UklGRkIAAABXRUJQVlA4IDYAAACQAQCdASoQAAkABIByJYwAAWn4eAAA/s9zXaj17r7tOuJ/f7AQ0FkM6MqJG7tT3SVK9EDgAAA=',
      kind: 'awal',
      uploaderId: 'dummy-warga-1',
      createdAt: daysAgo(3),
    },
    {
      id: 'seed-photo-2',
      reportId: 'seed-bekasi-lampu-2',
      storagePath: '/examples/bekasi-pju.webp',
      thumbPath: '/examples/bekasi-pju-thumb.webp',
      blurDataUrl:
        'data:image/webp;base64,UklGRj4AAABXRUJQVlA4IDIAAADQAQCdASoQAAkABIByJYwCdAEJJo0CAAD+h2ZfvzKPerIV8iP9I9tUtIjzyx4vQ6qAAA==',
      kind: 'awal',
      uploaderId: 'dummy-warga-2',
      createdAt: daysAgo(6),
    },
    {
      id: 'seed-photo-3',
      reportId: 'seed-kab-bandung-drainase-3',
      storagePath: '/examples/kab-bandung-drain.webp',
      thumbPath: '/examples/kab-bandung-drain-thumb.webp',
      blurDataUrl:
        'data:image/webp;base64,UklGRkgAAABXRUJQVlA4IDwAAADwAQCdASoQAAkABIByJYwAAxbkqKTUHwAAziQuQqvdpzlOSWs6ZSDPeyzdCY4kZRUUnN6t5oZl2WAAAAA=',
      kind: 'awal',
      uploaderId: 'dummy-warga-1',
      createdAt: hoursAgo(14),
    },
    {
      id: 'seed-photo-4a',
      reportId: 'seed-bogor-halte-4',
      storagePath: '/examples/bogor-halte-before.webp',
      thumbPath: '/examples/bogor-halte-before-thumb.webp',
      blurDataUrl:
        'data:image/webp;base64,UklGRkQAAABXRUJQVlA4IDgAAACQAQCdASoQAAkABIByJYwC7ABNDAAA/oblGcEMMiH36NxbF7eCbWgseN6cRoQ0RcedOwSzAQZkAA==',
      kind: 'awal',
      uploaderId: 'dummy-warga-2',
      createdAt: daysAgo(14),
    },
    {
      id: 'seed-photo-4b',
      reportId: 'seed-bogor-halte-4',
      storagePath: '/examples/bogor-halte-after.webp',
      thumbPath: '/examples/bogor-halte-after-thumb.webp',
      blurDataUrl:
        'data:image/webp;base64,UklGRkIAAABXRUJQVlA4IDYAAACwAQCdASoQAAkABIByJQBdgB075kJgAP7p6j1Q97UbdZBWDXiXnKNIZFogmT5ReJqd4yn0AAA=',
      kind: 'bukti_selesai',
      uploaderId: 'dummy-mod-1',
      createdAt: daysAgo(2),
    },
    {
      id: 'seed-photo-5',
      reportId: 'seed-garut-air-5',
      storagePath: '/examples/garut-water-pipe.webp',
      thumbPath: '/examples/garut-water-pipe-thumb.webp',
      blurDataUrl:
        'data:image/webp;base64,UklGRkgAAABXRUJQVlA4IDwAAACwAQCdASoQAAkABIByJZQC7ACovVsAAP6jeBI2O/CBpSlHUWXxLs8QCLYnVeLsjbSTPYxLi5HGJbEeAAA=',
      kind: 'awal',
      uploaderId: 'dummy-warga-1',
      createdAt: daysAgo(4),
    },
    {
      id: 'seed-photo-6',
      reportId: 'seed-depok-sampah-6',
      storagePath: '/examples/depok-trash.webp',
      thumbPath: '/examples/depok-trash-thumb.webp',
      blurDataUrl:
        'data:image/webp;base64,UklGRkwAAABXRUJQVlA4IEAAAADQAQCdASoQAAkABIByJQBdgCP/91l7UADOPdqO8EaXuAyT3i6HZkGC8pr1+rPK0F38XLrC5nGewdBZWFrKMAAA',
      kind: 'awal',
      uploaderId: 'dummy-warga-2',
      createdAt: hoursAgo(26),
    },
  ];

  return {
    version: 2,
    reports,
    photos,
    votes,
    comments,
    statusHistory,
    flags: [],
  };
}

let writeQueue: Promise<unknown> = Promise.resolve();

async function readDb(): Promise<LocalDbSchema> {
  const filePath = getStorePath();
  try {
    const raw = await fs.readFile(/*turbopackIgnore: true*/ filePath, 'utf8');
    const parsed = JSON.parse(raw) as LocalDbSchema;
    if (Array.isArray(parsed.reports)) {
      if ((parsed.version ?? 1) < 2) {
        const seedTemplate = buildInitialSeedDb();
        const existingPhotoIds = new Set(parsed.photos.map((p) => p.id));
        for (const sp of seedTemplate.photos) {
          if (!existingPhotoIds.has(sp.id)) parsed.photos.push(sp);
        }
        parsed.version = 2;
        await fs.writeFile(
          /*turbopackIgnore: true*/ filePath,
          JSON.stringify(parsed, null, 2),
          'utf8',
        );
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

async function mutateDb<T>(mutator: (db: LocalDbSchema) => T | Promise<T>): Promise<T> {
  const run = writeQueue.then(async () => {
    const db = await readDb();
    const result = await mutator(db);
    const filePath = getStorePath();
    await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(filePath), { recursive: true });
    await fs.writeFile(/*turbopackIgnore: true*/ filePath, JSON.stringify(db, null, 2), 'utf8');
    return result;
  });
  writeQueue = run.catch(() => {});
  return run;
}

function toFeedItem(
  report: StoredReport,
  db: LocalDbSchema,
  viewerUserId?: string | null,
): ReportFeedItem {
  const region = getRegionBySlug(report.regionSlug);
  const category = getCategoryBySlug(report.categorySlug);
  const reportVotes = db.votes.filter((v) => v.reportId === report.id);
  const visibleComments = db.comments.filter((c) => c.reportId === report.id && !c.isHidden);
  const reportPhotos = db.photos.filter((p) => p.reportId === report.id);
  const primaryPhoto = reportPhotos.find((p) => p.kind === 'awal') ?? reportPhotos[0] ?? null;

  const ageDays = Math.max(0, (Date.now() - Date.parse(report.createdAt)) / 86400000);
  const urgencyScore = calculateUrgencyScore({
    votes: reportVotes.length,
    ageDays,
    status: report.status,
    hasPhoto: reportPhotos.length > 0,
  });

  return {
    id: report.id,
    authorId: report.authorId,
    authorUsername: report.authorUsername,
    authorDisplayName: report.authorDisplayName,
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
    voteCount: reportVotes.length,
    commentCount: visibleComments.length,
    hasPhoto: reportPhotos.length > 0,
    primaryPhoto,
    urgencyScore,
    viewerHasVoted: Boolean(viewerUserId && reportVotes.some((v) => v.userId === viewerUserId)),
  };
}

export async function queryFeedReports(params: FeedQueryParams = {}): Promise<FeedQueryResult> {
  const db = await readDb();
  const {
    sort = 'trending',
    categorySlug,
    regionSlug,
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
    .map((report) => toFeedItem(report, db, viewerUserId));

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
  const db = await readDb();
  const report = db.reports.find((r) => r.id === id);
  if (!report) return null;
  if (
    report.status === 'disembunyikan' &&
    !includeHiddenForMod &&
    report.authorId !== viewerUserId
  ) {
    return null;
  }

  const base = toFeedItem(report, db, viewerUserId);
  const photos = db.photos
    .filter((p) => p.reportId === id)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const comments = db.comments
    .filter((c) => c.reportId === id && (includeHiddenForMod || !c.isHidden))
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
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
  const title = input.title.trim();
  const body = input.body.trim();
  const districtName = input.districtName?.trim() || null;
  const locationLabel = input.locationLabel?.trim() || null;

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
      createdAt: nowIso,
    });

    const createdPhotos: StoredPhoto[] = (input.photos ?? []).map((photo) => ({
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

    const base = toFeedItem(newReport, db, input.author.userId);
    return {
      ...base,
      photos: createdPhotos,
      comments: [],
      statusHistory: [initHistory],
    };
  });
}

export async function toggleVote(
  reportId: string,
  userId: string,
): Promise<{ voted: boolean; voteCount: number }> {
  return mutateDb((db) => {
    const report = db.reports.find((r) => r.id === reportId && r.status !== 'disembunyikan');
    if (!report) {
      throw new RepositoryError('Laporan tidak ditemukan.', 404);
    }

    const existingIdx = db.votes.findIndex((v) => v.reportId === reportId && v.userId === userId);

    let voted: boolean;
    if (existingIdx >= 0) {
      db.votes.splice(existingIdx, 1);
      voted = false;
    } else {
      db.votes.push({
        reportId,
        userId,
        createdAt: new Date().toISOString(),
      });
      voted = true;
    }

    const voteCount = db.votes.filter((v) => v.reportId === reportId).length;
    return { voted, voteCount };
  });
}

export async function addComment(input: {
  reportId: string;
  author: ActiveSession;
  body: string;
  parentId?: string | null;
}): Promise<ReportCommentItem> {
  const body = input.body.trim();
  if (body.length < 2 || body.length > 1500) {
    throw new RepositoryError('Komentar harus antara 2 hingga 1500 karakter.', 400);
  }

  return mutateDb((db) => {
    const report = db.reports.find((r) => r.id === input.reportId && r.status !== 'disembunyikan');
    if (!report) {
      throw new RepositoryError('Laporan tidak ditemukan.', 404);
    }

    if (input.parentId) {
      const parent = db.comments.find(
        (c) => c.id === input.parentId && c.reportId === input.reportId && !c.isHidden,
      );
      if (!parent) {
        throw new RepositoryError('Komentar induk yang dibalas tidak ditemukan.', 404);
      }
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
      authorRole: input.author.role,
      body,
      isHidden: false,
      hiddenReason: null,
      hiddenBy: null,
      hiddenAt: null,
      createdAt: new Date().toISOString(),
    };
    db.comments.push(item);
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

  const note = input.note?.trim() || null;
  if (input.toStatus === 'disembunyikan' && (!note || note.length < 5)) {
    throw new RepositoryError(
      'Alasan penyembunyian wajib diisi (min. 5 karakter) untuk jejak audit moderasi.',
      400,
    );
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

    if (input.proofPhoto) {
      db.photos.push({
        id: randomUUID(),
        reportId: report.id,
        storagePath: input.proofPhoto.storagePath,
        thumbPath: input.proofPhoto.thumbPath,
        blurDataUrl: input.proofPhoto.blurDataUrl,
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

export async function getStatistics(options?: {
  includeSeed?: boolean;
}): Promise<StatisticsPayload> {
  const includeSeed = options?.includeSeed ?? false;
  const db = await readDb();
  const now = Date.now();
  const ms30d = 30 * 86400 * 1000;

  const seedReportsCount = db.reports.filter(
    (r) => r.isSeed && r.status !== 'disembunyikan',
  ).length;

  const scopedReports = db.reports
    .filter((r) => r.status !== 'disembunyikan' && (includeSeed || !r.isSeed))
    .map((r) => toFeedItem(r, db, null));

  // Build 27 West Java regional indicators (LEFT JOIN semantics)
  const rawRegions: Omit<RegionStatsItem, 'normalizedUrgency'>[] = WEST_JAVA_REGIONS.map((reg) => {
    const inRegion = scopedReports.filter((r) => r.regionSlug === reg.slug);
    const active = inRegion.filter((r) => r.status !== 'selesai');
    const resolved = inRegion.filter((r) => r.status === 'selesai');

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
    regions,
    categories,
    trend30d,
  };
}
