import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ReportDetailView } from '@/features/reports/components/ReportDetailView';
import { getReportDetail } from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import { isModeratorRole } from '@/lib/dummy-personas-utils';
import { toSupabaseUserUuid } from '@/lib/supabase/uuid';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const report = await getReportDetail(id, null, false);
  if (!report) {
    return { title: 'Laporan Tidak Ditemukan — Komplain Jabar' };
  }

  const description = `${report.regionDisplayName} · ${report.categoryName} · ${report.body.slice(0, 140)}`;
  const previewImage = report.primaryPhoto?.storagePath;

  return {
    title: `${report.title} — ${report.regionDisplayName} | Komplain Jabar`,
    description,
    openGraph: {
      title: `${report.title} (${report.regionDisplayName})`,
      description,
      type: 'article',
      ...(previewImage ? { images: [{ url: previewImage, alt: report.title }] } : {}),
    },
    twitter: {
      card: previewImage ? 'summary_large_image' : 'summary',
      title: `${report.title} — ${report.regionDisplayName}`,
      description,
      ...(previewImage ? { images: [previewImage] } : {}),
    },
  };
}

export default async function ReportDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getServerSession();
  const report = await getReportDetail(id, session?.userId ?? null, isModeratorRole(session?.role));

  if (!report) notFound();

  const ownerSession =
    session &&
    (session.userId === report.authorId || toSupabaseUserUuid(session.userId) === report.authorId);

  return (
    <ReportDetailView
      key={report.id}
      initialReport={report}
      ownerSessionId={ownerSession ? session.userId : null}
    />
  );
}
