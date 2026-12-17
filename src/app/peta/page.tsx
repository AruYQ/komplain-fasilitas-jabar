import { MapPageView } from '@/features/map3d/MapPageView';
import { getStatisticsCached } from '@/features/reports/repository';

export const dynamic = 'force-dynamic';

// Query count: ONE real-only statistics query for the initial render,
// shared with the layout via getStatisticsCached. Seed regions load lazily
// via /api/stats?includeSeed=true only when the explicit "+ Contoh" toggle
// is used, and are labelled as examples in MapPageView.

export default async function PetaPage() {
  const realStats = await getStatisticsCached(false);

  return <MapPageView realRegions={realStats.regions} realTotal={realStats.summary.totalReports} />;
}
