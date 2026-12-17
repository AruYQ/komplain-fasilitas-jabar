import { NextResponse } from 'next/server';
import { RepositoryError, addComment } from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import { assertSameOriginRequest, checkDistributedRateLimit } from '@/lib/security/request-guard';

export const runtime = 'nodejs';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      { error: 'Masuk terlebih dahulu untuk mengirim komentar.' },
      { status: 401 },
    );
  }

  const rateError = await checkDistributedRateLimit(
    request,
    'comment',
    25,
    15 * 60 * 1000,
    session.userId,
  );
  if (rateError) return rateError;

  let payload: Record<string, unknown>;
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Payload komentar tidak valid.' }, { status: 400 });
  }

  const { id } = await context.params;
  try {
    const created = await addComment({
      reportId: id,
      author: session,
      body: String(payload.body ?? ''),
      parentId: typeof payload.parentId === 'string' ? payload.parentId : null,
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal menambahkan komentar.' }, { status: 500 });
  }
}
