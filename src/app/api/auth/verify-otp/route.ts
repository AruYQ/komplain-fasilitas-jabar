import { NextResponse } from 'next/server';
import { getWebsiteUserPasswordFingerprint, verifyWebsiteOtp } from '@/lib/auth-users-store';
import {
  AUTH_SESSION_COOKIE_NAME,
  buildSessionCookieOptions,
  signSessionToken,
} from '@/lib/security/auth-crypto';
import {
  checkSubjectAndIpRateLimit,
  readJsonBodyLimited,
  rejectUnknownFields,
  stringField,
} from '@/lib/security/payload-validation';
import { assertSameOriginRequest } from '@/lib/security/request-guard';
import { genericErrorResponse, logSafeError, safeErrorResponse } from '@/lib/security/safe-errors';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  let email: string;
  let code: string;
  try {
    const body = await readJsonBodyLimited(request, { maxBytes: 4 * 1024 });
    rejectUnknownFields(body, ['email', 'code']);
    email = stringField(body, 'email', { required: true, maxLength: 254, label: 'email' })!;
    code = stringField(body, 'code', { required: true, maxLength: 12, label: 'kode OTP' })!;
  } catch (error) {
    return safeErrorResponse(error, { route: 'auth/verify-otp' });
  }

  const rateError = await checkSubjectAndIpRateLimit(request, {
    bucket: 'auth-verify-otp',
    ipLimit: 15,
    subjectLimit: 15,
    windowMs: 15 * 60 * 1000,
    subject: email,
    failClosedWhenDistributedUnavailable: true,
  });
  if (rateError) return rateError;

  try {
    if (isSupabaseConfigured() && process.env.NEXT_PUBLIC_USE_SUPABASE_EMAIL_AUTH === 'true') {
      const supabase = await createSupabaseServerClient();
      if (supabase) {
        const { data, error } = await supabase.auth.verifyOtp({
          email: email.trim().toLowerCase(),
          token: code.trim(),
          type: 'signup',
        });
        if (error || !data.user) {
          if (error) logSafeError('auth/verify-otp:supabase', error, 401);
          return genericErrorResponse('Kode OTP salah atau sudah kedaluwarsa.', 401, 'otp_invalid');
        }
        return NextResponse.json(
          { status: 'authenticated', mode: 'supabase' },
          { headers: { 'Cache-Control': 'no-store' } },
        );
      }
    }

    const user = await verifyWebsiteOtp({ email, code });
    const token = await signSessionToken({
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      provider: user.provider === 'google' ? 'google' : 'website',
      pwv: (await getWebsiteUserPasswordFingerprint(user.id)) ?? '',
    });

    const response = NextResponse.json(
      { status: 'authenticated', mode: 'local', user },
      { headers: { 'Cache-Control': 'no-store' } },
    );
    response.cookies.set(AUTH_SESSION_COOKIE_NAME, token, buildSessionCookieOptions());
    return response;
  } catch (error) {
    return safeErrorResponse(error, {
      route: 'auth/verify-otp',
      fallbackMessage: 'Gagal memverifikasi kode OTP. Coba lagi sebentar lagi.',
    });
  }
}
