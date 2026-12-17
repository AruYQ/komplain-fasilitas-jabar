import { NextResponse } from 'next/server';
import {
  getReportDetail,
  RepositoryError,
  updateReportContent,
} from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import { isModeratorRole } from '@/lib/dummy-personas-utils';

import {
  assertSameOriginRequest,
  checkDistributedRateLimit,
  readJsonObjectBody,
} from '@/lib/security/request-guard';

export const runtime = 'nodejs';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const session = await getServerSession();
  let detail;
  try {
    detail = await getReportDetail(id, session?.userId ?? null, isModeratorRole(session?.role));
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

  if (!detail) {
    return NextResponse.json(
      { error: 'Laporan tidak ditemukan.', code: 'report_not_found' },
      { status: 404 },
    );
  }
  return NextResponse.json(detail);
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      { error: 'Masuk dahulu untuk mengedit laporan.', code: 'report_edit_login_required' },
      { status: 401 },
    );
  }
  const limited = await checkDistributedRateLimit(
    request,
    'edit-report',
    15,
    60_000,
    session.userId,
  );
  if (limited) return limited;

  const parsed = await readJsonObjectBody(request, 64 * 1024);
  if (!parsed.ok) return parsed.response;
  const { title, body, expectedUpdatedAt } = parsed.body;
  if (
    typeof title !== 'string' ||
    typeof body !== 'string' ||
    typeof expectedUpdatedAt !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T/.test(expectedUpdatedAt) ||
    !Number.isFinite(Date.parse(expectedUpdatedAt))
  ) {
    return NextResponse.json(
      { error: 'Data perubahan laporan tidak valid.', code: 'invalid_payload' },
      { status: 400 },
    );
  }

  // photos omitted/null = unchanged; an array is the desired final set of
  // initial photos. Shape checks mirror create; ownership of new entries
  // is enforced by the upload-registry claim inside the store/RPC, and
  // entries that are already this report's photos are kept as-is.
  let photos: Array<{ storagePath: string; thumbPath: string; blurDataUrl?: string }> | null = null;
  if (parsed.body.photos !== undefined && parsed.body.photos !== null) {
    if (!Array.isArray(parsed.body.photos)) {
      return NextResponse.json(
        { error: 'Field photos harus berupa array.', code: 'invalid_payload' },
        { status: 400 },
      );
    }
    if (parsed.body.photos.length > 3) {
      return NextResponse.json(
        { error: 'Maksimal 3 foto awal per laporan.', code: 'invalid_payload' },
        { status: 400 },
      );
    }
    photos = [];
    for (const photo of parsed.body.photos as unknown[]) {
      if (!photo || typeof photo !== 'object' || Array.isArray(photo)) {
        return NextResponse.json(
          { error: 'Setiap foto harus berupa objek.', code: 'invalid_payload' },
          { status: 400 },
        );
      }
      const record = photo as Record<string, unknown>;
      if (typeof record.storagePath !== 'string' || typeof record.thumbPath !== 'string') {
        return NextResponse.json(
          { error: 'Path foto tidak valid.', code: 'invalid_payload' },
          { status: 400 },
        );
      }
      if (record.blurDataUrl !== undefined && typeof record.blurDataUrl !== 'string') {
        return NextResponse.json(
          { error: 'Blur foto tidak valid.', code: 'invalid_payload' },
          { status: 400 },
        );
      }
      photos.push({
        storagePath: record.storagePath,
        thumbPath: record.thumbPath,
        blurDataUrl: record.blurDataUrl as string | undefined,
      });
    }
  }

  const { id } = await context.params;
  try {
    const content = await updateReportContent({
      reportId: id,
      actorId: session.userId,
      expectedUpdatedAt,
      title,
      body,
      photos,
    });
    return NextResponse.json(content);
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json(
        { error: error.message, code: 'report_update_failed' },
        { status: error.statusCode },
      );
    }
    return NextResponse.json(
      { error: 'Gagal menyimpan perubahan laporan.', code: 'report_update_failed' },
      { status: 500 },
    );
  }
}
