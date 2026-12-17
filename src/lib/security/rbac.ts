import type { ActiveSession } from '@/lib/auth-session';
import type { UserRole } from '@/lib/supabase/types';

export type Permission =
  | 'report:create'
  | 'report:vote'
  | 'report:comment'
  | 'region:rate'
  | 'content:flag'
  | 'mod:verify'
  | 'mod:hide'
  | 'mod:resolve'
  | 'mod:autoverify'
  | 'admin:manage_roles';

const USER_PERMISSIONS: readonly Permission[] = [
  'report:create',
  'report:vote',
  'report:comment',
  'region:rate',
  'content:flag',
];

const MOD_PERMISSIONS: readonly Permission[] = [
  ...USER_PERMISSIONS,
  'mod:verify',
  'mod:hide',
  'mod:resolve',
  'mod:autoverify',
];

const ADMIN_PERMISSIONS: readonly Permission[] = [...MOD_PERMISSIONS, 'admin:manage_roles'];

const ROLE_PERMISSION_MAP: Record<UserRole, ReadonlySet<Permission>> = {
  user: new Set(USER_PERMISSIONS),
  moderator: new Set(MOD_PERMISSIONS),
  admin: new Set(ADMIN_PERMISSIONS),
};

export function hasPermission(role: UserRole | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSION_MAP[role]?.has(permission) ?? false;
}

export function isAdminRole(role: UserRole | null | undefined): boolean {
  return role === 'admin';
}

export function assertSessionPermission(
  session: ActiveSession | null,
  permission: Permission,
): { ok: true; session: ActiveSession } | { ok: false; status: 401 | 403; error: string } {
  if (!session) {
    return { ok: false, status: 401, error: 'Autentikasi diperlukan.' };
  }
  if (!hasPermission(session.role, permission)) {
    return {
      ok: false,
      status: 403,
      error:
        permission === 'admin:manage_roles'
          ? 'Akses ditolak: hanya Admin yang dapat mengelola role pengguna.'
          : 'Akses ditolak: membutuhkan hak akses moderator atau admin.',
    };
  }
  return { ok: true, session };
}

export function maskEmailForAudit(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const visible = local.slice(0, 2);
  return `${visible}${'*'.repeat(Math.max(2, local.length - 2))}@${domain}`;
}
