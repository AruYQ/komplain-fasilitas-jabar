import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { FeedView } from '@/features/reports/components/FeedView';
import { getRegionRating, getStatistics, queryFeedReports } from '@/features/reports/repository';
import type { FeedSortMode } from '@/features/reports/types';
import { getServerSession } from '@/lib/auth-session';
import type { ReportStatus } from '@/lib/constants';
import { getRegionBySlug } from '@/lib/format';
import { RegionalHeader } from './RegionalHeader';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const regionMeta = getRegionBySlug(slug);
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

  const [feedData, stats, regionRating] = await Promise.all([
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
    getRegionRating(regionMeta.slug, session?.userId ?? null, true),
  ]);

  const regionStat = stats.regions.find((r) => r.regionSlug === slug);
  if (!regionStat) notFound();

  return (
    <div>
      <RegionalHeader
        region={regionStat}
        initialRating={regionRating}
        highlightReport={feedData.items[0] ?? null}
      />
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
