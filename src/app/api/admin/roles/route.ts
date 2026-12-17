import { NextResponse } from 'next/server';
import { getServerSession } from '@/lib/auth-session';
import {
  listWebsiteUsersForAdmin,
  updateWebsiteUserRole,
  AuthStoreError,
} from '@/lib/auth-users-store';
import {
  assertSameOriginRequest,
  checkDistributedRateLimit,
  readJsonObjectBody,
} from '@/lib/security/request-guard';
import { assertSessionPermission } from '@/lib/security/rbac';
import type { UserRole } from '@/lib/supabase/types';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const session = await getServerSession();
  const guard = assertSessionPermission(session, 'admin:manage_roles');
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const rateError = await checkDistributedRateLimit(
    request,
    'admin-roles-read',
    30,
    15 * 60 * 1000,
    guard.session.userId,
    { sensitive: true },
  );
  if (rateError) return rateError;

  try {
    const users = await listWebsiteUsersForAdmin();
    return NextResponse.json({ users });
  } catch {
    return NextResponse.json({ error: 'Gagal memuat daftar pengguna.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const session = await getServerSession();
  const guard = assertSessionPermission(session, 'admin:manage_roles');
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }
  const rateError = await checkDistributedRateLimit(
    request,
    'admin-roles',
    15,
    15 * 60 * 1000,
    guard.session.userId,
    { sensitive: true },
  );
  if (rateError) return rateError;

  const parsed = await readJsonObjectBody(request, 8192);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  if (typeof body.userId !== 'string' || typeof body.role !== 'string') {
    return NextResponse.json({ error: 'Payload role tidak valid.' }, { status: 400 });
  }

  const targetUserId = body.userId.trim();
  const nextRole = body.role.trim() as UserRole;
  if (!targetUserId) {
    return NextResponse.json({ error: 'ID pengguna wajib diisi.' }, { status: 400 });
  }

  try {
    const updated = await updateWebsiteUserRole({
      actorId: guard.session.userId,
      actorRole: guard.session.role,
      targetUserId,
      nextRole,
    });
    return NextResponse.json({ user: updated });
  } catch (error) {
    if (error instanceof AuthStoreError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal memperbarui role pengguna.' }, { status: 500 });
  }
}
