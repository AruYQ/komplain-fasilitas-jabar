import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isDemoAuthDisabled } from '@/lib/auth-session';
import { getWebsiteUserById, getWebsiteUserPasswordFingerprint } from '@/lib/auth-users-store';
import { DUMMY_AUTH_COOKIE_NAME, findDummyPersonaById } from '@/lib/dummy-personas-utils';
import {
  AUTH_SESSION_COOKIE_NAME,
  buildSessionCookieOptions,
  verifySessionToken,
} from '@/lib/security/auth-crypto';
import { hasPermission } from '@/lib/security/rbac';
import { logSafeError } from '@/lib/security/safe-errors';
import { checkIpRateLimit } from '@/lib/security/request-guard';
import { getSupabasePublicConfig } from '@/lib/supabase/config';
import type { UserRole } from '@/lib/supabase/types';

const MAX_API_JSON_BYTES = 256 * 1024;
const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;

function applySecurityHeaders(response: NextResponse, pathname?: string): NextResponse {
  if (
    pathname &&
    (pathname.startsWith('/api/auth') ||
      pathname.startsWith('/api/profile') ||
      pathname.startsWith('/api/notifications') ||
      pathname.startsWith('/api/admin'))
  ) {
    response.headers.set('Cache-Control', 'no-store');
  }
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  response.headers.set('X-DNS-Prefetch-Control', 'off');
  return response;
}

/**
 * Per-page & per-API security gate running before every route in Next.js 16:
 * 1. Enforces L1 Edge/Proxy DDoS burst rate limit + payload size caps on `/api/*`.
 * 2. Refreshes Supabase SSR cookies when Supabase is configured.
 * 3. Verifies HMAC-SHA256 `kfj-auth-session` token signature + live user role on EVERY request.
 * 4. Strips tampered/expired auth cookies or blocked demo cookies automatically.
 * 5. Blocks unauthorized requests to `/api/admin/*` BEFORE route handlers execute.
 */
export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  if (pathname.startsWith('/api')) {
    const contentLength = Number(request.headers.get('content-length') ?? '0');
    const maxBytes = pathname.startsWith('/api/upload') ? MAX_UPLOAD_BYTES : MAX_API_JSON_BYTES;
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      return applySecurityHeaders(
        NextResponse.json(
          { error: 'Ukuran payload permintaan melebihi batas aman server.' },
          { status: 413 },
        ),
        pathname,
      );
    }

    const burstLimit = pathname.startsWith('/api/auth')
      ? checkIpRateLimit(request, 'proxy-auth-burst', 30, 60 * 1000)
      : checkIpRateLimit(request, 'proxy-api-burst', 120, 60 * 1000);
    if (burstLimit) {
      return applySecurityHeaders(burstLimit, pathname);
    }
  }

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

  try {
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
          const liveFingerprint = liveUser
            ? await getWebsiteUserPasswordFingerprint(verified.userId)
            : null;
          if (liveUser && verified.pwv && liveFingerprint === verified.pwv) {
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
  } catch (error) {
    // A session-store/upstream failure must not 500 every page; treat the
    // request as signed out (admin routes still fail closed below).
    logSafeError('proxy:session', error, 500);
    activeUid = null;
    activeRole = null;
  }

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
      return applySecurityHeaders(unauth, pathname);
    }

    const requiredPermission = pathname.startsWith('/api/admin/roles')
      ? 'admin:manage_roles'
      : 'mod:verify';
    if (!hasPermission(activeRole, requiredPermission)) {
      return applySecurityHeaders(
        NextResponse.json(
          {
            error:
              requiredPermission === 'admin:manage_roles'
                ? 'Akses ditolak: hanya Admin Provinsi yang berhak mengelola role.'
                : 'Akses ditolak: membutuhkan hak akses moderator atau admin.',
          },
          { status: 403 },
        ),
        pathname,
      );
    }
  }

  if (shouldClearAuthCookie) {
    response.cookies.set(AUTH_SESSION_COOKIE_NAME, '', buildSessionCookieOptions(0));
  }

  if (isDemoAuthDisabled() && request.cookies.has(DUMMY_AUTH_COOKIE_NAME)) {
    response.cookies.set(DUMMY_AUTH_COOKIE_NAME, '', buildSessionCookieOptions(0));
  }

  return applySecurityHeaders(response, pathname);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|icon\\.svg|examples/|images/|favicon\\.ico).*)'],
};
