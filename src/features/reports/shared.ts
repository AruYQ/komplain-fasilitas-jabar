import { FACILITY_CATEGORIES, WEST_JAVA_REGIONS, type CategorySlug } from '@/lib/constants';
import { sanitizePlainText } from '@/lib/security/input-sanitizer';
import { getCategoryBySlug, getRegionBySlug } from '@/lib/format';
import type {
  CategoryStatsItem,
  FeedQueryParams,
  RegionRatingSummary,
  RegionStatsItem,
  ReportFeedItem,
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

export class RepositoryError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = 'RepositoryError';
  }
}

const PHONE_PII_RE = /(?:\+62|62|0)8[1-9][0-9\-\s]{6,12}/;
const NIK_PII_RE = /\b\d{16}\b/;
const URL_FLOOD_RE = /https?:\/\//gi;

export function detectSensitiveOrSpamReason(title: string, body: string): string | null {
  const combined = `${title}\n${body}`;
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
  const title = sanitizePlainText(input.title);
  const body = sanitizePlainText(input.body);
  if (title.length < 8 || title.length > 160 || body.length < 15 || body.length > 4000) {
    throw new RepositoryError('Judul harus 8–160 karakter dan deskripsi 15–4000 karakter.', 400);
  }
  const reason = detectSensitiveOrSpamReason(title, body);
  if (reason) {
    throw new RepositoryError(reason, 422);
  }
  return { title, body };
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

  const statusBreakdown: StatusBreakdown = {
    baru: scopedReports.filter((r) => r.status === 'baru').length,
    ditinjau: scopedReports.filter((r) => r.status === 'terverifikasi').length,
    diproses: scopedReports.filter((r) => r.status === 'ditangani').length,
    selesai: scopedReports.filter((r) => r.status === 'selesai').length,
  };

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

function profileMatchRank(candidate: SearchProfileCandidate, normalizedQuery: string): number {
  const username = candidate.username.toLowerCase();
  const displayName = candidate.displayName.toLowerCase();
  if (username === normalizedQuery) return 0;
  if (username.startsWith(normalizedQuery)) return 1;
  if (displayName === normalizedQuery) return 2;
  if (displayName.startsWith(normalizedQuery)) return 3;
  if (username.includes(normalizedQuery)) return 4;
  if (displayName.includes(normalizedQuery)) return 5;
  return -1;
}

function profileBelongsToRegion(
  candidate: SearchProfileCandidate,
  scopedRegionSlug: string | null,
): boolean {
  if (!scopedRegionSlug) return true;
  const region = getRegionBySlug(scopedRegionSlug);
  const hint = candidate.regionHint.trim().toLowerCase();
  if (
    region &&
    (hint === region.displayName.toLowerCase() ||
      hint === region.name.toLowerCase() ||
      hint === region.slug)
  ) {
    return true;
  }
  return (candidate.authoredRegionSlugs ?? []).includes(scopedRegionSlug);
}

export function buildProfileSearchResults(
  candidates: SearchProfileCandidate[],
  query: string,
  regionSlug?: string | null,
  limit = 6,
): SearchProfileItem[] {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return [];
  const scopedRegionSlug =
    regionSlug && regionSlug !== 'all' && getRegionBySlug(regionSlug) ? regionSlug : null;

  const byUsername = new Map<string, SearchProfileCandidate>();
  for (const candidate of candidates) {
    const key = candidate.username.trim().toLowerCase();
    if (!key) continue;
    const existing = byUsername.get(key);
    if (!existing) {
      byUsername.set(key, candidate);
      continue;
    }
    // Keep the richer record: prefer avatar/region hint, merge authored regions.
    byUsername.set(key, {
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

  return [...byUsername.values()]
    .map((candidate) => ({ candidate, rank: profileMatchRank(candidate, normalizedQuery) }))
    .filter(
      ({ candidate, rank }) => rank >= 0 && profileBelongsToRegion(candidate, scopedRegionSlug),
    )
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        b.candidate.reportCount - a.candidate.reportCount ||
        a.candidate.displayName.localeCompare(b.candidate.displayName),
    )
    .slice(0, Math.max(1, limit))
    .map(({ candidate }) => ({
      username: candidate.username,
      displayName: candidate.displayName,
      role: candidate.role,
      regionHint: candidate.regionHint,
      initials: candidate.initials,
      avatarUrl: candidate.avatarUrl,
      reportCount: candidate.reportCount,
    }));
}

export function buildSearchPayload(
  visibleReports: ReportFeedItem[],
  query: string,
  regionSlug?: string | null,
  scope: SearchScope = 'all',
  profileCandidates: SearchProfileCandidate[] = [],
  limit = 6,
): SearchResultsPayload {
  const normalizedQuery = query.trim().toLowerCase();
  const scopedRegionSlug =
    regionSlug && regionSlug !== 'all' && getRegionBySlug(regionSlug) ? regionSlug : null;
  const groupLimit = Math.max(1, Math.min(30, limit));

  const regions =
    normalizedQuery && (scope === 'all' || scope === 'regions')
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
            (a, b) =>
              b.activeReports - a.activeReports || a.displayName.localeCompare(b.displayName),
          )
          .slice(0, groupLimit)
      : [];

  const regionScopedReports = scopedRegionSlug
    ? visibleReports.filter((r) => r.regionSlug === scopedRegionSlug)
    : visibleReports;

  // Categories only make sense in the unfiltered "all" scope.
  const categories =
    normalizedQuery && scope === 'all'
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
          .slice(0, Math.min(5, groupLimit))
      : [];

  const matchingReports =
    normalizedQuery && (scope === 'all' || scope === 'reports')
      ? regionScopedReports
          .filter((r) => {
            const haystack = [
              r.title,
              r.body,
              r.districtName ?? '',
              r.locationLabel ?? '',
              r.regionDisplayName,
              r.categoryName,
            ]
              .join(' ')
              .toLowerCase();
            return haystack.includes(normalizedQuery);
          })
          .sort(
            (a, b) =>
              b.voteCount - a.voteCount || Date.parse(b.createdAt) - Date.parse(a.createdAt),
          )
          .slice(0, groupLimit)
          .map((entry) => ({
            id: entry.id,
            title: entry.title,
            regionSlug: entry.regionSlug,
            regionDisplayName: entry.regionDisplayName,
            categorySlug: entry.categorySlug,
            status: entry.status,
            voteCount: entry.voteCount,
            thumbPath: entry.primaryPhoto?.thumbPath ?? null,
          }))
      : [];

  const profiles =
    scope === 'all' || scope === 'profiles'
      ? buildProfileSearchResults(profileCandidates, query, scopedRegionSlug, groupLimit)
      : [];

  return {
    query: query.trim(),
    scope,
    regionSlug: scopedRegionSlug,
    profiles,
    regions,
    categories,
    reports: matchingReports,
  };
}
