import { NextResponse } from 'next/server';
import { AuthStoreError, registerWebsiteUser } from '@/lib/auth-users-store';
import { getRegionBySlug } from '@/lib/format';
import { validateEmailAddress } from '@/lib/email-address';
import { deliverOtpChallenge, OtpDeliveryError } from '@/lib/security/otp-mailer';
import {
  PayloadValidationError,
  booleanField,
  checkSubjectAndIpRateLimit,
  readJsonBodyLimited,
  rejectUnknownFields,
  sanitizeDisplayName,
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
  let displayName: string;
  let username: string;
  let regionSlug: string | undefined;
  let termsAccepted: boolean;
  try {
    const body = await readJsonBodyLimited(request, { maxBytes: 8 * 1024 });
    rejectUnknownFields(body, [
      'email',
      'password',
      'displayName',
      'username',
      'regionSlug',
      'termsAccepted',
    ]);
    email = stringField(body, 'email', { required: true, maxLength: 254, label: 'email' })!;
    password = stringField(body, 'password', {
      required: true,
      maxLength: 256,
      trim: false,
      label: 'kata sandi',
    })!;
    displayName = stringField(body, 'displayName', {
      required: true,
      maxLength: 120,
      label: 'nama tampilan',
    })!;
    username = stringField(body, 'username', {
      required: true,
      maxLength: 64,
      label: 'username',
    })!;
    regionSlug = stringField(body, 'regionSlug', { maxLength: 64, label: 'wilayah' });
    if (regionSlug !== undefined && !getRegionBySlug(regionSlug)) {
      throw new PayloadValidationError('Wilayah kabupaten/kota tidak valid.', 'regionSlug');
    }
    termsAccepted =
      booleanField(body, 'termsAccepted', { required: true, label: 'persetujuan syarat' }) ?? false;
  } catch (error) {
    return safeErrorResponse(error, { route: 'auth/register' });
  }

  if (!termsAccepted) {
    return genericErrorResponse(
      'Anda wajib menyetujui Syarat & Ketentuan serta Kebijakan Privasi.',
      400,
      'terms_required',
    );
  }

  const rateError = await checkSubjectAndIpRateLimit(request, {
    bucket: 'auth-register',
    ipLimit: 10,
    subjectLimit: 10,
    windowMs: 15 * 60 * 1000,
    subject: email,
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
  // Identical shape for a fresh registration and an already-registered
  // email, so the response cannot be used to enumerate accounts.
  const genericAccepted = () =>
    NextResponse.json(
      {
        mode: 'local',
        requiresOtp: true,
        email: normalizedEmail,
        displayName: sanitizeDisplayName(displayName),
        otpExpiresInSec: 300,
        otpDelivery: 'generic',
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );

  try {
    if (isSupabaseConfigured() && process.env.NEXT_PUBLIC_USE_SUPABASE_EMAIL_AUTH === 'true') {
      const supabase = await createSupabaseServerClient();
      if (supabase) {
        const { data, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: {
            data: {
              display_name: sanitizeDisplayName(displayName),
              username: username.trim().toLowerCase(),
              region_slug: regionSlug ?? 'kota-bandung',
            },
          },
        });
        if (error) {
          logSafeError('auth/register:supabase', error, 400);
          const code = (error as { code?: string }).code;
          if (code === 'weak_password') {
            return genericErrorResponse(
              'Kata sandi belum memenuhi syarat keamanan.',
              400,
              'weak_password',
            );
          }
          if (code === 'user_already_exists' || code === 'email_exists') {
            return genericAccepted();
          }
          return genericErrorResponse(
            'Pendaftaran belum dapat diproses. Periksa kembali data Anda.',
            400,
            'registration_failed',
          );
        }
        return NextResponse.json(
          {
            mode: 'supabase',
            requiresOtp: !data.session,
            email: normalizedEmail,
            otpExpiresInSec: 300,
          },
          { headers: { 'Cache-Control': 'no-store' } },
        );
      }
    }

    const result = await registerWebsiteUser({
      displayName,
      username,
      email,
      password,
      regionSlug,
      termsAccepted,
    });
    const delivered = await deliverOtpChallenge({
      email: result.email,
      code: result.devOtpCode,
      purpose: 'register',
      displayName: result.displayName,
    });
    return NextResponse.json(
      {
        mode: 'local',
        requiresOtp: true,
        email: result.email,
        displayName: result.displayName,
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
    if (error instanceof AuthStoreError && error.code === 'email_already_registered') {
      return genericAccepted();
    }
    return safeErrorResponse(error, {
      route: 'auth/register',
      fallbackMessage: 'Gagal memproses pendaftaran akun. Coba lagi sebentar lagi.',
    });
  }
}
