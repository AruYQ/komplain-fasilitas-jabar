import { NextResponse } from 'next/server';
import {
  getReportDetail,
  RepositoryError,
  updateReportContent,
} from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import { isModeratorRole } from '@/lib/dummy-personas-utils';

import { assertSameOriginRequest, checkDistributedRateLimit } from '@/lib/security/request-guard';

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

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: 'Masuk dahulu untuk mengedit laporan.' }, { status: 401 });
  }
  const limited = await checkDistributedRateLimit(
    request,
    'edit-report',
    15,
    60_000,
    session.userId,
  );
  if (limited) return limited;

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const { title, body, expectedUpdatedAt } = payload ?? {};
  if (
    typeof title !== 'string' ||
    typeof body !== 'string' ||
    typeof expectedUpdatedAt !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T/.test(expectedUpdatedAt) ||
    !Number.isFinite(Date.parse(expectedUpdatedAt))
  ) {
    return NextResponse.json({ error: 'Data perubahan laporan tidak valid.' }, { status: 400 });
  }

  const { id } = await context.params;
  try {
    const content = await updateReportContent({
      reportId: id,
      actorId: session.userId,
      expectedUpdatedAt,
      title,
      body,
    });
    return NextResponse.json(content);
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal menyimpan perubahan laporan.' }, { status: 500 });
  }
}
