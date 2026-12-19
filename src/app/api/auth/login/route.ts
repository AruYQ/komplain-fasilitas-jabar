import { NextResponse } from 'next/server';
import {
  AuthStoreError,
  getWebsiteUserPasswordFingerprint,
  loginWithWebsiteCredentials,
} from '@/lib/auth-users-store';
import {
  AUTH_SESSION_COOKIE_NAME,
  buildSessionCookieOptions,
  signSessionToken,
} from '@/lib/security/auth-crypto';
import { validateEmailAddress } from '@/lib/email-address';
import { deliverOtpChallenge, OtpDeliveryError } from '@/lib/security/otp-mailer';
import {
  booleanField,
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
  let password: string;
  let requireOtp2fa: boolean;
  try {
    const body = await readJsonBodyLimited(request, { maxBytes: 8 * 1024 });
    rejectUnknownFields(body, ['email', 'password', 'requireOtp2fa']);
    email = stringField(body, 'email', { required: true, maxLength: 254, label: 'email' })!;
    password = stringField(body, 'password', {
      required: true,
      maxLength: 256,
      trim: false,
      label: 'kata sandi',
    })!;
    requireOtp2fa = booleanField(body, 'requireOtp2fa', { label: 'requireOtp2fa' }) ?? false;
  } catch (error) {
    return safeErrorResponse(error, { route: 'auth/login' });
  }

  const rateError = await checkSubjectAndIpRateLimit(request, {
    bucket: 'auth-login',
    ipLimit: 15,
    subjectLimit: 15,
    windowMs: 15 * 60 * 1000,
    subject: email,
    failClosedWhenDistributedUnavailable: true,
  });
  if (rateError) return rateError;

  const emailCheck = validateEmailAddress(email);
  if (!emailCheck.valid) {
    return genericErrorResponse(
      emailCheck.error ?? 'Format alamat email tidak valid.',
      400,
      'email_invalid',
    );
  }

  try {
    if (isSupabaseConfigured() && process.env.NEXT_PUBLIC_USE_SUPABASE_EMAIL_AUTH === 'true') {
      const supabase = await createSupabaseServerClient();
      if (supabase) {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });
        if (error || !data.user) {
          if (error) logSafeError('auth/login:supabase', error, 401);
          return genericErrorResponse('Email atau kata sandi salah.', 401, 'invalid_credentials');
        }
        return NextResponse.json(
          { mode: 'supabase', status: 'authenticated' },
          { headers: { 'Cache-Control': 'no-store' } },
        );
      }
    }

    const result = await loginWithWebsiteCredentials({ email, password, requireOtp2fa });
    if (result.status === 'otp_required') {
      const delivered = await deliverOtpChallenge({
        email: result.email,
        code: result.devOtpCode,
        purpose: 'login',
      });
      return NextResponse.json(
        {
          mode: 'local',
          status: 'otp_required',
          email: result.email,
          otpExpiresInSec: result.otpExpiresInSec,
          otpDelivery: delivered.delivery,
          emailVerified: result.emailVerified,
          ...(delivered.sandboxReason ? { sandboxReason: delivered.sandboxReason } : {}),
          ...(delivered.devOtpCode ? { devOtpCode: delivered.devOtpCode } : {}),
        },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const token = await signSessionToken({
      userId: result.user.id,
      username: result.user.username,
      displayName: result.user.displayName,
      role: result.user.role,
      provider: result.user.provider === 'google' ? 'google' : 'website',
      pwv: (await getWebsiteUserPasswordFingerprint(result.user.id)) ?? '',
    });

    const response = NextResponse.json(
      { mode: 'local', status: 'authenticated', user: result.user },
      { headers: { 'Cache-Control': 'no-store' } },
    );
    response.cookies.set(AUTH_SESSION_COOKIE_NAME, token, buildSessionCookieOptions());
    return response;
  } catch (error) {
    if (error instanceof OtpDeliveryError) {
      return genericErrorResponse(error.message, 503, error.code);
    }
    if (error instanceof AuthStoreError) {
      return safeErrorResponse(error, { route: 'auth/login' });
    }
    return safeErrorResponse(error, {
      route: 'auth/login',
      fallbackMessage: 'Gagal memproses login. Coba lagi sebentar lagi.',
    });
  }
}
