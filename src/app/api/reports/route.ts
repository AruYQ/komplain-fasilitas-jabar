import { NextResponse } from 'next/server';
import { RepositoryError, createReport, queryFeedReports } from '@/features/reports/repository';
import type { FeedSortMode } from '@/features/reports/types';
import { getServerSession } from '@/lib/auth-session';
import type { ReportStatus } from '@/lib/constants';
import { assertSameOriginRequest, checkDistributedRateLimit } from '@/lib/security/request-guard';

export const runtime = 'nodejs';

function parseSort(value: string | null): FeedSortMode {
  if (value === 'terbaru' || value === 'didukung') return value;
  return 'trending';
}

export async function GET(request: Request) {
  const rateError = await checkDistributedRateLimit(request, 'reports-read', 90, 60 * 1000);
  if (rateError) return rateError;

  const { searchParams } = new URL(request.url);
  const session = await getServerSession();

  const sort = parseSort(searchParams.get('sort'));
  const categorySlug = searchParams.get('kategori') ?? undefined;
  const regionSlug = searchParams.get('daerah') ?? undefined;
  const authorParam = searchParams.get('author');
  const authorId = authorParam === 'me' ? (session?.userId ?? '__guest__') : undefined;
  const rawStatus = searchParams.get('status') ?? 'all';
  const query = searchParams.get('q') ?? undefined;
  const includeSeed = searchParams.get('seed') !== '0';
  const limit = Math.min(50, Math.max(1, Number(searchParams.get('limit') ?? '20') || 20));
  const offset = Math.max(0, Number(searchParams.get('offset') ?? '0') || 0);

  const result = await queryFeedReports({
    sort,
    categorySlug,
    regionSlug,
    authorId,
    status: rawStatus as 'all' | 'active' | ReportStatus,
    query,
    includeSeed,
    viewerUserId: session?.userId ?? null,
    limit,
    offset,
  });

  return NextResponse.json(result);
}

export async function POST(request: Request) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      { error: 'Silakan masuk terlebih dahulu untuk membuat laporan.' },
      { status: 401 },
    );
  }

  const rateError = await checkDistributedRateLimit(
    request,
    'create-report',
    10,
    15 * 60 * 1000,
    session.userId,
  );
  if (rateError) return rateError;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Payload JSON tidak valid.' }, { status: 400 });
  }

  try {
    const created = await createReport({
      author: session,
      title: String(body.title ?? ''),
      body: String(body.body ?? ''),
      regionSlug: String(body.regionSlug ?? ''),
      categorySlug: String(body.categorySlug ?? ''),
      districtName: typeof body.districtName === 'string' ? body.districtName : null,
      locationLabel: typeof body.locationLabel === 'string' ? body.locationLabel : null,
      photos: Array.isArray(body.photos)
        ? body.photos.map((p: Record<string, unknown>) => ({
            storagePath: String(p.storagePath ?? ''),
            thumbPath: String(p.thumbPath ?? ''),
            blurDataUrl: typeof p.blurDataUrl === 'string' ? p.blurDataUrl : undefined,
            kind: 'awal' as const,
          }))
        : [],
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal menerbitkan laporan.' }, { status: 500 });
  }
}
