import { NextResponse } from 'next/server';
import { AuthStoreError, registerWebsiteUser } from '@/lib/auth-users-store';
import { deliverOtpChallenge } from '@/lib/security/otp-mailer';
import { assertSameOriginRequest, checkDistributedRateLimit } from '@/lib/security/request-guard';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const rateError = await checkDistributedRateLimit(request, 'auth-register', 10, 15 * 60 * 1000);
  if (rateError) return rateError;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Payload pendaftaran tidak valid.' }, { status: 400 });
  }

  const email = String(body.email ?? '');
  const password = String(body.password ?? '');
  const displayName = String(body.displayName ?? '');
  const username = String(body.username ?? '');
  const regionSlug = typeof body.regionSlug === 'string' ? body.regionSlug : undefined;
  const termsAccepted = body.termsAccepted === true;

  if (!termsAccepted) {
    return NextResponse.json(
      { error: 'Anda wajib menyetujui Syarat & Ketentuan serta Kebijakan Privasi.' },
      { status: 400 },
    );
  }

  if (isSupabaseConfigured() && process.env.NEXT_PUBLIC_USE_SUPABASE_EMAIL_AUTH === 'true') {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          data: {
            display_name: displayName.trim(),
            username: username.trim().toLowerCase(),
            region_slug: regionSlug ?? 'kota-bandung',
          },
        },
      });
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      return NextResponse.json({
        mode: 'supabase',
        requiresOtp: !data.session,
        email: email.trim().toLowerCase(),
        otpExpiresInSec: 300,
      });
    }
  }

  try {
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
    return NextResponse.json({
      mode: 'local',
      requiresOtp: true,
      email: result.email,
      displayName: result.displayName,
      otpExpiresInSec: result.otpExpiresInSec,
      otpDelivery: delivered.delivery,
      ...(delivered.sandboxReason ? { sandboxReason: delivered.sandboxReason } : {}),
      ...(delivered.devOtpCode ? { devOtpCode: delivered.devOtpCode } : {}),
    });
  } catch (error) {
    if (error instanceof AuthStoreError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal memproses pendaftaran akun.' }, { status: 500 });
  }
}
