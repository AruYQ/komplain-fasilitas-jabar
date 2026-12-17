import { NextResponse } from 'next/server';
import { RepositoryError, reviewContentFlag } from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import { assertSameOriginRequest, checkIpRateLimit } from '@/lib/security/request-guard';

export const runtime = 'nodejs';

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const rateError = checkIpRateLimit(request, 'mod-flag', 60, 15 * 60 * 1000);
  if (rateError) return rateError;

  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: 'Autentikasi diperlukan.' }, { status: 401 });
  }

  let payload: Record<string, unknown>;
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Payload tidak valid.' }, { status: 400 });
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
    const updated = await reviewContentFlag({ flagId: id, actor: session, state });
    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal memperbarui aduan.' }, { status: 500 });
  }
}
