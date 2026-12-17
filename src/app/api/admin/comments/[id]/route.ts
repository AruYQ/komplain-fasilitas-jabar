import { NextResponse } from 'next/server';
import { RepositoryError, hideComment } from '@/features/reports/repository';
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
    'mod-comment',
    30,
    15 * 60 * 1000,
    session.userId,
    { sensitive: true },
  );
  if (rateError) return rateError;

  const parsed = await readJsonObjectBody(request, 8192);
  if (!parsed.ok) return parsed.response;
  const payload = parsed.body;
  if (typeof payload.reason !== 'string') {
    return NextResponse.json({ error: 'Alasan wajib berupa teks.' }, { status: 400 });
  }
  if (payload.action !== undefined && payload.action !== 'hide' && payload.action !== 'unhide') {
    return NextResponse.json({ error: 'Aksi moderasi tidak valid.' }, { status: 400 });
  }

  const { id } = await context.params;
  try {
    const updated = await hideComment({
      commentId: id,
      actor: session,
      reason: payload.reason,
      action: payload.action === 'unhide' ? 'unhide' : 'hide',
    });
    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal menyembunyikan komentar.' }, { status: 500 });
  }
}
