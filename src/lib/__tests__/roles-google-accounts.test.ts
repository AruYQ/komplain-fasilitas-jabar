import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  getWebsiteUserById,
  listWebsiteUsersForAdmin,
  registerWebsiteUser,
  updateWebsiteUserRole,
  verifyWebsiteOtp,
} from '@/lib/auth-users-store';
import { hasPermission } from '@/lib/security/rbac';

describe('role system: Google + website accounts', () => {
  let tmpDir: string;
  let usersPath: string;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kfj-roles-'));
    usersPath = path.join(tmpDir, 'users.json');
    process.env.KFJ_USERS_STORE_PATH = usersPath;
  });

  afterAll(async () => {
    delete process.env.KFJ_USERS_STORE_PATH;
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('promotes and demotes a verified account, persists, and audits both', async () => {
    const reg = await registerWebsiteUser({
      displayName: 'Sari Wulandari',
      username: 'sari.bandung',
      email: 'sari.bandung@example.com',
      password: 'Sari-Bandung-2026!',
      regionSlug: 'kota-bandung',
      termsAccepted: true,
    });
    // Unverified pending accounts are not promotable real accounts yet.
    expect((await listWebsiteUsersForAdmin()).some((u) => u.username === 'sari.bandung')).toBe(
      false,
    );
    const verified = await verifyWebsiteOtp({
      email: 'sari.bandung@example.com',
      code: reg.devOtpCode,
    });
    expect((await listWebsiteUsersForAdmin()).some((u) => u.id === verified.id)).toBe(true);

    const promoted = await updateWebsiteUserRole({
      actorId: 'admin-actor',
      actorRole: 'admin',
      targetUserId: verified.id,
      nextRole: 'moderator',
    });
    expect(promoted.role).toBe('moderator');
    expect((await getWebsiteUserById(verified.id))?.role).toBe('moderator');
    // A moderator can hide; a citizen cannot. Same check for Google
    // sessions, which carry the stored profile role.
    expect(hasPermission('moderator', 'mod:hide')).toBe(true);
    expect(hasPermission('user', 'mod:hide')).toBe(false);
    expect(hasPermission('moderator', 'admin:manage_roles')).toBe(false);

    const demoted = await updateWebsiteUserRole({
      actorId: 'admin-actor',
      actorRole: 'admin',
      targetUserId: verified.id,
      nextRole: 'user',
    });
    expect(demoted.role).toBe('user');
    expect((await getWebsiteUserById(verified.id))?.role).toBe('user');

    const db = JSON.parse(await fs.readFile(usersPath, 'utf8')) as {
      roleAudit?: Array<{ fromRole: string; toRole: string }>;
    };
    expect(db.roleAudit?.map((a) => `${a.fromRole}->${a.toRole}`)).toEqual([
      'user->moderator',
      'moderator->user',
    ]);
  });

  it('migration 0015 lists real Google accounts, audits role changes, never lowers rank on sync', async () => {
    const sql = await fs.readFile(
      path.join(process.cwd(), 'supabase/migrations/0015_roles_google_accounts.sql'),
      'utf8',
    );
    expect(sql).toContain("p.provider = 'google'");
    expect(sql).toContain('a.email_verified = true');
    expect(sql).toContain('coalesce(p.is_dummy, false) = false');
    expect(sql).toContain(
      'kfj_admin_set_profile_role(\n  p_secret text, p_actor_id uuid, p_user_id uuid, p_role text',
    );
    expect(sql).toContain('INSERT INTO public.moderation_audit');
    expect(sql).toContain("'role_change', 'profile'");
    expect(sql).toContain("WHEN public.profiles.role = 'admin' OR EXCLUDED.role = 'admin'");
    expect(sql).toContain("WHEN public.profiles.role = 'moderator' OR EXCLUDED.role = 'moderator'");
    // Old 3-arg overload dropped so PostgREST cannot pick it ambiguously.
    expect(sql).toContain(
      'DROP FUNCTION IF EXISTS public.kfj_admin_set_profile_role(text, uuid, text);',
    );
  });

  it('app calls the role RPC with the actor and gates hide server-side', async () => {
    const store = await fs.readFile(
      path.join(process.cwd(), 'src/lib/auth-users-store.ts'),
      'utf8',
    );
    expect(store).toContain('p_actor_id: toSupabaseUserUuid(input.actorId)');
    const statusRoute = await fs.readFile(
      path.join(process.cwd(), 'src/app/api/reports/[id]/status/route.ts'),
      'utf8',
    );
    expect(statusRoute).toContain("assertSessionPermission(session, 'mod:hide')");
  });
});
