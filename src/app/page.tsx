import { FeedView } from '@/features/reports/components/FeedView';
import { queryFeedReports } from '@/features/reports/repository';
import type { FeedSortMode } from '@/features/reports/types';
import { getServerSession } from '@/lib/auth-session';
import type { ReportStatus } from '@/lib/constants';

export const dynamic = 'force-dynamic';

interface HomePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const sp = await searchParams;
  const session = await getServerSession();

  const rawSort = firstParam(sp.sort);
  const sort: FeedSortMode = rawSort === 'terbaru' || rawSort === 'didukung' ? rawSort : 'trending';
  const category = firstParam(sp.kategori) || 'all';
  const region = firstParam(sp.daerah) || 'all';
  const status = firstParam(sp.status) || 'all';
  const query = firstParam(sp.q);

  const data = await queryFeedReports({
    sort,
    categorySlug: category,
    regionSlug: region,
    status: status as 'all' | 'active' | ReportStatus,
    query,
    includeSeed: true,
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
    />
  );
}
