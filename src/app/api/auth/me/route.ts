import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getServerSession } from '@/lib/auth-session';
import { getWebsiteUserById, getWebsiteUserPasswordFingerprint } from '@/lib/auth-users-store';
import {
  AUTH_SESSION_COOKIE_NAME,
  buildSessionCookieOptions,
  verifySessionToken,
} from '@/lib/security/auth-crypto';
import { sanitizeDisplayName } from '@/lib/security/payload-validation';
import { safeErrorResponse } from '@/lib/security/safe-errors';

export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

function buildInitials(name: string): string {
  const parts = sanitizeDisplayName(name).split(/\s+/).filter(Boolean);
  const first = [...(parts[0] ?? 'W')][0] ?? 'W';
  const second =
    parts.length >= 2 ? ([...(parts[1] ?? '')][0] ?? '') : ([...(parts[0] ?? '')][1] ?? 'J');
  return `${first}${second}`.toUpperCase();
}

export async function GET() {
  try {
    const session = await getServerSession();
    if (!session) {
      // Distinguish "never signed in" (200, user: null) from a present but
      // expired/invalid session cookie (401) so clients can say so clearly.
      const cookieStore = await cookies();
      const hasAuthCookie = Boolean(cookieStore.get(AUTH_SESSION_COOKIE_NAME)?.value);
      const hasSupabaseCookie = cookieStore
        .getAll()
        .some((cookie) => cookie.name.startsWith('sb-') && cookie.name.endsWith('-auth-token'));
      if (hasAuthCookie || hasSupabaseCookie) {
        // A still-valid token whose password fingerprint no longer matches
        // means the password was changed/reset elsewhere: say so clearly
        // instead of a plain "session expired".
        let passwordChanged = false;
        if (hasAuthCookie) {
          const verified = await verifySessionToken(
            cookieStore.get(AUTH_SESSION_COOKIE_NAME)?.value,
          );
          if (verified) {
            const liveFingerprint = await getWebsiteUserPasswordFingerprint(verified.userId);
            passwordChanged =
              liveFingerprint !== null && (!verified.pwv || verified.pwv !== liveFingerprint);
          }
        }
        const response = NextResponse.json(
          {
            user: null,
            error: passwordChanged
              ? 'Sesi Anda berakhir karena kata sandi akun diganti. Silakan masuk lagi dengan kata sandi baru.'
              : 'Sesi Anda sudah berakhir. Masuk kembali untuk melanjutkan.',
            code: passwordChanged ? 'session_password_changed' : 'session_expired',
          },
          { status: 401, headers: NO_STORE },
        );
        if (hasAuthCookie) {
          response.cookies.set(AUTH_SESSION_COOKIE_NAME, '', buildSessionCookieOptions(0));
        }
        return response;
      }
      return NextResponse.json({ user: null }, { headers: NO_STORE });
    }

    if (session.mode === 'website' || session.mode === 'google') {
      const profile = await getWebsiteUserById(session.userId);
      if (!profile) {
        // Account no longer exists: do not resurrect it from token claims.
        const response = NextResponse.json(
          {
            user: null,
            error: 'Sesi Anda sudah berakhir. Masuk kembali untuk melanjutkan.',
            code: 'session_expired',
          },
          { status: 401, headers: NO_STORE },
        );
        response.cookies.set(AUTH_SESSION_COOKIE_NAME, '', buildSessionCookieOptions(0));
        return response;
      }
      return NextResponse.json({ user: profile }, { headers: NO_STORE });
    }

    const displayName = sanitizeDisplayName(session.displayName) || 'Warga Jabar';
    return NextResponse.json(
      {
        user: {
          id: session.userId,
          username: session.username,
          displayName,
          initials: buildInitials(displayName),
          avatarUrl: session.avatarUrl ?? null,
          bannerUrl: session.bannerUrl ?? null,
          role: session.role,
          regionHint: session.regionHint ?? 'Jawa Barat',
          provider: session.mode,
        },
      },
      { headers: NO_STORE },
    );
  } catch (error) {
    return safeErrorResponse(error, {
      route: 'auth/me',
      fallbackMessage: 'Gagal memuat sesi. Coba lagi sebentar lagi.',
    });
  }
}
