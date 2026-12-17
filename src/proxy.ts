import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isDemoAuthDisabled } from '@/lib/auth-session';
import { getWebsiteUserById } from '@/lib/auth-users-store';
import { DUMMY_AUTH_COOKIE_NAME, findDummyPersonaById } from '@/lib/dummy-personas-utils';
import {
  AUTH_SESSION_COOKIE_NAME,
  buildSessionCookieOptions,
  verifySessionToken,
} from '@/lib/security/auth-crypto';
import { hasPermission } from '@/lib/security/rbac';
import { getSupabasePublicConfig } from '@/lib/supabase/config';
import type { UserRole } from '@/lib/supabase/types';

/**
 * Per-page & per-API security gate running before every route in Next.js 16:
 * 1. Refreshes Supabase SSR cookies when Supabase is configured.
 * 2. Verifies HMAC-SHA256 `kfj-auth-session` token signature + live user role on EVERY request.
 * 3. Strips tampered/expired auth cookies or blocked demo cookies automatically.
 * 4. Blocks unauthorized requests to `/api/admin/*` BEFORE route handlers execute.
 */
export async function proxy(request: NextRequest) {
  const requestHeaders = new Headers(request.headers);
  // Prevent external header spoofing from clients
  requestHeaders.delete('x-kfj-verified-role');
  requestHeaders.delete('x-kfj-verified-uid');

  let response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  let activeRole: UserRole | null = null;
  let activeUid: string | null = null;
  let shouldClearAuthCookie = false;

  const supabaseConfig = getSupabasePublicConfig();
  if (supabaseConfig) {
    const supabase = createServerClient(supabaseConfig.url, supabaseConfig.anonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request: { headers: requestHeaders } });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    });

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();
      activeUid = user.id;
      activeRole = (profile?.role as UserRole | undefined) ?? 'user';
    }
  } else {
    const rawToken = request.cookies.get(AUTH_SESSION_COOKIE_NAME)?.value;
    if (rawToken) {
      const verified = await verifySessionToken(rawToken);
      if (verified) {
        const liveUser = await getWebsiteUserById(verified.userId);
        if (liveUser) {
          activeUid = liveUser.id;
          activeRole = liveUser.role;
        } else {
          shouldClearAuthCookie = true;
        }
      } else {
        // Tampered or expired HMAC cookie -> force clear immediately
        shouldClearAuthCookie = true;
      }
    } else if (!isDemoAuthDisabled()) {
      const dummyId = request.cookies.get(DUMMY_AUTH_COOKIE_NAME)?.value;
      const persona = findDummyPersonaById(dummyId);
      if (persona) {
        activeUid = persona.id;
        activeRole = persona.role;
      }
    }
  }

  const pathname = request.nextUrl.pathname;

  // Enforce strict per-endpoint RBAC at the proxy boundary for /api/admin/*
  if (pathname.startsWith('/api/admin')) {
    if (!activeUid || !activeRole) {
      const unauth = NextResponse.json(
        { error: 'Autentikasi diperlukan untuk mengakses endpoint moderasi.' },
        { status: 401 },
      );
      if (shouldClearAuthCookie) {
        unauth.cookies.set(AUTH_SESSION_COOKIE_NAME, '', buildSessionCookieOptions(0));
      }
      return unauth;
    }

    const requiredPermission = pathname.startsWith('/api/admin/roles')
      ? 'admin:manage_roles'
      : 'mod:verify';
    if (!hasPermission(activeRole, requiredPermission)) {
      return NextResponse.json(
        {
          error:
            requiredPermission === 'admin:manage_roles'
              ? 'Akses ditolak: hanya Admin Provinsi yang berhak mengelola role.'
              : 'Akses ditolak: membutuhkan hak akses moderator atau admin.',
        },
        { status: 403 },
      );
    }
  }

  if (shouldClearAuthCookie) {
    response.cookies.set(AUTH_SESSION_COOKIE_NAME, '', buildSessionCookieOptions(0));
  }

  if (isDemoAuthDisabled() && request.cookies.has(DUMMY_AUTH_COOKIE_NAME)) {
    response.cookies.set(DUMMY_AUTH_COOKIE_NAME, '', buildSessionCookieOptions(0));
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|icon\\.svg|examples/|favicon\\.ico).*)'],
};
