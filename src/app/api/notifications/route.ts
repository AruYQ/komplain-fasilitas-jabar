import { NextResponse } from 'next/server';
import { listUserNotifications, markUserNotificationsRead } from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import {
  PayloadValidationError,
  checkSubjectAndIpRateLimit,
  hasInvisibleOrBidiChars,
  readJsonBodyLimited,
  rejectUnknownFields,
  stringField,
} from '@/lib/security/payload-validation';
import { assertSameOriginRequest } from '@/lib/security/request-guard';
import { genericErrorResponse, safeErrorResponse } from '@/lib/security/safe-errors';

export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

export async function GET(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ unreadCount: 0, items: [] }, { headers: NO_STORE });
  }

  const { searchParams } = new URL(request.url);
  const rawLimit = searchParams.get('limit');
  let limit = 25;
  if (rawLimit !== null) {
    if (!/^\d+$/.test(rawLimit)) {
      return genericErrorResponse('Parameter limit tidak valid.', 400, 'invalid_payload');
    }
    limit = Number(rawLimit);
    if (limit < 1 || limit > 50) {
      return genericErrorResponse('Parameter limit tidak valid.', 400, 'invalid_payload');
    }
  }

  const rateError = await checkSubjectAndIpRateLimit(request, {
    bucket: 'notifications-read',
    ipLimit: 120,
    subjectLimit: 60,
    windowMs: 60 * 1000,
    subject: session.userId,
  });
  if (rateError) return rateError;

  try {
    const payload = await listUserNotifications(session.userId, limit);
    return NextResponse.json(payload, { headers: NO_STORE });
  } catch (error) {
    return safeErrorResponse(error, {
      route: 'notifications:get',
      code: 'notifications_failed',
      fallbackMessage: 'Gagal memuat notifikasi. Coba lagi sebentar lagi.',
    });
  }
}

export async function PATCH(request: Request) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const session = await getServerSession();
  if (!session) {
    return genericErrorResponse(
      'Masuk terlebih dahulu untuk memperbarui notifikasi.',
      401,
      'unauthenticated',
    );
  }

  let notificationId: string | null;
  try {
    // Mark-all requires an explicit empty JSON object {}. A missing/empty
    // body, or an id field that is present but invalid, must never fall
    // through to marking everything read.
    const body = await readJsonBodyLimited(request, { maxBytes: 4 * 1024 });
    rejectUnknownFields(body, ['id']);
    if ('id' in body) {
      const id = stringField(body, 'id', {
        required: true,
        maxLength: 128,
        label: 'ID notifikasi',
      })!;
      if (!id || hasInvisibleOrBidiChars(id)) {
        throw new PayloadValidationError('ID notifikasi tidak valid.', 'id');
      }
      notificationId = id;
    } else {
      notificationId = null;
    }
  } catch (error) {
    return safeErrorResponse(error, { route: 'notifications:patch' });
  }

  const rateError = await checkSubjectAndIpRateLimit(request, {
    bucket: 'notifications-write',
    ipLimit: 60,
    subjectLimit: 30,
    windowMs: 60 * 1000,
    subject: session.userId,
  });
  if (rateError) return rateError;

  try {
    const result = await markUserNotificationsRead(session.userId, notificationId);
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (error) {
    return safeErrorResponse(error, {
      route: 'notifications:patch',
      code: 'notifications_failed',
      fallbackMessage: 'Gagal memperbarui notifikasi. Coba lagi sebentar lagi.',
    });
  }
}
