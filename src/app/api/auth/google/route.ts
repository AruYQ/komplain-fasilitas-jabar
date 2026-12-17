import { NextResponse } from 'next/server';
import { AuthStoreError, loginWithGoogleSandbox } from '@/lib/auth-users-store';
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

  const rateError = await checkDistributedRateLimit(request, 'auth-google', 15, 15 * 60 * 1000);
  if (rateError) return rateError;

  let body: Record<string, unknown>;
  try {
    body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  } catch {
    body = {};
  }

  if (isSupabaseConfigured() && process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED === 'true') {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const origin = new URL(request.url).origin;
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${origin}/api/auth/callback`,
        },
      });
      if (error || !data.url) {
        return NextResponse.json(
          { error: error?.message ?? 'Gagal memulai login Google OAuth.' },
          { status: 400 },
        );
      }
      return NextResponse.json({ mode: 'supabase', redirectUrl: data.url });
    }
  }

  try {
    const user = await loginWithGoogleSandbox({
      email: String(body.email ?? ''),
      displayName: String(body.displayName ?? ''),
      regionSlug: typeof body.regionSlug === 'string' ? body.regionSlug : undefined,
      termsAccepted: body.termsAccepted === true,
    });

    const token = await signSessionToken({
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      provider: 'google',
    });

    const response = NextResponse.json({
      mode: 'local-google-sandbox',
      status: 'authenticated',
      user,
    });
    response.cookies.set(AUTH_SESSION_COOKIE_NAME, token, buildSessionCookieOptions());
    return response;
  } catch (error) {
    if (error instanceof AuthStoreError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal memproses autentikasi Google.' }, { status: 500 });
  }
}
