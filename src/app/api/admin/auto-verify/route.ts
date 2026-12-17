import { NextResponse } from 'next/server';
import { RepositoryError, runAutoVerificationSweep } from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import { assertSameOriginRequest, checkDistributedRateLimit } from '@/lib/security/request-guard';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: 'Autentikasi diperlukan.' }, { status: 401 });
  }
  const rateError = await checkDistributedRateLimit(
    request,
    'mod-auto-verify',
    10,
    15 * 60 * 1000,
    session.userId,
    { sensitive: true },
  );
  if (rateError) return rateError;

  try {
    const result = await runAutoVerificationSweep(session);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal menjalankan verifikasi otomatis.' }, { status: 500 });
  }
}
