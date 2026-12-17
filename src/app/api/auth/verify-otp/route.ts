import { NextResponse } from 'next/server';
import { AuthStoreError, verifyWebsiteOtp } from '@/lib/auth-users-store';
import {
  AUTH_SESSION_COOKIE_NAME,
  buildSessionCookieOptions,
  signSessionToken,
} from '@/lib/security/auth-crypto';
import { assertSameOriginRequest, checkDistributedRateLimit } from '@/lib/security/request-guard';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const rateError = await checkDistributedRateLimit(request, 'auth-verify-otp', 15, 15 * 60 * 1000);
  if (rateError) return rateError;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Payload OTP tidak valid.' }, { status: 400 });
  }

  const email = String(body.email ?? '');
  const code = String(body.code ?? '');

  if (isSupabaseConfigured() && process.env.NEXT_PUBLIC_USE_SUPABASE_EMAIL_AUTH === 'true') {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const { data, error } = await supabase.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token: code.trim(),
        type: 'signup',
      });
      if (error || !data.user) {
        return NextResponse.json(
          { error: error?.message ?? 'Kode OTP tidak valid atau kedaluwarsa.' },
          { status: 401 },
        );
      }
      return NextResponse.json({ status: 'authenticated', mode: 'supabase' });
    }
  }

  try {
    const user = await verifyWebsiteOtp({ email, code });
    const token = await signSessionToken({
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      provider: user.provider === 'google' ? 'google' : 'website',
    });

    const response = NextResponse.json({
      status: 'authenticated',
      mode: 'local',
      user,
    });
    response.cookies.set(AUTH_SESSION_COOKIE_NAME, token, buildSessionCookieOptions());
    return response;
  } catch (error) {
    if (error instanceof AuthStoreError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal memverifikasi kode OTP.' }, { status: 500 });
  }
}
