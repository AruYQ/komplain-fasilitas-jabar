import { NextResponse } from 'next/server';
import { AUTH_SESSION_COOKIE_NAME, buildSessionCookieOptions } from '@/lib/security/auth-crypto';
import { readJsonBodyLimited, rejectUnknownFields } from '@/lib/security/payload-validation';
import { assertSameOriginRequest } from '@/lib/security/request-guard';
import { logSafeError, safeErrorResponse } from '@/lib/security/safe-errors';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

/**
 * Idempotent logout: no session, an expired session, or repeated calls all
 * succeed the same way and always clear the local session cookie.
 */
export async function POST(request: Request) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  try {
    const body = await readJsonBodyLimited(request, { maxBytes: 1024, allowEmpty: true });
    rejectUnknownFields(body, []);
  } catch (error) {
    return safeErrorResponse(error, { route: 'auth/logout' });
  }

  if (isSupabaseConfigured()) {
    try {
      const supabase = await createSupabaseServerClient();
      if (supabase) {
        const { error } = await supabase.auth.signOut();
        if (error) logSafeError('auth/logout:supabase', error, 200);
      }
    } catch (error) {
      // Local cookie is cleared regardless; logout must not fail on this.
      logSafeError('auth/logout:supabase', error, 200);
    }
  }

  const response = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  response.cookies.set(AUTH_SESSION_COOKIE_NAME, '', buildSessionCookieOptions(0));
  return response;
}
