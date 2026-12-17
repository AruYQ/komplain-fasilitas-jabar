import { NextResponse } from 'next/server';
import { RepositoryError, toggleVote } from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import { assertSameOriginRequest, checkDistributedRateLimit } from '@/lib/security/request-guard';

export const runtime = 'nodejs';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      { error: 'Masuk terlebih dahulu untuk memberi suara pada laporan.' },
      { status: 401 },
    );
  }

  const rateError = await checkDistributedRateLimit(request, 'vote', 60, 60 * 1000, session.userId);
  if (rateError) return rateError;

  let direction: 1 | -1 = 1;
  try {
    const rawBody = await request.text();
    if (rawBody.trim().length > 0) {
      const parsed = JSON.parse(rawBody) as { direction?: unknown };
      if (parsed && parsed.direction !== undefined) {
        if (parsed.direction !== 1 && parsed.direction !== -1) {
          return NextResponse.json(
            { error: 'Arah suara tidak valid. Gunakan 1 atau -1.' },
            { status: 400 },
          );
        }
        direction = parsed.direction;
      }
    }
  } catch {
    // Empty or non-JSON body safely defaults to upvote (1)
    direction = 1;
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
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal memproses dukungan.' }, { status: 500 });
  }
}
