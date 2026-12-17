import { FACILITY_CATEGORIES, WEST_JAVA_REGIONS, type CategorySlug } from '@/lib/constants';
import {
  graphemeLength,
  isAllowedReportMediaUrl,
  sanitizeBlurDataUrl,
  sanitizePlainText,
} from '@/lib/security/input-sanitizer';
import type { ReportStatus } from '@/lib/constants';
import { getCategoryBySlug, getRegionBySlug } from '@/lib/format';
import type {
  CategoryStatsItem,
  FeedQueryParams,
  RegionRatingSummary,
  RegionStatsItem,
  ReportFeedItem,
  ReportPhotoInput,
  SearchProfileItem,
  SearchResultsPayload,
  SearchScope,
  StatisticsPayload,
  StatusBreakdown,
  TrendPoint,
} from './types';

export const MAX_REPORTS_PER_HOUR = 5;
export const MAX_COMMENTS_PER_HOUR = 15;
export const AUTO_VERIFY_PHOTO_VOTES = 5;
export const AUTO_VERIFY_TEXT_VOTES = 10;
/** Distinct open flags that temporarily auto-hide a report/comment. */
export const FLAG_AUTO_HIDE_THRESHOLD = 3;
export const MAX_COMMENT_DEPTH = 5;
export const MAX_IDENTICAL_COMMENTS_PER_HOUR = 2;

export const REPORT_TITLE_MIN = 8;
export const REPORT_TITLE_MAX = 160;
export const REPORT_BODY_MIN = 15;
export const REPORT_BODY_MAX = 4000;
export const COMMENT_MIN = 2;
export const COMMENT_MAX = 1500;

/**
 * Explicit moderator status machine. Same-status and unlisted transitions
 * are illegal (409). `disembunyikan` may only return to the status it was
 * hidden from (handled by stores, which remember it); the generic unhide
 * targets listed here are the only legal exits. `selesai -> ditangani` is
 * the reopen path and clears resolvedAt.
 */
export const STATUS_TRANSITIONS: Record<ReportStatus, readonly ReportStatus[]> = {
  baru: ['terverifikasi', 'ditangani', 'selesai', 'disembunyikan'],
  terverifikasi: ['ditangani', 'selesai', 'disembunyikan'],
  ditangani: ['terverifikasi', 'selesai', 'disembunyikan'],
  selesai: ['ditangani', 'disembunyikan'],
  disembunyikan: ['baru', 'terverifikasi', 'ditangani', 'selesai'],
};

export function assertStatusTransition(from: ReportStatus, to: ReportStatus): void {
  if (from === to) {
    throw new RepositoryError(`Laporan sudah berstatus ${to}.`, 409);
  }
  if (!STATUS_TRANSITIONS[from].includes(to)) {
    throw new RepositoryError(`Transisi status ${from} ke ${to} tidak diizinkan.`, 409);
  }
}

/** Length check in grapheme clusters; overlong input is rejected, never cut. */
export function assertGraphemeLength(
  value: string,
  min: number,
  max: number,
  message: string,
): void {
  const length = graphemeLength(value);
  if (length < min || length > max) {
    throw new RepositoryError(message, 400);
  }
}

export function validateReportText(input: { title: string; body: string }) {
  const title = sanitizePlainText(input.title);
  const body = sanitizePlainText(input.body);
  assertGraphemeLength(
    title,
    REPORT_TITLE_MIN,
    REPORT_TITLE_MAX,
    'Judul laporan harus antara 8 hingga 160 karakter.',
  );
  assertGraphemeLength(
    body,
    REPORT_BODY_MIN,
    REPORT_BODY_MAX,
    'Deskripsi laporan harus antara 15 hingga 4000 karakter.',
  );
  return { title, body };
}

export class RepositoryError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = 'RepositoryError';
  }
}

const PHONE_PII_RE = /(?:\+62|62|0)8[1-9]\d{7,11}(?!\d)/;
const NIK_PII_RE = /(?<!\d)\d{16}(?!\d)/;
const URL_FLOOD_RE = /https?:\/\//gi;

