import { NextResponse } from 'next/server';
import {
  getFollowedRegions,
  RepositoryError,
  setFollowedRegions,
} from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import { assertSameOriginRequest, checkDistributedRateLimit } from '@/lib/security/request-guard';

export const runtime = 'nodejs';

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      { error: 'Masuk terlebih dahulu untuk melihat wilayah yang diikuti.' },
      { status: 401 },
    );
  }
  const regionSlugs = await getFollowedRegions(session.userId);
  return NextResponse.json({ regionSlugs });
}

export async function PUT(request: Request) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      { error: 'Masuk terlebih dahulu untuk mengikuti wilayah.' },
      { status: 401 },
    );
  }

  const rateError = await checkDistributedRateLimit(
    request,
    'followed-regions',
    60,
    15 * 60 * 1000,
    session.userId,
  );
  if (rateError) return rateError;

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const regionSlugs = payload?.regionSlugs;
  if (
    !Array.isArray(regionSlugs) ||
    regionSlugs.length > 27 ||
    regionSlugs.some((slug) => typeof slug !== 'string' || slug.length > 64)
  ) {
    return NextResponse.json({ error: 'Daftar wilayah tidak valid.' }, { status: 400 });
  }

  try {
    const saved = await setFollowedRegions(session.userId, regionSlugs as string[]);
    return NextResponse.json({ regionSlugs: saved });
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal menyimpan wilayah yang diikuti.' }, { status: 500 });
  }
}
