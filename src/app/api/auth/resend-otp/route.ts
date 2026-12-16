import { NextResponse } from 'next/server';
import { AuthStoreError, resendWebsiteOtp } from '@/lib/auth-users-store';
import { assertSameOriginRequest, checkIpRateLimit } from '@/lib/security/request-guard';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const rateError = checkIpRateLimit(request, 'auth-resend-otp', 10, 15 * 60 * 1000);
  if (rateError) return rateError;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Payload tidak valid.' }, { status: 400 });
  }

  const email = String(body.email ?? '');
  const purpose = body.purpose === 'login' ? 'login' : 'register';

  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim().toLowerCase(),
      });
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      return NextResponse.json({ email: email.trim().toLowerCase(), otpExpiresInSec: 300 });
    }
  }

  try {
    const result = await resendWebsiteOtp({ email, purpose });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof AuthStoreError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal mengirim ulang OTP.' }, { status: 500 });
  }
}
