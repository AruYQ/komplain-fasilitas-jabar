import { NextResponse } from 'next/server';
import { RepositoryError, createContentFlag } from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import {
  assertSameOriginRequest,
  checkDistributedRateLimit,
  readJsonObjectBody,
} from '@/lib/security/request-guard';
import type { ContentReportTarget } from '@/lib/supabase/types';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      { error: 'Masuk terlebih dahulu untuk melaporkan konten.', code: 'flag_login_required' },
      { status: 401 },
    );
  }

  const rateError = await checkDistributedRateLimit(
    request,
    'flags',
    15,
    15 * 60 * 1000,
    session.userId,
  );
  if (rateError) return rateError;

  const parsed = await readJsonObjectBody(request, 16 * 1024);
  if (!parsed.ok) return parsed.response;
  const payload = parsed.body;
  if (typeof payload.targetId !== 'string' || typeof payload.reason !== 'string') {
    return NextResponse.json(
      { error: 'Target dan alasan aduan wajib berupa teks.', code: 'invalid_payload' },
      { status: 400 },
    );
  }

  const targetType = (
    typeof payload.targetType === 'string' ? payload.targetType : ''
  ) as ContentReportTarget;
  if (targetType !== 'report' && targetType !== 'comment') {
    return NextResponse.json(
      { error: 'Target aduan tidak valid.', code: 'invalid_payload' },
      { status: 400 },
    );
  }

  try {
    const flag = await createContentFlag({
      reporter: session,
      targetType,
      targetId: payload.targetId,
      reason: payload.reason,
    });
    return NextResponse.json(flag, { status: 201 });
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json(
        { error: error.message, code: 'flag_failed' },
        { status: error.statusCode },
      );
    }
    return NextResponse.json(
      { error: 'Gagal mengirim aduan konten.', code: 'flag_failed' },
      { status: 500 },
    );
  }
}
