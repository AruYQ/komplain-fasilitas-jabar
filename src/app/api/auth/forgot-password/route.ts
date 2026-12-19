import { NextResponse } from 'next/server';
import { requestPasswordReset } from '@/lib/auth-users-store';
import { validateEmailAddress } from '@/lib/email-address';
import {
  deliverOtpChallenge,
  isOtpDeliveryConfigured,
  otpSandboxAllowed,
} from '@/lib/security/otp-mailer';
import {
  checkSubjectAndIpRateLimit,
  enumField,
  readJsonBodyLimited,
  rejectUnknownFields,
  stringField,
} from '@/lib/security/payload-validation';
import { assertSameOriginRequest } from '@/lib/security/request-guard';
import { genericErrorResponse, logSafeError, safeErrorResponse } from '@/lib/security/safe-errors';

export const runtime = 'nodejs';

/**
 * Password-reset request. The response is intentionally identical whether
 * the email is unknown, unverified, Google-only, inside the resend
 * cooldown, or a code was just sent — it must never reveal whether an
 * account exists. The only distinguishable failures are a malformed email,
 * rate limiting, and a globally unconfigured mailer (checked before any
 * account lookup, so it leaks nothing about the address).
 */
export async function POST(request: Request) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  let email: string;
  let locale: 'id' | 'en';
  try {
    const body = await readJsonBodyLimited(request, { maxBytes: 4 * 1024 });
    rejectUnknownFields(body, ['email', 'locale']);
    email = stringField(body, 'email', { required: true, maxLength: 254, label: 'email' })!;
    locale = enumField(body, 'locale', ['id', 'en'] as const, { label: 'bahasa' }) ?? 'id';
  } catch (error) {
    return safeErrorResponse(error, { route: 'auth/forgot-password' });
  }

  const rateError = await checkSubjectAndIpRateLimit(request, {
    bucket: 'auth-forgot-password',
    ipLimit: 10,
    subjectLimit: 5,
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

  if (!isOtpDeliveryConfigured() && !otpSandboxAllowed()) {
    return genericErrorResponse(
      'Pengiriman email belum tersedia. Coba lagi nanti atau hubungi pengelola.',
      503,
      'otp_delivery_unavailable',
    );
  }

  const genericAccepted = (extra?: Record<string, unknown>) =>
    NextResponse.json(
      {
        status: 'accepted',
        email: emailCheck.email,
        expiresInSec: 15 * 60,
        resendCooldownSec: 60,
        ...extra,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );

  try {
    const result = await requestPasswordReset({ email: emailCheck.email });
    if (result.sent) {
      try {
        const delivered = await deliverOtpChallenge({
          email: result.email,
          code: result.code,
          purpose: 'reset',
          displayName: result.displayName,
          locale,
        });
        // Sandbox code is only ever returned outside production with the
        // explicit sandbox flag (see otp-mailer); production stays generic.
        if (delivered.devOtpCode) {
          return genericAccepted({ devOtpCode: delivered.devOtpCode });
        }
      } catch (error) {
        // A per-recipient delivery failure must not become an account
        // oracle; log safely and keep the generic response.
        logSafeError('auth/forgot-password:deliver', error, 503);
      }
    }
    return genericAccepted();
  } catch (error) {
    return safeErrorResponse(error, {
      route: 'auth/forgot-password',
      fallbackMessage: 'Permintaan reset belum dapat diproses. Coba lagi sebentar lagi.',
    });
  }
}
