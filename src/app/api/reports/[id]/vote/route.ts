import { NextResponse } from 'next/server';
import { RepositoryError, toggleVote } from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import {
  BodyTooLargeError,
  assertSameOriginRequest,
  checkDistributedRateLimit,
  readBodyWithCap,
} from '@/lib/security/request-guard';

export const runtime = 'nodejs';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      {
        error: 'Masuk terlebih dahulu untuk memberi suara pada laporan.',
        code: 'vote_login_required',
      },
      { status: 401 },
    );
  }

  const rateError = await checkDistributedRateLimit(request, 'vote', 60, 60 * 1000, session.userId);
  if (rateError) return rateError;

  let direction: 1 | -1 = 1;
  try {
    const rawBody = new TextDecoder().decode(await readBodyWithCap(request, 4096));
    if (rawBody.trim().length > 0) {
      const parsed = JSON.parse(rawBody) as { direction?: unknown };
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return NextResponse.json(
          { error: 'Payload suara tidak valid.', code: 'invalid_payload' },
          { status: 400 },
        );
      }
      if (parsed && parsed.direction !== undefined) {
        if (parsed.direction !== 1 && parsed.direction !== -1) {
          return NextResponse.json(
            { error: 'Arah suara tidak valid. Gunakan 1 atau -1.', code: 'invalid_payload' },
            { status: 400 },
          );
        }
        direction = parsed.direction;
      }
    }
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      return NextResponse.json(
        { error: 'Ukuran payload melebihi batas aman.', code: 'payload_too_large' },
        { status: 413 },
      );
    }
    // A non-empty body that is not valid JSON must not silently become an
    // upvote toggle.
    return NextResponse.json(
      { error: 'Payload suara tidak valid.', code: 'invalid_payload' },
      { status: 400 },
    );
  }

  const { id } = await context.params;
  try {
    const result = await toggleVote(id, session.userId, direction, {
      username: session.username,
      displayName: session.displayName,
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json(
        { error: error.message, code: 'vote_failed' },
        { status: error.statusCode },
      );
    }
    return NextResponse.json(
      { error: 'Gagal memproses dukungan.', code: 'vote_failed' },
      { status: 500 },
    );
  }
}
