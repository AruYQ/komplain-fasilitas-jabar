import { NextResponse } from 'next/server';
import {
  RepositoryError,
  getRegionRating,
  submitRegionRating,
} from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import { assertSameOriginRequest, checkDistributedRateLimit } from '@/lib/security/request-guard';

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
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal memuat rating wilayah.' }, { status: 500 });
  }
}

export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      { error: 'Masuk terlebih dahulu untuk memberi rating wilayah.' },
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
  let score: number;
  let note: string | null = null;

  try {
    const body = (await request.json()) as { score?: unknown; note?: unknown };
    if (typeof body.score !== 'number') {
      return NextResponse.json({ error: 'Nilai rating wajib diisi (1–5).' }, { status: 400 });
    }
    score = body.score;
    if (typeof body.note === 'string') {
      note = body.note;
    }
  } catch {
    return NextResponse.json({ error: 'Format payload rating tidak valid.' }, { status: 400 });
  }

  try {
    const summary = await submitRegionRating(slug, session.userId, score, note);
    return NextResponse.json(summary);
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal menyimpan rating wilayah.' }, { status: 500 });
  }
}
