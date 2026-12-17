import { NextResponse } from 'next/server';
import { getServerSession } from '@/lib/auth-session';
import {
  listWebsiteUsersForAdmin,
  updateWebsiteUserRole,
  AuthStoreError,
} from '@/lib/auth-users-store';
import { assertSameOriginRequest, checkIpRateLimit } from '@/lib/security/request-guard';
import { assertSessionPermission } from '@/lib/security/rbac';
import type { UserRole } from '@/lib/supabase/types';

export const runtime = 'nodejs';

export async function GET() {
  const session = await getServerSession();
  const guard = assertSessionPermission(session, 'admin:manage_roles');
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  const users = await listWebsiteUsersForAdmin();
  return NextResponse.json({ users });
}

export async function PATCH(request: Request) {
  const csrfError = assertSameOriginRequest(request);
  if (csrfError) return csrfError;

  const rateError = checkIpRateLimit(request, 'admin-roles', 30, 15 * 60 * 1000);
  if (rateError) return rateError;

  const session = await getServerSession();
  const guard = assertSessionPermission(session, 'admin:manage_roles');
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Payload role tidak valid.' }, { status: 400 });
  }

  const targetUserId = String(body.userId ?? '').trim();
  const nextRole = String(body.role ?? '').trim() as UserRole;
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
