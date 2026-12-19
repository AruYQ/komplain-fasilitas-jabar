import { NextResponse } from 'next/server';
import { getWebsiteUserPasswordFingerprint, loginWithGoogleSandbox } from '@/lib/auth-users-store';
import { getRegionBySlug } from '@/lib/format';
import {
  AUTH_SESSION_COOKIE_NAME,
  buildSessionCookieOptions,
  signSessionToken,
} from '@/lib/security/auth-crypto';
import {
  PayloadValidationError,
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

  let email: string | undefined;
  let displayName: string | undefined;
  let regionSlug: string | undefined;
  let termsAccepted: boolean;
  try {
    // An empty object is the OAuth-start probe; sandbox fields are optional
    // at this layer and required by the sandbox store when that path runs.
    const body = await readJsonBodyLimited(request, { maxBytes: 8 * 1024, allowEmpty: true });
    rejectUnknownFields(body, ['email', 'displayName', 'regionSlug', 'termsAccepted']);
    email = stringField(body, 'email', { maxLength: 254, label: 'email' });
    displayName = stringField(body, 'displayName', { maxLength: 120, label: 'nama tampilan' });
    regionSlug = stringField(body, 'regionSlug', { maxLength: 64, label: 'wilayah' });
    if (regionSlug !== undefined && !getRegionBySlug(regionSlug)) {
      throw new PayloadValidationError('Wilayah kabupaten/kota tidak valid.', 'regionSlug');
    }
    termsAccepted = booleanField(body, 'termsAccepted', { label: 'persetujuan syarat' }) ?? false;
  } catch (error) {
    return safeErrorResponse(error, { route: 'auth/google' });
  }

  const rateError = await checkSubjectAndIpRateLimit(request, {
    bucket: 'auth-google',
    ipLimit: 15,
    subjectLimit: 15,
    windowMs: 15 * 60 * 1000,
    subject: email,
  });
  if (rateError) return rateError;

  try {
    if (isSupabaseConfigured() && process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED === 'true') {
      const supabase = await createSupabaseServerClient();
      if (supabase) {
        const origin = new URL(request.url).origin;
        const { data, error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: `${origin}/api/auth/callback` },
        });
        if (error || !data.url) {
          if (error) logSafeError('auth/google:supabase', error, 502);
          return genericErrorResponse(
            'Gagal memulai login Google. Coba lagi sebentar lagi.',
            502,
            'google_oauth_failed',
          );
        }
        return NextResponse.json(
          { mode: 'supabase', redirectUrl: data.url },
          { headers: { 'Cache-Control': 'no-store' } },
        );
      }
    }

    // The sandbox trusts a bare email address, so it must never run in
    // production unless explicitly enabled for a staging/demo deployment.
    if (process.env.NODE_ENV === 'production' && process.env.ENABLE_GOOGLE_SANDBOX !== 'true') {
      return genericErrorResponse(
        'Login Google belum aktif. Gunakan masuk dengan email dan kata sandi.',
        503,
        'google_sandbox_disabled',
      );
    }

    const user = await loginWithGoogleSandbox({
      email: email ?? '',
      displayName: displayName ?? '',
      regionSlug,
      termsAccepted,
    });

    const token = await signSessionToken({
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      provider: 'google',
      pwv: (await getWebsiteUserPasswordFingerprint(user.id)) ?? '',
    });

    const response = NextResponse.json(
      { mode: 'local-google-sandbox', status: 'authenticated', user },
      { headers: { 'Cache-Control': 'no-store' } },
    );
    response.cookies.set(AUTH_SESSION_COOKIE_NAME, token, buildSessionCookieOptions());
    return response;
  } catch (error) {
    return safeErrorResponse(error, {
      route: 'auth/google',
      fallbackMessage: 'Gagal memproses autentikasi Google. Coba lagi sebentar lagi.',
    });
  }
}
