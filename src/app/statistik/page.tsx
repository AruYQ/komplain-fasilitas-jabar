import { getStatistics } from '@/features/reports/repository';
import { StatsPageView } from '@/features/stats/StatsPageView';

export const dynamic = 'force-dynamic';

export default async function StatistikPage() {
  // Public statistics strictly exclude seed data (is_seed = false)
  const data = await getStatistics({ includeSeed: false });
  return <StatsPageView data={data} />;
}
