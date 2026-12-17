import { getStatisticsCached } from '@/features/reports/repository';
import { StatsPageView } from '@/features/stats/StatsPageView';

export const dynamic = 'force-dynamic';

// Query count: ONE real-only statistics query for the initial render,
// shared with the layout via getStatisticsCached. Seed preview is fetched
// lazily by StatsPageView via /api/stats only when the explicit example
// toggle is switched on (and cached client-side).

export default async function StatistikPage() {
  const data = await getStatisticsCached(false);
  return <StatsPageView data={data} />;
}
