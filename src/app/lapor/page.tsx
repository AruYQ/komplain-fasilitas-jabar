import { CreateReportForm } from '@/features/reports/components/CreateReportForm';

export const dynamic = 'force-dynamic';

export default async function LaporPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const rawDaerah = Array.isArray(sp.daerah) ? sp.daerah[0] : sp.daerah;
  return <CreateReportForm initialRegionSlug={rawDaerah} />;
}