export function detectSensitiveOrSpamReason(title: string, body: string): string | null {
  // Collapse grouped digits first so "3201 0101 …", "0812.3456.7890" and
  // "+62 812-…" cannot slip past by inserting separators.
  const combined = `${title}\n${body}`.replace(/(?<=\d)[\s.\-](?=\d)/g, '');
  if (NIK_PII_RE.test(combined)) {
    return 'Sistem otomatis: terdeteksi pola 16 digit (diduga NIK/KTP) yang melanggar privasi.';
  }
  if (PHONE_PII_RE.test(combined)) {
    return 'Sistem otomatis: terdeteksi pola nomor telepon pribadi yang perlu dicek moderator.';
  }
  const urlMatches = combined.match(URL_FLOOD_RE) ?? [];
  if (urlMatches.length >= 3) {
    return 'Sistem otomatis: terdeteksi >= 3 tautan eksternal (potensi spam).';
  }
  return null;
}

export function validateReportContentEdit(input: { title: string; body: string }) {
  const { title, body } = validateReportText(input);
  const reason = detectSensitiveOrSpamReason(title, body);
  if (reason) {
    throw new RepositoryError(reason, 422);
  }
  return { title, body };
}

/** Initial ('awal') photos per report; create and edit share the cap. */
export const MAX_REPORT_PHOTOS = 3;

export interface SanitizedReportPhoto {
  storagePath: string;
  thumbPath: string;
  blurDataUrl: string | undefined;
}

/**
 * Shape/URL validation for report photo payloads, identical for create
 * and edit: max 3, no seed/example or duplicate paths, official upload
 * paths only, blur placeholder sanitized. Upload ownership itself is
 * enforced separately by the registry claim in each store (format, size
 * and EXIF/PII stripping already happened in /api/upload before the
 * upload was registered).
 */
export function validateReportPhotoInputs(
  photos: ReportPhotoInput[] | null | undefined,
): SanitizedReportPhoto[] {
  if (photos && photos.length > MAX_REPORT_PHOTOS) {
    throw new RepositoryError('Maksimal 3 foto awal per laporan.', 400);
  }
  const seenPhotoPaths = new Set<string>();
  return (photos ?? []).map((photo) => {
    if (
      !photo ||
      typeof photo.storagePath !== 'string' ||
      typeof photo.thumbPath !== 'string' ||
      photo.storagePath.startsWith('/examples/') ||
      photo.thumbPath.startsWith('/examples/') ||
      seenPhotoPaths.has(photo.storagePath)
    ) {
      throw new RepositoryError(
        'Foto contoh atau foto duplikat tidak dapat dipakai sebagai bukti laporan.',
        400,
      );
    }
    seenPhotoPaths.add(photo.storagePath);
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
    };
  });
}

