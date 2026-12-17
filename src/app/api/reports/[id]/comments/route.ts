import { NextResponse } from 'next/server';
import { RepositoryError, addComment } from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import {
  assertSameOriginRequest,
  checkDistributedRateLimit,
  readJsonObjectBody,
} from '@/lib/security/request-guard';

export const runtime = 'nodejs';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      { error: 'Masuk terlebih dahulu untuk mengirim komentar.', code: 'comment_login_required' },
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

  const parsed = await readJsonObjectBody(request, 16 * 1024);
  if (!parsed.ok) return parsed.response;
  const payload = parsed.body;
  if (typeof payload.body !== 'string') {
    return NextResponse.json(
      { error: 'Isi komentar wajib berupa teks.', code: 'invalid_payload' },
      { status: 400 },
    );
  }
  if (
    payload.parentId !== undefined &&
    payload.parentId !== null &&
    typeof payload.parentId !== 'string'
  ) {
    return NextResponse.json(
      { error: 'Komentar induk tidak valid.', code: 'invalid_payload' },
      { status: 400 },
    );
  }

  const { id } = await context.params;
  try {
    const created = await addComment({
      reportId: id,
      author: session,
      body: payload.body,
      parentId: typeof payload.parentId === 'string' ? payload.parentId : null,
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json(
        { error: error.message, code: 'comment_failed' },
        { status: error.statusCode },
      );
    }
    return NextResponse.json(
      { error: 'Gagal menambahkan komentar.', code: 'comment_failed' },
      { status: 500 },
    );
  }
}
