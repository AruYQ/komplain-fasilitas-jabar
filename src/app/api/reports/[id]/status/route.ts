import { NextResponse } from 'next/server';
import { RepositoryError, updateReportStatus } from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import type { ReportStatus } from '@/lib/constants';
import { assertSameOriginRequest, checkIpRateLimit } from '@/lib/security/request-guard';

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

  const rateError = checkIpRateLimit(request, 'mod-status', 60, 15 * 60 * 1000);
  if (rateError) return rateError;

  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: 'Autentikasi diperlukan.' }, { status: 401 });
  }

  let payload: Record<string, unknown>;
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Payload tidak valid.' }, { status: 400 });
  }

  const toStatus = String(payload.toStatus ?? '') as ReportStatus;
  if (!VALID_STATUSES.has(toStatus)) {
    return NextResponse.json({ error: 'Status tujuan tidak valid.' }, { status: 400 });
  }

  const { id } = await context.params;
  const rawProof = payload.proofPhoto as Record<string, unknown> | null | undefined;
  const proofPhoto =
    rawProof && typeof rawProof.storagePath === 'string' && typeof rawProof.thumbPath === 'string'
      ? {
          storagePath: rawProof.storagePath,
          thumbPath: rawProof.thumbPath,
          blurDataUrl: typeof rawProof.blurDataUrl === 'string' ? rawProof.blurDataUrl : undefined,
        }
      : null;

  try {
    const updated = await updateReportStatus({
      reportId: id,
      actor: session,
      toStatus,
      note: typeof payload.note === 'string' ? payload.note : null,
      proofPhoto,
    });
    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal memperbarui status.' }, { status: 500 });
  }
}