export function computeMedian(values: number[]): number | null {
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

export function sortFeedItems(
  items: ReportFeedItem[],
  sort: FeedQueryParams['sort'] = 'trending',
): ReportFeedItem[] {
  return [...items].sort((a, b) => {
    if (sort === 'terbaru') {
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    }
    if (sort === 'didukung') {
      if (b.voteCount !== a.voteCount) return b.voteCount - a.voteCount;
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    }
    const aActive = a.status !== 'selesai' ? 1 : 0;
    const bActive = b.status !== 'selesai' ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;
    if (b.urgencyScore !== a.urgencyScore) return b.urgencyScore - a.urgencyScore;
    return Date.parse(b.createdAt) - Date.parse(a.createdAt);
  });
}

export interface RatingRecordLike {
  regionSlug: string;
  userId: string;
  score: number;
  isSeed: boolean;
}

export function buildRegionRatingSummaryFromList(
  ratings: RatingRecordLike[],
  regionSlug: string,
  viewerUserId?: string | null,
  includeSeed = true,
): RegionRatingSummary {
  const allForRegion = ratings.filter((r) => r.regionSlug === regionSlug);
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

export function buildStatisticsPayload(input: {
  includeSeed: boolean;
  seedReportsCount: number;
  scopedReports: ReportFeedItem[];
  scopedRatings: RatingRecordLike[];
}): StatisticsPayload {
  const { includeSeed, seedReportsCount, scopedReports, scopedRatings } = input;
  const now = Date.now();
  const ms30d = 30 * 86400 * 1000;

  // Single pass over reports/ratings (no per-region rescans).
  interface RegionAgg {
    total: number;
    active: number;
    resolved: number;
    urgencySum: number;
    last30d: number;
    prev30d: number;
    durations: number[];
    catCounts: Map<CategorySlug, number>;
    ratingSum: number;
    ratingCount: number;
  }
  const regionAgg = new Map<string, RegionAgg>();
  for (const reg of WEST_JAVA_REGIONS) {
    regionAgg.set(reg.slug, {
      total: 0,
      active: 0,
      resolved: 0,
      urgencySum: 0,
      last30d: 0,
      prev30d: 0,
      durations: [],
      catCounts: new Map(),
      ratingSum: 0,
      ratingCount: 0,
    });
  }
  const categoryAgg = new Map<string, { total: number; active: number; resolved: number }>();
  for (const cat of FACILITY_CATEGORIES)
    categoryAgg.set(cat.slug, { total: 0, active: 0, resolved: 0 });

  const statusBreakdown: StatusBreakdown = { baru: 0, ditinjau: 0, diproses: 0, selesai: 0 };
  const trendCounts = new Array<number>(10).fill(0);
  let activeReports = 0;
  let resolvedReports = 0;

  for (const r of scopedReports) {
    if (r.status === 'baru') statusBreakdown.baru += 1;
    else if (r.status === 'terverifikasi') statusBreakdown.ditinjau += 1;
    else if (r.status === 'ditangani') statusBreakdown.diproses += 1;
    else if (r.status === 'selesai') statusBreakdown.selesai += 1;
    const isResolved = r.status === 'selesai';
    if (isResolved) resolvedReports += 1;
    else activeReports += 1;

    const created = Date.parse(r.createdAt);
    const age = now - created;
    const bucket = Math.floor(age / (3 * 86400 * 1000));
    if (bucket >= 0 && bucket < 10) {
      const idx = 9 - bucket;
      trendCounts[idx] = (trendCounts[idx] ?? 0) + 1;
    }

    const agg = regionAgg.get(r.regionSlug);
    if (agg) {
      agg.total += 1;
      if (isResolved) {
        agg.resolved += 1;
        if (r.resolvedAt) {
          agg.durations.push(Math.max(0, (Date.parse(r.resolvedAt) - created) / 86400000));
        }
      } else {
        agg.active += 1;
        agg.urgencySum += r.urgencyScore;
        agg.catCounts.set(r.categorySlug, (agg.catCounts.get(r.categorySlug) ?? 0) + 1);
      }
      if (age <= ms30d) agg.last30d += 1;
      else if (age <= ms30d * 2) agg.prev30d += 1;
    }
    const cat = categoryAgg.get(r.categorySlug);
    if (cat) {
      cat.total += 1;
      if (isResolved) cat.resolved += 1;
      else cat.active += 1;
    }
  }

  let ratingSumTotal = 0;
  for (const rating of scopedRatings) {
    ratingSumTotal += rating.score;
    const agg = regionAgg.get(rating.regionSlug);
    if (agg) {
      agg.ratingSum += rating.score;
      agg.ratingCount += 1;
    }
  }

  const rawRegions: Omit<RegionStatsItem, 'normalizedUrgency'>[] = WEST_JAVA_REGIONS.map((reg) => {
    const agg = regionAgg.get(reg.slug) as RegionAgg;
    let dominantSlug: CategorySlug | null = null;
    let dominantMax = 0;
    for (const [slug, count] of agg.catCounts.entries()) {
      if (count > dominantMax) {
        dominantMax = count;
        dominantSlug = slug;
      }
    }
    return {
      regionSlug: reg.slug,
      regionName: reg.name,
      regionDisplayName: reg.displayName,
      regionType: reg.type,
      tileX: reg.tileX,
      tileY: reg.tileY,
      totalReports: agg.total,
      activeReports: agg.active,
      resolvedReports: agg.resolved,
      resolvedPct: agg.total === 0 ? null : Number(((agg.resolved / agg.total) * 100).toFixed(1)),
      avgActiveUrgency: Number((agg.active > 0 ? agg.urgencySum / agg.active : 0).toFixed(2)),
      dominantCategorySlug: dominantSlug,
      dominantCategoryName: dominantSlug ? (getCategoryBySlug(dominantSlug)?.name ?? null) : null,
      reportsLast30d: agg.last30d,
      reportsPrev30d: agg.prev30d,
      medianResolutionDays: computeMedian(agg.durations),
      ratingAvg: agg.ratingCount > 0 ? Number((agg.ratingSum / agg.ratingCount).toFixed(1)) : null,
      ratingCount: agg.ratingCount,
    };
  });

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

  const categories: CategoryStatsItem[] = FACILITY_CATEGORIES.map((cat) => {
    const agg = categoryAgg.get(cat.slug) ?? { total: 0, active: 0, resolved: 0 };
    return {
      slug: cat.slug,
      name: cat.name,
      totalReports: agg.total,
      activeReports: agg.active,
      resolvedReports: agg.resolved,
    };
  });

  const trend30d: TrendPoint[] = trendCounts.map((count, i) => {
    const bucketEnd = now - (9 - i) * 3 * 86400 * 1000;
    const d = new Date(bucketEnd);
    return {
      date: d.toISOString().slice(0, 10),
      label: `${d.getDate()}/${d.getMonth() + 1}`,
      count,
    };
  });

  const totalReports = scopedReports.length;
  const totalProvinceRatings = scopedRatings.length;
  return {
    includeSeed,
    summary: {
      totalReports,
      activeReports,
      resolvedReports,
      resolvedPct:
        totalReports === 0 ? null : Number(((resolvedReports / totalReports) * 100).toFixed(1)),
      seedReportsCount,
      regionsWithData: regions.filter((r) => r.totalReports > 0).length,
      totalRegions: WEST_JAVA_REGIONS.length,
    },
    statusBreakdown,
    averageProvinceRating:
      totalProvinceRatings > 0 ? Number((ratingSumTotal / totalProvinceRatings).toFixed(1)) : null,
    totalProvinceRatings,
    regions,
    categories,
    trend30d,
  };
}

/**
 * Single seed/example visibility contract for feed pages and /api/reports.
 * Aliases `contoh`, `seed`, `includeSeed` (first present wins, in that
 * order); `0`/`false`/`tidak` hide examples, any other value shows them,
 * and absent means include (labelled examples in the feed by default).
 */
export function parseSeedVisibility(getParam: (name: string) => string | null | undefined): {
  includeSeed: boolean;
  seedParamPresent: boolean;
} {
  for (const name of ['contoh', 'seed', 'includeSeed']) {
    const raw = (getParam(name) ?? '').trim().toLowerCase();
    if (!raw) continue;
    return {
      includeSeed: !(raw === '0' || raw === 'false' || raw === 'tidak'),
      seedParamPresent: true,
    };
  }
  return { includeSeed: true, seedParamPresent: false };
}

export function parseSearchScope(value: string | null | undefined): SearchScope {
  switch ((value ?? '').trim().toLowerCase()) {
    case 'reports':
    case 'report':
    case 'laporan':
    case 'masalah':
      return 'reports';
    case 'profiles':
    case 'profile':
    case 'profil':
    case 'orang':
    case 'warga':
      return 'profiles';
    case 'regions':
    case 'region':
    case 'wilayah':
    case 'daerah':
    case 'kota':
      return 'regions';
    case 'all':
    case 'semua':
    default:
      return 'all';
  }
}

export interface SearchProfileCandidate extends SearchProfileItem {
  /** Region slugs where this person authored a visible report (evidence for region-scoped profile search). */
  authoredRegionSlugs?: string[];
}

/** Splits a query into AND tokens (every token must match somewhere). */
export function searchTokens(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^\p{L}\p{N}._-]+/u)
    .map((token) => token.trim())
    .filter(Boolean)
    .slice(0, 8);
}

