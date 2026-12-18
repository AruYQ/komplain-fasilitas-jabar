import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  getWebsiteUserById,
  listWebsiteUsersForAdmin,
  mergeAdminUserSummaries,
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
    // Unverified pending accounts are listed and labelled, not hidden:
    // hiding them made real friends impossible to promote.
    const pending = (await listWebsiteUsersForAdmin()).find((u) => u.username === 'sari.bandung');
    expect(pending).toBeTruthy();
    expect(pending?.emailVerified).toBe(false);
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

describe('roles list: all real accounts (0016)', () => {
  it('includes supabase provider and unverified website, excludes dummy/seed', () => {
    const merged = mergeAdminUserSummaries(
      [],
      [
        {
          id: '11111111-1111-4111-8111-111111111111',
          username: 'aghadustinr.0814',
          display_name: 'Icicle',
          initials: 'IC',
          role: 'admin',
          provider: 'supabase',
          email_verified: true,
          region_hint: 'Kota Bandung',
          created_at: '2026-12-17T00:00:00.000Z',
        },
        {
          id: '22222222-2222-4222-8222-222222222222',
          username: 'rafa.teman',
          display_name: 'Rafa',
          initials: 'RA',
          role: 'user',
          provider: 'website',
          email_verified: false,
          region_hint: 'Kota Bandung',
          created_at: '2026-12-17T01:00:00.000Z',
        },
        {
          id: '33333333-3333-4333-8333-333333333333',
          username: 'mod.jabar',
          display_name: 'Moderator Jabar',
          role: 'moderator',
          provider: 'dummy',
          is_dummy: true,
          created_at: '2026-12-17T02:00:00.000Z',
        },
        {
          id: '44444444-4444-4444-8444-444444444444',
          username: 'galih.cimahi',
          display_name: 'Galih',
          role: 'user',
          provider: 'website',
          email_verified: false,
          created_at: '2026-12-17T03:00:00.000Z',
        },
      ],
    );
    expect(merged.map((u) => u.username)).toEqual(['aghadustinr.0814', 'rafa.teman']);
    expect(merged[0]?.provider).toBe('supabase');
    expect(merged[0]?.role).toBe('admin');
    expect(merged[1]?.emailVerified).toBe(false);
  });

  it('migration 0016 has no provider allow-list, verified filter, or limit', async () => {
    const sql = await fs.readFile(
      path.join(process.cwd(), 'supabase/migrations/0016_roles_list_all_accounts.sql'),
      'utf8',
    );
    expect(sql).toContain("'email_verified'");
    expect(sql).toContain("IN ('google', 'supabase')");
    expect(sql).toContain('LEFT JOIN private.website_accounts');
    expect(sql).not.toMatch(/LIMIT\s+\d/i);
    expect(sql).not.toContain('a.email_verified = true');
    expect(sql).toContain("public.profiles.provider IN ('google', 'website', 'supabase')");
  });
});
