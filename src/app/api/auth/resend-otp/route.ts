import { NextResponse } from 'next/server';
import { AuthStoreError, resendWebsiteOtp } from '@/lib/auth-users-store';
import { validateEmailAddress } from '@/lib/email-address';
import { deliverOtpChallenge, OtpDeliveryError } from '@/lib/security/otp-mailer';
import {
  checkSubjectAndIpRateLimit,
  enumField,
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
  let purpose: 'register' | 'login';
  try {
    const body = await readJsonBodyLimited(request, { maxBytes: 4 * 1024 });
    rejectUnknownFields(body, ['email', 'purpose']);
    email = stringField(body, 'email', { required: true, maxLength: 254, label: 'email' })!;
    purpose =
      enumField(body, 'purpose', ['register', 'login'] as const, { label: 'tujuan OTP' }) ??
      'register';
  } catch (error) {
    return safeErrorResponse(error, { route: 'auth/resend-otp' });
  }

  const rateError = await checkSubjectAndIpRateLimit(request, {
    bucket: 'auth-resend-otp',
    ipLimit: 10,
    subjectLimit: 10,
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
  const normalizedEmail = emailCheck.email;
  // Same shape whether or not the account exists (anti-enumeration). The
  // resend cooldown for a real, recently-sent OTP still returns 429.
  const genericAccepted = () =>
    NextResponse.json(
      { email: normalizedEmail, otpExpiresInSec: 300, otpDelivery: 'generic' },
      { headers: { 'Cache-Control': 'no-store' } },
    );

  try {
    if (isSupabaseConfigured() && process.env.NEXT_PUBLIC_USE_SUPABASE_EMAIL_AUTH === 'true') {
      const supabase = await createSupabaseServerClient();
      if (supabase) {
        const { error } = await supabase.auth.resend({
          type: 'signup',
          email: normalizedEmail,
        });
        if (error) logSafeError('auth/resend-otp:supabase', error, 400);
        return genericAccepted();
      }
    }

    const result = await resendWebsiteOtp({ email, purpose });
    const delivered = await deliverOtpChallenge({
      email: result.email,
      code: result.devOtpCode,
      purpose,
    });
    return NextResponse.json(
      {
        email: result.email,
        otpExpiresInSec: result.otpExpiresInSec,
        otpDelivery: delivered.delivery,
        ...(delivered.sandboxReason ? { sandboxReason: delivered.sandboxReason } : {}),
        ...(delivered.devOtpCode ? { devOtpCode: delivered.devOtpCode } : {}),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    if (error instanceof OtpDeliveryError) {
      return genericErrorResponse(error.message, 503, error.code);
    }
    if (error instanceof AuthStoreError && error.code === 'account_not_found') {
      return genericAccepted();
    }
    return safeErrorResponse(error, {
      route: 'auth/resend-otp',
      fallbackMessage: 'Gagal mengirim ulang OTP. Coba lagi sebentar lagi.',
    });
  }
}
