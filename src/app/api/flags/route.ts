import { NextResponse } from 'next/server';
import { RepositoryError, createContentFlag } from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import { assertSameOriginRequest, checkDistributedRateLimit } from '@/lib/security/request-guard';
import type { ContentReportTarget } from '@/lib/supabase/types';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      { error: 'Masuk terlebih dahulu untuk melaporkan konten.' },
      { status: 401 },
    );
  }

  const rateError = await checkDistributedRateLimit(
    request,
    'flags',
    15,
    15 * 60 * 1000,
    session.userId,
  );
  if (rateError) return rateError;

  let payload: Record<string, unknown>;
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Payload tidak valid.' }, { status: 400 });
  }

  const targetType = String(payload.targetType ?? '') as ContentReportTarget;
  if (targetType !== 'report' && targetType !== 'comment') {
    return NextResponse.json({ error: 'Target aduan tidak valid.' }, { status: 400 });
  }

  try {
    const flag = await createContentFlag({
      reporter: session,
      targetType,
      targetId: String(payload.targetId ?? ''),
      reason: String(payload.reason ?? ''),
    });
    return NextResponse.json(flag, { status: 201 });
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal mengirim aduan konten.' }, { status: 500 });
  }
}
