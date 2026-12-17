import { NextResponse } from 'next/server';
import { RepositoryError, createReport, queryFeedReports } from '@/features/reports/repository';
import { parseSeedVisibility } from '@/features/reports/shared';
import type { FeedSortMode } from '@/features/reports/types';
import { getServerSession } from '@/lib/auth-session';
import type { ReportStatus } from '@/lib/constants';
import {
  assertSameOriginRequest,
  checkDistributedRateLimit,
  readJsonObjectBody,
} from '@/lib/security/request-guard';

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
  const rawStatusInput = (searchParams.get('status') ?? 'all').toLowerCase();
  const rawStatus = ['all', 'active', 'baru', 'terverifikasi', 'ditangani', 'selesai'].includes(
    rawStatusInput,
  )
    ? rawStatusInput
    : 'all';
  const query = searchParams.get('q') ?? undefined;
  // Same seed contract as the feed pages: contoh/seed/includeSeed aliases,
  // 0/false/tidak hide examples, absent includes labelled examples.
  const { includeSeed } = parseSeedVisibility((name) => searchParams.get(name));
  const limitParam = Number(searchParams.get('limit'));
  const limit =
    Number.isFinite(limitParam) && limitParam > 0 ? Math.min(50, Math.floor(limitParam)) : 20;
  const offsetParam = Number(searchParams.get('offset'));
  const offset = Number.isFinite(offsetParam) && offsetParam > 0 ? Math.floor(offsetParam) : 0;

  let result;
  try {
    result = await queryFeedReports({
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
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json(
        { error: error.message, code: 'report_load_failed' },
        { status: error.statusCode },
      );
    }
    return NextResponse.json(
      { error: 'Gagal memuat laporan.', code: 'report_load_failed' },
      { status: 500 },
    );
  }

  return NextResponse.json(result);
}

export async function POST(request: Request) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      {
        error: 'Silakan masuk terlebih dahulu untuk membuat laporan.',
        code: 'report_login_required',
      },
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

  const parsed = await readJsonObjectBody(request, 64 * 1024);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  const badRequest = (message: string) =>
    NextResponse.json({ error: message, code: 'invalid_payload' }, { status: 400 });
  for (const field of ['title', 'body', 'regionSlug', 'categorySlug'] as const) {
    if (typeof body[field] !== 'string') return badRequest(`Field ${field} wajib berupa teks.`);
  }
  for (const field of ['districtName', 'locationLabel'] as const) {
    if (body[field] !== undefined && body[field] !== null && typeof body[field] !== 'string') {
      return badRequest(`Field ${field} tidak valid.`);
    }
  }
  if (body.photos !== undefined && !Array.isArray(body.photos)) {
    return badRequest('Field photos harus berupa array.');
  }
  const rawPhotos = (body.photos ?? []) as unknown[];
  if (rawPhotos.length > 3) return badRequest('Maksimal 3 foto awal per laporan.');
  const photos: Array<{
    storagePath: string;
    thumbPath: string;
    blurDataUrl?: string;
    kind: 'awal';
  }> = [];
  for (const photo of rawPhotos) {
    if (!photo || typeof photo !== 'object' || Array.isArray(photo)) {
      return badRequest('Setiap foto harus berupa objek.');
    }
    const record = photo as Record<string, unknown>;
    if (typeof record.storagePath !== 'string' || typeof record.thumbPath !== 'string') {
      return badRequest('Path foto tidak valid.');
    }
    if (record.blurDataUrl !== undefined && typeof record.blurDataUrl !== 'string') {
      return badRequest('Blur foto tidak valid.');
    }
    photos.push({
      storagePath: record.storagePath,
      thumbPath: record.thumbPath,
      blurDataUrl: record.blurDataUrl as string | undefined,
      kind: 'awal',
    });
  }

  try {
    const created = await createReport({
      author: session,
      title: body.title as string,
      body: body.body as string,
      regionSlug: body.regionSlug as string,
      categorySlug: body.categorySlug as string,
      districtName: (body.districtName as string | null | undefined) ?? null,
      locationLabel: (body.locationLabel as string | null | undefined) ?? null,
      photos,
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json(
        { error: error.message, code: 'report_create_failed' },
        { status: error.statusCode },
      );
    }
    return NextResponse.json(
      { error: 'Gagal menerbitkan laporan.', code: 'report_create_failed' },
      { status: 500 },
    );
  }
}
