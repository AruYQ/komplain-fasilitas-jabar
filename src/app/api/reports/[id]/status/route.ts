import { NextResponse } from 'next/server';
import { RepositoryError, updateReportStatus } from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import type { ReportStatus } from '@/lib/constants';
import { assertSessionPermission } from '@/lib/security/rbac';
import {
  assertSameOriginRequest,
  checkDistributedRateLimit,
  readJsonObjectBody,
} from '@/lib/security/request-guard';

export const runtime = 'nodejs';

const VALID_STATUSES = new Set<ReportStatus>([
  'baru',
  'terverifikasi',
  'ditangani',
  'selesai',
  'disembunyikan',
]);

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const session = await getServerSession();
  // Server-side permission gate: hide/status changes need moderator or
  // admin, whatever the client UI shows. Google and website sessions
  // carry the same stored profile role into this check.
  const guard = assertSessionPermission(session, 'mod:hide');
  if (!guard.ok) {
    return NextResponse.json(
      { error: guard.error, code: guard.status === 401 ? 'unauthenticated' : 'forbidden' },
      { status: guard.status },
    );
  }
  const rateError = await checkDistributedRateLimit(
    request,
    'mod-status',
    30,
    15 * 60 * 1000,
    guard.session.userId,
    { sensitive: true },
  );
  if (rateError) return rateError;

  const parsed = await readJsonObjectBody(request, 16 * 1024);
  if (!parsed.ok) return parsed.response;
  const payload = parsed.body;
  if (payload.note !== undefined && payload.note !== null && typeof payload.note !== 'string') {
    return NextResponse.json(
      { error: 'Catatan status tidak valid.', code: 'invalid_payload' },
      { status: 400 },
    );
  }
  if (
    payload.proofPhoto !== undefined &&
    payload.proofPhoto !== null &&
    (typeof payload.proofPhoto !== 'object' || Array.isArray(payload.proofPhoto))
  ) {
    return NextResponse.json(
      { error: 'Foto bukti tidak valid.', code: 'photo_invalid' },
      { status: 400 },
    );
  }

  const toStatus = (typeof payload.toStatus === 'string' ? payload.toStatus : '') as ReportStatus;
  if (!VALID_STATUSES.has(toStatus)) {
    return NextResponse.json(
      { error: 'Status tujuan tidak valid.', code: 'status_transition_invalid' },
      { status: 400 },
    );
  }

  const { id } = await context.params;
  const rawProof = payload.proofPhoto as Record<string, unknown> | null | undefined;
  if (
    rawProof &&
    (typeof rawProof.storagePath !== 'string' ||
      typeof rawProof.thumbPath !== 'string' ||
      (rawProof.blurDataUrl !== undefined && typeof rawProof.blurDataUrl !== 'string'))
  ) {
    return NextResponse.json(
      { error: 'Foto bukti tidak valid.', code: 'photo_invalid' },
      { status: 400 },
    );
  }
  const proofPhoto = rawProof
    ? {
        storagePath: rawProof.storagePath as string,
        thumbPath: rawProof.thumbPath as string,
        blurDataUrl: rawProof.blurDataUrl as string | undefined,
      }
    : null;

  try {
    const updated = await updateReportStatus({
      reportId: id,
      actor: guard.session,
      toStatus,
      note: typeof payload.note === 'string' ? payload.note : null,
      proofPhoto,
    });
    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json(
        { error: error.message, code: error.code ?? 'status_update_failed' },
        { status: error.statusCode },
      );
    }
    return NextResponse.json(
      { error: 'Gagal memperbarui status.', code: 'status_update_failed' },
      { status: 500 },
    );
  }
}
