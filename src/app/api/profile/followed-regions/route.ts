import { NextResponse } from 'next/server';
import { getFollowedRegions, setFollowedRegions } from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import { getRegionBySlug } from '@/lib/format';
import {
  PayloadValidationError,
  checkSubjectAndIpRateLimit,
  readJsonBodyLimited,
  rejectUnknownFields,
  stringArrayField,
} from '@/lib/security/payload-validation';
import { assertSameOriginRequest } from '@/lib/security/request-guard';
import { genericErrorResponse, safeErrorResponse } from '@/lib/security/safe-errors';

export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

export async function GET(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return genericErrorResponse(
      'Masuk terlebih dahulu untuk melihat wilayah yang diikuti.',
      401,
      'unauthenticated',
    );
  }
  const rateError = await checkSubjectAndIpRateLimit(request, {
    bucket: 'followed-regions-read',
    ipLimit: 120,
    subjectLimit: 60,
    windowMs: 60 * 1000,
    subject: session.userId,
  });
  if (rateError) return rateError;

  try {
    const regionSlugs = await getFollowedRegions(session.userId);
    return NextResponse.json({ userId: session.userId, regionSlugs }, { headers: NO_STORE });
  } catch (error) {
    return safeErrorResponse(error, {
      route: 'profile/followed-regions:get',
      fallbackMessage: 'Gagal memuat wilayah yang diikuti. Coba lagi sebentar lagi.',
    });
  }
}

export async function PUT(request: Request) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const session = await getServerSession();
  if (!session) {
    return genericErrorResponse(
      'Masuk terlebih dahulu untuk mengikuti wilayah.',
      401,
      'unauthenticated',
    );
  }

  let regionSlugs: string[];
  try {
    const body = await readJsonBodyLimited(request, { maxBytes: 8 * 1024 });
    rejectUnknownFields(body, ['regionSlugs', 'expectedUserId']);
    // Reject mutations computed for a different account (account-switch race)
    // before writing anything to the currently signed-in account. Any
    // missing/mistyped/mismatched expectation is a 409, never a write.
    if (body.expectedUserId !== session.userId) {
      return genericErrorResponse(
        'Sesi akun berubah. Muat ulang lalu coba lagi.',
        409,
        'account_mismatch',
      );
    }
    regionSlugs = stringArrayField(body, 'regionSlugs', {
      required: true,
      maxItems: 27,
      maxItemLength: 64,
      rejectDuplicates: true,
      label: 'daftar wilayah',
    })!;
    for (const slug of regionSlugs) {
      if (!getRegionBySlug(slug)) {
        throw new PayloadValidationError(
          'Daftar wilayah mengandung wilayah tidak valid.',
          'regionSlugs',
        );
      }
    }
  } catch (error) {
    return safeErrorResponse(error, { route: 'profile/followed-regions:put' });
  }

  const rateError = await checkSubjectAndIpRateLimit(request, {
    bucket: 'followed-regions',
    ipLimit: 120,
    subjectLimit: 60,
    windowMs: 15 * 60 * 1000,
    subject: session.userId,
  });
  if (rateError) return rateError;

  try {
    const saved = await setFollowedRegions(session.userId, regionSlugs);
    return NextResponse.json({ userId: session.userId, regionSlugs: saved }, { headers: NO_STORE });
  } catch (error) {
    return safeErrorResponse(error, {
      route: 'profile/followed-regions:put',
      fallbackMessage: 'Gagal menyimpan wilayah yang diikuti. Coba lagi sebentar lagi.',
    });
  }
}
