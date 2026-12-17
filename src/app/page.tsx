import { FeedView } from '@/features/reports/components/FeedView';
import { queryFeedReports } from '@/features/reports/repository';
import { parseSeedVisibility } from '@/features/reports/shared';
import type { FeedSortMode } from '@/features/reports/types';
import { getServerSession } from '@/lib/auth-session';
import { FACILITY_CATEGORIES, WEST_JAVA_REGIONS, type ReportStatus } from '@/lib/constants';

export const dynamic = 'force-dynamic';

interface HomePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const VALID_STATUSES = ['all', 'active', 'baru', 'terverifikasi', 'ditangani', 'selesai'] as const;

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

/** Seed visibility via the shared contract (contoh/seed/includeSeed). */
function parseIncludeSeed(sp: Record<string, string | string[] | undefined>): {
  includeSeed: boolean;
  seedParamPresent: boolean;
} {
  return parseSeedVisibility((name) => firstParam(sp[name]));
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const sp = await searchParams;
  const session = await getServerSession();

  // Invalid sort/status/category/region normalize to defaults so the UI
  // chips and the server query always agree (no phantom active filters).
  const rawSort = firstParam(sp.sort).trim().toLowerCase();
  const sort: FeedSortMode = rawSort === 'terbaru' || rawSort === 'didukung' ? rawSort : 'trending';
  const rawCategory = firstParam(sp.kategori).trim().toLowerCase();
  const category = FACILITY_CATEGORIES.some((cat) => cat.slug === rawCategory)
    ? rawCategory
    : 'all';
  const rawRegion = firstParam(sp.daerah).trim().toLowerCase();
  const region = WEST_JAVA_REGIONS.some((reg) => reg.slug === rawRegion) ? rawRegion : 'all';
  const rawStatus = firstParam(sp.status).trim().toLowerCase();
  const status = (VALID_STATUSES as readonly string[]).includes(rawStatus) ? rawStatus : 'all';
  const query = firstParam(sp.q).replace(/\s+/g, ' ').trim().slice(0, 120);
  const { includeSeed, seedParamPresent } = parseIncludeSeed(sp);

  const data = await queryFeedReports({
    sort,
    categorySlug: category,
    regionSlug: region,
    status: status as 'all' | 'active' | ReportStatus,
    query,
    // Seed exclusion happens on the server BEFORE limit, not in the client.
    includeSeed,
    viewerUserId: session?.userId ?? null,
    limit: 20,
    offset: 0,
  });

  return (
    <FeedView
      initialData={data}
      currentSort={sort}
      currentCategory={category}
      currentRegion={region}
      currentStatus={status}
      currentQuery={query}
      includeSeed={includeSeed}
      seedParamPresent={seedParamPresent}
    />
  );
}