export function matchesAllTokens(haystack: string, tokens: string[]): boolean {
  const normalized = haystack.toLowerCase();
  return tokens.every((token) => normalized.includes(token));
}

/** Normalizes free-text region hints: "Kota Bogor", "bogor", "kab. bandung". */
export function normalizeRegionHint(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFC')
    .replace(/^(kota|kabupaten|kab\.?)\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function regionHintMatchesSlug(hint: string, regionSlug: string): boolean {
  const region = getRegionBySlug(regionSlug);
  if (!region) return false;
  const normalizedHint = normalizeRegionHint(hint);
  if (!normalizedHint) return false;
  return [region.name, region.displayName, region.slug.replace(/-/g, ' ')]
    .map(normalizeRegionHint)
    .includes(normalizedHint);
}

function profileMatchRank(candidate: SearchProfileCandidate, tokens: string[]): number {
  const username = candidate.username.toLowerCase();
  const displayName = candidate.displayName.toLowerCase();
  const joined = tokens.join(' ');
  if (!matchesAllTokens(`${username} ${displayName}`, tokens)) return -1;
  if (username === joined || username === tokens.join('.')) return 0;
  if (tokens.length === 1 && username.startsWith(tokens[0] as string)) return 1;
  if (displayName === joined) return 2;
  if (displayName.startsWith(joined)) return 3;
  if (tokens.every((token) => username.includes(token))) return 4;
  return 5;
}

function profileBelongsToRegion(
  candidate: SearchProfileCandidate,
  scopedRegionSlug: string | null,
): boolean {
  if (!scopedRegionSlug) return true;
  if (regionHintMatchesSlug(candidate.regionHint, scopedRegionSlug)) return true;
  return (candidate.authoredRegionSlugs ?? []).includes(scopedRegionSlug);
}

export function rankProfileCandidates(
  candidates: SearchProfileCandidate[],
  query: string,
  regionSlug?: string | null,
): SearchProfileItem[] {
  const tokens = searchTokens(query);
  if (tokens.length === 0) return [];
  const scopedRegionSlug =
    regionSlug && regionSlug !== 'all' && getRegionBySlug(regionSlug) ? regionSlug : null;

  // Identity is authorId: two people who held the same username at
  // different times stay distinct, while the same person arriving via
  // account/persona/report/comment candidates merges into one entry.
  const byAuthor = new Map<string, SearchProfileCandidate>();
  for (const candidate of candidates) {
    const authorId = candidate.authorId?.trim();
    const key = authorId ? `id:${authorId}` : `u:${candidate.username.trim().toLowerCase()}`;
    if (key === 'u:') continue;
    const existing = byAuthor.get(key);
    if (!existing) {
      byAuthor.set(key, candidate);
      continue;
    }
    byAuthor.set(key, {
      ...existing,
      displayName: existing.displayName || candidate.displayName,
      regionHint:
        existing.regionHint && existing.regionHint !== 'Jawa Barat'
          ? existing.regionHint
          : candidate.regionHint,
      initials: existing.initials || candidate.initials,
      avatarUrl: existing.avatarUrl ?? candidate.avatarUrl,
      reportCount: Math.max(existing.reportCount, candidate.reportCount),
      authoredRegionSlugs: [
        ...new Set([
          ...(existing.authoredRegionSlugs ?? []),
          ...(candidate.authoredRegionSlugs ?? []),
        ]),
      ],
    });
  }

  return [...byAuthor.values()]
    .map((candidate) => ({ candidate, rank: profileMatchRank(candidate, tokens) }))
    .filter(
      ({ candidate, rank }) => rank >= 0 && profileBelongsToRegion(candidate, scopedRegionSlug),
    )
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        b.candidate.reportCount - a.candidate.reportCount ||
        a.candidate.displayName.localeCompare(b.candidate.displayName),
    )
    .map(({ candidate }) => ({
      authorId: candidate.authorId,
      username: candidate.username,
      displayName: candidate.displayName,
      role: candidate.role,
      regionHint: candidate.regionHint,
      initials: candidate.initials,
      avatarUrl: candidate.avatarUrl,
      reportCount: candidate.reportCount,
    }));
}

export function buildProfileSearchResults(
  candidates: SearchProfileCandidate[],
  query: string,
  regionSlug?: string | null,
  limit = 6,
): SearchProfileItem[] {
  return rankProfileCandidates(candidates, query, regionSlug).slice(0, Math.max(1, limit));
}

export interface SearchPagination {
  page: number;
  pageSize: number;
}

export function normalizeSearchPagination(
  options?: number | { page?: number; pageSize?: number },
): SearchPagination {
  // Legacy callers pass a bare limit number: page 1 with that page size.
  if (typeof options === 'number') {
    return { page: 1, pageSize: Math.max(1, Math.min(50, Math.floor(options) || 6)) };
  }
  const page = Math.max(1, Math.min(1000, Math.floor(options?.page ?? 1) || 1));
  const pageSize = Math.max(1, Math.min(50, Math.floor(options?.pageSize ?? 6) || 6));
  return { page, pageSize };
}

function paginate<T>(items: T[], pagination: SearchPagination): T[] {
  const start = (pagination.page - 1) * pagination.pageSize;
  return items.slice(start, start + pagination.pageSize);
}

export function buildSearchPayload(
  visibleReports: ReportFeedItem[],
  query: string,
  regionSlug?: string | null,
  scope: SearchScope = 'all',
  profileCandidates: SearchProfileCandidate[] = [],
  limitOrOptions: number | { page?: number; pageSize?: number; includeSeed?: boolean } = 6,
): SearchResultsPayload {
  const pagination = normalizeSearchPagination(limitOrOptions);
  const includeSeed =
    typeof limitOrOptions === 'object' ? limitOrOptions.includeSeed !== false : true;
  const tokens = searchTokens(query);
  const invalidRegion = Boolean(regionSlug && regionSlug !== 'all' && !getRegionBySlug(regionSlug));
  const scopedRegionSlug = regionSlug && regionSlug !== 'all' && !invalidRegion ? regionSlug : null;

  const emptyTotals = { reports: 0, profiles: 0, regions: 0, categories: 0 };
  if (invalidRegion || tokens.length === 0) {
    return {
      query: query.trim(),
      scope,
      regionSlug: scopedRegionSlug,
      invalidRegion,
      totals: emptyTotals,
      page: pagination.page,
      pageSize: pagination.pageSize,
      profiles: [],
      regions: [],
      categories: [],
      reports: [],
    };
  }

  // Seed/example reports surface labeled by default; explicit includeSeed:false hides them.
  const scopedReportsAll = visibleReports.filter((r) => includeSeed || !r.isSeed);
  const regionScopedReports = scopedRegionSlug
    ? scopedReportsAll.filter((r) => r.regionSlug === scopedRegionSlug)
    : scopedReportsAll;

  const activeByRegion = new Map<string, number>();
  for (const report of scopedReportsAll) {
    if (report.status !== 'selesai') {
      activeByRegion.set(report.regionSlug, (activeByRegion.get(report.regionSlug) ?? 0) + 1);
    }
  }

  const allRegions =
    scope === 'all' || scope === 'regions'
      ? WEST_JAVA_REGIONS.filter((reg) =>
          matchesAllTokens(`${reg.name} ${reg.displayName} ${reg.slug}`, tokens),
        )
          .map((reg) => ({
            slug: reg.slug,
            displayName: reg.displayName,
            type: reg.type,
            activeReports: activeByRegion.get(reg.slug) ?? 0,
          }))
          .sort(
            (a, b) =>
              b.activeReports - a.activeReports || a.displayName.localeCompare(b.displayName),
          )
      : [];

  const countByCategory = new Map<string, number>();
  for (const report of regionScopedReports) {
    countByCategory.set(report.categorySlug, (countByCategory.get(report.categorySlug) ?? 0) + 1);
  }
  const allCategories =
    scope === 'all'
      ? FACILITY_CATEGORIES.filter((cat) =>
          matchesAllTokens(`${cat.name} ${cat.slug} ${cat.examples}`, tokens),
        )
          .map((cat) => ({
            slug: cat.slug,
            name: cat.name,
            count: countByCategory.get(cat.slug) ?? 0,
          }))
          .sort((a, b) => b.count - a.count)
      : [];

  const allReports =
    scope === 'all' || scope === 'reports'
      ? regionScopedReports
          .filter((r) =>
            matchesAllTokens(
              [
                r.title,
                r.body,
                r.districtName ?? '',
                r.locationLabel ?? '',
                r.regionDisplayName,
                r.categoryName,
              ].join(' '),
              tokens,
            ),
          )
          .sort(
            (a, b) =>
              b.voteCount - a.voteCount || Date.parse(b.createdAt) - Date.parse(a.createdAt),
          )
          .map((entry) => ({
            id: entry.id,
            title: entry.title,
            regionSlug: entry.regionSlug,
            regionDisplayName: entry.regionDisplayName,
            categorySlug: entry.categorySlug,
            status: entry.status,
            voteCount: entry.voteCount,
            thumbPath: entry.primaryPhoto?.thumbPath ?? null,
            isSeed: entry.isSeed,
            editedAt: entry.editedAt ?? null,
          }))
      : [];

  const allProfiles =
    scope === 'all' || scope === 'profiles'
      ? rankProfileCandidates(profileCandidates, query, scopedRegionSlug)
      : [];

  return {
    query: query.trim(),
    scope,
    regionSlug: scopedRegionSlug,
    invalidRegion: false,
    totals: {
      reports: allReports.length,
      profiles: allProfiles.length,
      regions: allRegions.length,
      categories: allCategories.length,
    },
    page: pagination.page,
    pageSize: pagination.pageSize,
    profiles: paginate(allProfiles, pagination),
    regions: paginate(allRegions, pagination),
    categories: paginate(allCategories, pagination),
    reports: paginate(allReports, pagination),
  };
}
