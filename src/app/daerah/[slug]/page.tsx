import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { FeedView } from '@/features/reports/components/FeedView';
import {
  getRegionRating,
  getStatisticsCached,
  queryFeedReports,
} from '@/features/reports/repository';
import { parseSeedVisibility } from '@/features/reports/shared';
import type { FeedSortMode } from '@/features/reports/types';
import { getServerSession } from '@/lib/auth-session';
import { FACILITY_CATEGORIES, type ReportStatus } from '@/lib/constants';
import { getRegionBySlug } from '@/lib/format';
import { RegionalHeader } from './RegionalHeader';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug: rawSlug } = await params;
  const regionMeta = getRegionBySlug(rawSlug.trim().toLowerCase());
  if (!regionMeta) {
    return { title: 'Wilayah Tidak Ditemukan — Komplain Jabar' };
  }
  const title = `j/${regionMeta.displayName} — Komplain Jabar`;
  const description = `Pantau laporan fasilitas publik, rating warga, dan progres penanganan di ${regionMeta.displayName}, Jawa Barat.`;
  return {
    title,
    description,
    openGraph: { title, description, type: 'website' },
    twitter: { card: 'summary', title, description },
  };
}

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

const VALID_STATUSES = ['all', 'active', 'baru', 'terverifikasi', 'ditangani', 'selesai'] as const;

/** Seed visibility via the shared contract (contoh/seed/includeSeed). */
function parseIncludeSeed(sp: Record<string, string | string[] | undefined>): {
  includeSeed: boolean;
  seedParamPresent: boolean;
} {
  return parseSeedVisibility((name) => firstParam(sp[name]));
}

export default async function RegionFeedPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug: rawSlug } = await params;
  const regionMeta = getRegionBySlug(rawSlug.trim().toLowerCase());
  if (!regionMeta) notFound();
  const slug = regionMeta.slug;

  const sp = await searchParams;
  const session = await getServerSession();
  // Invalid sort/status/category normalize to defaults (UI chips == query).
  const rawSort = firstParam(sp.sort).trim().toLowerCase();
  const sort: FeedSortMode = rawSort === 'terbaru' || rawSort === 'didukung' ? rawSort : 'trending';
  const rawCategory = firstParam(sp.kategori).trim().toLowerCase();
  const category = FACILITY_CATEGORIES.some((cat) => cat.slug === rawCategory)
    ? rawCategory
    : 'all';
  const rawStatus = firstParam(sp.status).trim().toLowerCase();
  const status = (VALID_STATUSES as readonly string[]).includes(rawStatus) ? rawStatus : 'all';
  const query = firstParam(sp.q).replace(/\s+/g, ' ').trim().slice(0, 120);
  const { includeSeed, seedParamPresent } = parseIncludeSeed(sp);

  // Query count: feed + rating + real stats shared with the layout via
  // getStatisticsCached (one statistics query per request).
  const [feedData, stats, regionRating] = await Promise.all([
    queryFeedReports({
      sort,
      categorySlug: category,
      regionSlug: slug,
      status: status as 'all' | 'active' | ReportStatus,
      query,
      // Seed exclusion on the server BEFORE limit.
      includeSeed,
      viewerUserId: session?.userId ?? null,
      limit: 20,
      offset: 0,
    }),
    getStatisticsCached(false),
    getRegionRating(regionMeta.slug, session?.userId ?? null, true),
  ]);

  const regionStat = stats.regions.find((r) => r.regionSlug === slug);
  if (!regionStat) notFound();

  return (
    <div>
      <RegionalHeader region={regionStat} initialRating={regionRating} />
      <FeedView
        initialData={feedData}
        currentSort={sort}
        currentCategory={category}
        currentRegion={slug}
        currentStatus={status}
        currentQuery={query}
        lockedRegionSlug={slug}
        includeSeed={includeSeed}
        seedParamPresent={seedParamPresent}
      />
    </div>
  );
}
