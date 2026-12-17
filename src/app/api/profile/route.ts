import { NextResponse } from 'next/server';
import { getServerSession } from '@/lib/auth-session';
import { AuthStoreError, updateWebsiteUserProfile } from '@/lib/auth-users-store';
import {
  AUTH_SESSION_COOKIE_NAME,
  buildSessionCookieOptions,
  signSessionToken,
} from '@/lib/security/auth-crypto';
import { isAllowedBannerValue, isAllowedReportMediaUrl } from '@/lib/security/input-sanitizer';
import { assertSameOriginRequest, checkDistributedRateLimit } from '@/lib/security/request-guard';

export const runtime = 'nodejs';

export async function PATCH(request: Request) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      { error: 'Masuk terlebih dahulu untuk mengubah profil.' },
      { status: 401 },
    );
  }

  const rateError = await checkDistributedRateLimit(
    request,
    'profile-update',
    15,
    15 * 60 * 1000,
    session.userId,
  );
  if (rateError) return rateError;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Payload profil tidak valid.' }, { status: 400 });
  }

  const displayName = String(body.displayName ?? session.displayName);
  const regionSlug = typeof body.regionSlug === 'string' ? body.regionSlug : undefined;
  const clearAvatar = body.clearAvatar === true;
  const clearBanner = body.clearBanner === true;
  let avatarUrl: string | null | undefined = undefined;
  let bannerUrl: string | null | undefined = undefined;

  if (typeof body.avatarUrl === 'string' && body.avatarUrl.trim()) {
    const trimmed = body.avatarUrl.trim();
    if (!isAllowedReportMediaUrl(trimmed)) {
      return NextResponse.json(
        { error: 'Tautan foto profil harus berasal dari unggahan resmi aplikasi.' },
        { status: 400 },
      );
    }
    avatarUrl = trimmed;
  }

  if (typeof body.bannerUrl === 'string' && body.bannerUrl.trim()) {
    const trimmed = body.bannerUrl.trim();
    if (!isAllowedBannerValue(trimmed)) {
      return NextResponse.json(
        { error: 'Banner profil harus berasal dari unggahan resmi atau preset aplikasi.' },
        { status: 400 },
      );
    }
    bannerUrl = trimmed;
  }

  try {
    const updated = await updateWebsiteUserProfile({
      userId: session.userId,
      username: session.username,
      role: session.role,
      mode: session.mode,
      displayName,
      regionSlug,
      avatarUrl,
      clearAvatar,
      bannerUrl,
      clearBanner,
    });

    const response = NextResponse.json({ user: updated });

    if (session.mode === 'website' || session.mode === 'google') {
      const nextToken = await signSessionToken({
        userId: updated.id,
        username: updated.username,
        displayName: updated.displayName,
        role: updated.role,
        provider: updated.provider === 'google' ? 'google' : 'website',
      });
      response.cookies.set(AUTH_SESSION_COOKIE_NAME, nextToken, buildSessionCookieOptions());
    }

    return response;
  } catch (error) {
    if (error instanceof AuthStoreError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal menyimpan pembaruan profil.' }, { status: 500 });
  }
}
