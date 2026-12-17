import { NextResponse } from 'next/server';
import { RepositoryError, reviewContentFlag } from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import {
  assertSameOriginRequest,
  checkDistributedRateLimit,
  readJsonObjectBody,
} from '@/lib/security/request-guard';

export const runtime = 'nodejs';

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: 'Autentikasi diperlukan.' }, { status: 401 });
  }
  const rateError = await checkDistributedRateLimit(
    request,
    'mod-flag',
    30,
    15 * 60 * 1000,
    session.userId,
    { sensitive: true },
  );
  if (rateError) return rateError;

  const parsed = await readJsonObjectBody(request, 8192);
  if (!parsed.ok) return parsed.response;
  const payload = parsed.body;
  if (
    payload.reason !== undefined &&
    payload.reason !== null &&
    typeof payload.reason !== 'string'
  ) {
    return NextResponse.json({ error: 'Alasan tinjauan tidak valid.' }, { status: 400 });
  }

  const state =
    payload.state === 'reviewed' || payload.state === 'dismissed' ? payload.state : null;
  if (!state) {
    return NextResponse.json(
      { error: 'Status tinjauan harus reviewed atau dismissed.' },
      { status: 400 },
    );
  }

  const { id } = await context.params;
  try {
    const updated = await reviewContentFlag({
      flagId: id,
      actor: session,
      state,
      reason: (payload.reason as string | null | undefined) ?? null,
    });
    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal memperbarui aduan.' }, { status: 500 });
  }
}
