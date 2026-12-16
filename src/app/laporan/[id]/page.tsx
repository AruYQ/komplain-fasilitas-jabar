import { notFound } from 'next/navigation';
import { ReportDetailView } from '@/features/reports/components/ReportDetailView';
import { getReportDetail } from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import { isModeratorRole } from '@/lib/dummy-personas-utils';

export const dynamic = 'force-dynamic';

export default async function ReportDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getServerSession();
  const report = await getReportDetail(id, session?.userId ?? null, isModeratorRole(session?.role));

  if (!report) notFound();

  return <ReportDetailView initialReport={report} />;
}
