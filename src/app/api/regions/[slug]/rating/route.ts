import { NextResponse } from 'next/server';
import {
  RepositoryError,
  getRegionRating,
  submitRegionRating,
} from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import {
  assertSameOriginRequest,
  checkDistributedRateLimit,
  readJsonObjectBody,
} from '@/lib/security/request-guard';

export const runtime = 'nodejs';

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const { searchParams } = new URL(request.url);
  const includeSeed = searchParams.get('includeSeed') !== 'false';
  const session = await getServerSession();

  try {
    const summary = await getRegionRating(slug, session?.userId ?? null, includeSeed);
    return NextResponse.json(summary);
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json(
        { error: error.message, code: 'rating_load_failed' },
        { status: error.statusCode },
      );
    }
    return NextResponse.json(
      { error: 'Gagal memuat rating wilayah.', code: 'rating_load_failed' },
      { status: 500 },
    );
  }
}

export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      {
        error: 'Masuk terlebih dahulu untuk memberi rating wilayah.',
        code: 'rating_login_required',
      },
      { status: 401 },
    );
  }

  const rateError = await checkDistributedRateLimit(
    request,
    'region-rating',
    30,
    15 * 60 * 1000,
    session.userId,
  );
  if (rateError) return rateError;

  const { slug } = await context.params;
  let note: string | null = null;

  const parsed = await readJsonObjectBody(request, 8192);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  if (typeof body.score !== 'number' || !Number.isFinite(body.score)) {
    return NextResponse.json(
      { error: 'Nilai rating wajib diisi (1–5).', code: 'invalid_payload' },
      { status: 400 },
    );
  }
  const score = body.score;
  if (body.note !== undefined && body.note !== null && typeof body.note !== 'string') {
    return NextResponse.json(
      { error: 'Catatan rating tidak valid.', code: 'invalid_payload' },
      { status: 400 },
    );
  }
  note = (body.note as string | null | undefined) ?? null;

  try {
    const summary = await submitRegionRating(slug, session.userId, score, note);
    return NextResponse.json(summary);
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json(
        { error: error.message, code: 'rating_failed' },
        { status: error.statusCode },
      );
    }
    return NextResponse.json(
      { error: 'Gagal menyimpan rating wilayah.', code: 'rating_failed' },
      { status: 500 },
    );
  }
}
