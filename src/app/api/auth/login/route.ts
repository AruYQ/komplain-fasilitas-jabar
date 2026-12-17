import { NextResponse } from 'next/server';
import { AuthStoreError, loginWithWebsiteCredentials } from '@/lib/auth-users-store';
import {
  AUTH_SESSION_COOKIE_NAME,
  buildSessionCookieOptions,
  signSessionToken,
} from '@/lib/security/auth-crypto';
import { deliverOtpChallenge } from '@/lib/security/otp-mailer';
import { assertSameOriginRequest, checkDistributedRateLimit } from '@/lib/security/request-guard';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const rateError = await checkDistributedRateLimit(request, 'auth-login', 15, 15 * 60 * 1000);
  if (rateError) return rateError;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Payload login tidak valid.' }, { status: 400 });
  }

  const email = String(body.email ?? '');
  const password = String(body.password ?? '');
  const requireOtp2fa = body.requireOtp2fa === true;

  if (isSupabaseConfigured() && process.env.NEXT_PUBLIC_USE_SUPABASE_EMAIL_AUTH === 'true') {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error || !data.user) {
        return NextResponse.json(
          { error: error?.message ?? 'Email atau kata sandi salah.' },
          { status: 401 },
        );
      }
      return NextResponse.json({
        mode: 'supabase',
        status: 'authenticated',
      });
    }
  }

  try {
    const result = await loginWithWebsiteCredentials({ email, password, requireOtp2fa });
    if (result.status === 'otp_required') {
      const delivered = await deliverOtpChallenge({
        email: result.email,
        code: result.devOtpCode,
        purpose: 'login',
      });
      return NextResponse.json({
        mode: 'local',
        status: 'otp_required',
        email: result.email,
        otpExpiresInSec: result.otpExpiresInSec,
        otpDelivery: delivered.delivery,
        ...(delivered.sandboxReason ? { sandboxReason: delivered.sandboxReason } : {}),
        ...(delivered.devOtpCode ? { devOtpCode: delivered.devOtpCode } : {}),
      });
    }

    const token = await signSessionToken({
      userId: result.user.id,
      username: result.user.username,
      displayName: result.user.displayName,
      role: result.user.role,
      provider: result.user.provider === 'google' ? 'google' : 'website',
    });

    const response = NextResponse.json({
      mode: 'local',
      status: 'authenticated',
      user: result.user,
    });
    response.cookies.set(AUTH_SESSION_COOKIE_NAME, token, buildSessionCookieOptions());
    return response;
  } catch (error) {
    if (error instanceof AuthStoreError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal memproses login.' }, { status: 500 });
  }
}
