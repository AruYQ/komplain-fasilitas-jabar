import { NextResponse } from 'next/server';
import { getServerSession } from '@/lib/auth-session';
import { claimProfileUpload } from '@/features/reports/repository';
import {
  getWebsiteUserPasswordFingerprint,
  updateWebsiteUserProfile,
} from '@/lib/auth-users-store';
import { getRegionBySlug } from '@/lib/format';
import {
  AUTH_SESSION_COOKIE_NAME,
  buildSessionCookieOptions,
  signSessionToken,
} from '@/lib/security/auth-crypto';
import { isAllowedBannerValue, isAllowedReportMediaUrl } from '@/lib/security/input-sanitizer';
import {
  PayloadValidationError,
  booleanField,
  checkSubjectAndIpRateLimit,
  readJsonBodyLimited,
  rejectUnknownFields,
  stringField,
} from '@/lib/security/payload-validation';
import { assertSameOriginRequest } from '@/lib/security/request-guard';
import { genericErrorResponse, safeErrorResponse } from '@/lib/security/safe-errors';

export const runtime = 'nodejs';

export async function PATCH(request: Request) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const session = await getServerSession();
  if (!session) {
    return genericErrorResponse(
      'Masuk terlebih dahulu untuk mengubah profil.',
      401,
      'unauthenticated',
    );
  }

  let displayName: string;
  let regionSlug: string | undefined;
  let clearAvatar: boolean;
  let clearBanner: boolean;
  let avatarUrl: string | null | undefined;
  let bannerUrl: string | null | undefined;
  try {
    const body = await readJsonBodyLimited(request, { maxBytes: 8 * 1024 });
    rejectUnknownFields(body, [
      'displayName',
      'regionSlug',
      'avatarUrl',
      'bannerUrl',
      'clearAvatar',
      'clearBanner',
    ]);
    displayName =
      stringField(body, 'displayName', { maxLength: 120, label: 'nama tampilan' }) ??
      session.displayName;
    regionSlug = stringField(body, 'regionSlug', { maxLength: 64, label: 'wilayah' });
    if (regionSlug !== undefined && !getRegionBySlug(regionSlug)) {
      throw new PayloadValidationError('Wilayah kabupaten/kota tidak valid.', 'regionSlug');
    }
    clearAvatar = booleanField(body, 'clearAvatar', { label: 'clearAvatar' }) ?? false;
    clearBanner = booleanField(body, 'clearBanner', { label: 'clearBanner' }) ?? false;

    if ('avatarUrl' in body) {
      if (body.avatarUrl === null) {
        clearAvatar = true;
      } else {
        const raw = stringField(body, 'avatarUrl', { maxLength: 512, label: 'foto profil' })!;
        if (!raw || !isAllowedReportMediaUrl(raw)) {
          throw new PayloadValidationError(
            'Tautan foto profil harus berasal dari unggahan resmi aplikasi.',
            'avatarUrl',
          );
        }
        avatarUrl = raw;
      }
    }
    if ('bannerUrl' in body) {
      if (body.bannerUrl === null) {
        clearBanner = true;
      } else {
        const raw = stringField(body, 'bannerUrl', { maxLength: 512, label: 'banner profil' })!;
        if (!raw || !isAllowedBannerValue(raw)) {
          throw new PayloadValidationError(
            'Banner profil harus berasal dari unggahan resmi atau preset aplikasi.',
            'bannerUrl',
          );
        }
        bannerUrl = raw;
      }
    }
    if (Object.keys(body).length === 0) {
      throw new PayloadValidationError('Tidak ada perubahan profil yang dikirim.');
    }
  } catch (error) {
    return safeErrorResponse(error, { route: 'profile/update' });
  }

  const rateError = await checkSubjectAndIpRateLimit(request, {
    bucket: 'profile-update',
    ipLimit: 30,
    subjectLimit: 15,
    windowMs: 15 * 60 * 1000,
    subject: session.userId,
  });
  if (rateError) return rateError;

  try {
    // Claim registry uploads before saving: the avatar/banner must be this
    // account's own unexpired upload (purpose avatar/banner), so GC keeps
    // the image in use and another person's URL is rejected outright.
    if (avatarUrl) {
      await claimProfileUpload(session.userId, avatarUrl, 'avatar');
    }
    if (bannerUrl) {
      await claimProfileUpload(session.userId, bannerUrl, 'banner');
    }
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

    const response = NextResponse.json(
      { user: updated },
      { headers: { 'Cache-Control': 'no-store' } },
    );

    if (session.mode === 'website' || session.mode === 'google') {
      const nextToken = await signSessionToken({
        userId: updated.id,
        username: updated.username,
        displayName: updated.displayName,
        role: updated.role,
        provider: updated.provider === 'google' ? 'google' : 'website',
        pwv: (await getWebsiteUserPasswordFingerprint(updated.id)) ?? '',
      });
      response.cookies.set(AUTH_SESSION_COOKIE_NAME, nextToken, buildSessionCookieOptions());
    }

    return response;
  } catch (error) {
    return safeErrorResponse(error, {
      route: 'profile/update',
      fallbackMessage: 'Gagal menyimpan pembaruan profil. Coba lagi sebentar lagi.',
    });
  }
}
