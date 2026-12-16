import { NextResponse } from 'next/server';
import { getReportDetail } from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import { isModeratorRole } from '@/lib/dummy-personas-utils';

export const runtime = 'nodejs';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const session = await getServerSession();
  const detail = await getReportDetail(id, session?.userId ?? null, isModeratorRole(session?.role));

  if (!detail) {
    return NextResponse.json({ error: 'Laporan tidak ditemukan.' }, { status: 404 });
  }
  return NextResponse.json(detail);
}
