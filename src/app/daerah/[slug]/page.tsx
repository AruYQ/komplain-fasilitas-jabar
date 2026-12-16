import { notFound } from 'next/navigation';
import { FeedView } from '@/features/reports/components/FeedView';
import { getStatistics, queryFeedReports } from '@/features/reports/repository';
import type { FeedSortMode } from '@/features/reports/types';
import { getServerSession } from '@/lib/auth-session';
import type { ReportStatus } from '@/lib/constants';
import { getRegionBySlug } from '@/lib/format';
import { RegionalHeader } from './RegionalHeader';

export const dynamic = 'force-dynamic';

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

export default async function RegionFeedPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const regionMeta = getRegionBySlug(slug);
  if (!regionMeta) notFound();

  const sp = await searchParams;
  const session = await getServerSession();
  const rawSort = firstParam(sp.sort);
  const sort: FeedSortMode = rawSort === 'terbaru' || rawSort === 'didukung' ? rawSort : 'trending';
  const category = firstParam(sp.kategori) || 'all';
  const status = firstParam(sp.status) || 'all';
  const query = firstParam(sp.q);

  const [feedData, stats] = await Promise.all([
    queryFeedReports({
      sort,
      categorySlug: category,
      regionSlug: slug,
      status: status as 'all' | 'active' | ReportStatus,
      query,
      includeSeed: true,
      viewerUserId: session?.userId ?? null,
      limit: 20,
      offset: 0,
    }),
    getStatistics({ includeSeed: false }),
  ]);

  const regionStat = stats.regions.find((r) => r.regionSlug === slug);
  if (!regionStat) notFound();

  return (
    <div>
      <RegionalHeader region={regionStat} />
      <FeedView
        initialData={feedData}
        currentSort={sort}
        currentCategory={category}
        currentRegion={slug}
        currentStatus={status}
        currentQuery={query}
        lockedRegionSlug={slug}
      />
    </div>
  );
}
