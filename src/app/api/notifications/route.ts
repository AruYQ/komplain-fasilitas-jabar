import { NextResponse } from 'next/server';
import {
  RepositoryError,
  listUserNotifications,
  markUserNotificationsRead,
} from '@/features/reports/repository';
import { getServerSession } from '@/lib/auth-session';
import { assertSameOriginRequest, checkDistributedRateLimit } from '@/lib/security/request-guard';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ unreadCount: 0, items: [] });
  }

  const rateError = await checkDistributedRateLimit(
    request,
    'notifications-read',
    60,
    60 * 1000,
    session.userId,
  );
  if (rateError) return rateError;

  const { searchParams } = new URL(request.url);
  const limit = Math.min(50, Math.max(1, Number(searchParams.get('limit') ?? '25') || 25));

  try {
    const payload = await listUserNotifications(session.userId, limit);
    return NextResponse.json(payload);
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal memuat notifikasi.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      { error: 'Masuk terlebih dahulu untuk memperbarui notifikasi.' },
      { status: 401 },
    );
  }

  const rateError = await checkDistributedRateLimit(
    request,
    'notifications-write',
    30,
    60 * 1000,
    session.userId,
  );
  if (rateError) return rateError;

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const notificationId = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : null;

  try {
    const result = await markUserNotificationsRead(session.userId, notificationId);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal memperbarui notifikasi.' }, { status: 500 });
  }
}
