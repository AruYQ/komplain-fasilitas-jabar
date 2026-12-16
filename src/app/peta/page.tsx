import { MapPageView } from '@/features/map3d/MapPageView';
import { getStatistics } from '@/features/reports/repository';

export const dynamic = 'force-dynamic';

export default async function PetaPage() {
  const [realStats, seedStats] = await Promise.all([
    getStatistics({ includeSeed: false }),
    getStatistics({ includeSeed: true }),
  ]);

  return (
    <MapPageView
      realRegions={realStats.regions}
      withSeedRegions={seedStats.regions}
      realTotal={realStats.summary.totalReports}
    />
  );
}
