import { NextResponse } from 'next/server';
import { AuthStoreError, resetPasswordWithOtp } from '@/lib/auth-users-store';
import {
  checkSubjectAndIpRateLimit,
  readJsonBodyLimited,
  rejectUnknownFields,
  stringField,
} from '@/lib/security/payload-validation';
import { assertSameOriginRequest } from '@/lib/security/request-guard';
import { safeErrorResponse } from '@/lib/security/safe-errors';

export const runtime = 'nodejs';

/**
 * Completes a password reset with the emailed 6-digit code. No session is
 * issued here: the user signs in with the new password, and every session
 * token issued before the reset is invalidated by the password-fingerprint
 * check in getServerSession.
 */
export async function POST(request: Request) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  let email: string;
  let code: string;
  let password: string;
  try {
    const body = await readJsonBodyLimited(request, { maxBytes: 8 * 1024 });
    rejectUnknownFields(body, ['email', 'code', 'password']);
    email = stringField(body, 'email', { required: true, maxLength: 254, label: 'email' })!;
    code = stringField(body, 'code', { required: true, maxLength: 12, label: 'kode reset' })!;
    password = stringField(body, 'password', {
      required: true,
      maxLength: 256,
      trim: false,
      label: 'kata sandi baru',
    })!;
  } catch (error) {
    return safeErrorResponse(error, { route: 'auth/reset-password' });
  }

  const rateError = await checkSubjectAndIpRateLimit(request, {
    bucket: 'auth-reset-password',
    ipLimit: 15,
    subjectLimit: 15,
    windowMs: 15 * 60 * 1000,
    subject: email,
    failClosedWhenDistributedUnavailable: true,
  });
  if (rateError) return rateError;

  try {
    await resetPasswordWithOtp({ email, code, newPassword: password });
    return NextResponse.json(
      { status: 'password_reset' },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    if (error instanceof AuthStoreError) {
      return safeErrorResponse(error, { route: 'auth/reset-password' });
    }
    return safeErrorResponse(error, {
      route: 'auth/reset-password',
      fallbackMessage: 'Reset kata sandi gagal. Coba lagi sebentar lagi.',
    });
  }
}
