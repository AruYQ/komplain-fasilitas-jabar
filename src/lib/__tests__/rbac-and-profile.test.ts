import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createReport, getPublicUserProfile } from '@/features/reports/repository';
import type { ActiveSession } from '@/lib/auth-session';
import {
  getWebsiteUserById,
  registerWebsiteUser,
  updateWebsiteUserRole,
  verifyWebsiteOtp,
} from '@/lib/auth-users-store';
import { AUTH_SESSION_COOKIE_NAME } from '@/lib/security/auth-crypto';
import { assertSessionPermission, hasPermission } from '@/lib/security/rbac';
import { proxy } from '@/proxy';

describe('RBAC, Next.js Proxy Token Guard, & Public Profile /u/[username]', () => {
  let tmpDir: string;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kfj-rbac-'));
    process.env.KFJ_USERS_STORE_PATH = path.join(tmpDir, 'users.json');
    process.env.KFJ_LOCAL_STORE_PATH = path.join(tmpDir, 'store.json');
    process.env.AUTH_SESSION_SECRET = 'test-rbac-secret-signing-key-32-chars!!';
  });

  afterAll(async () => {
    delete process.env.KFJ_USERS_STORE_PATH;
    delete process.env.KFJ_LOCAL_STORE_PATH;
    delete process.env.AUTH_SESSION_SECRET;
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('enforces strict RBAC permission matrix across user, moderator, and admin', () => {
    expect(hasPermission('user', 'report:create')).toBe(true);
    expect(hasPermission('user', 'mod:verify')).toBe(false);
    expect(hasPermission('user', 'admin:manage_roles')).toBe(false);

    expect(hasPermission('moderator', 'mod:verify')).toBe(true);
    expect(hasPermission('moderator', 'mod:hide')).toBe(true);
    expect(hasPermission('moderator', 'admin:manage_roles')).toBe(false);

    expect(hasPermission('admin', 'mod:verify')).toBe(true);
    expect(hasPermission('admin', 'admin:manage_roles')).toBe(true);

    const guestCheck = assertSessionPermission(null, 'mod:verify');
    expect(guestCheck.ok).toBe(false);
    if (!guestCheck.ok) expect(guestCheck.status).toBe(401);
  });

  it('blocks non-admin role edits, prevents self-lockout, and promotes user -> moderator cleanly', async () => {
    const reg = await registerWebsiteUser({
      displayName: 'Dian Pertiwi',
      username: 'dian.bogor',
      email: 'dian.bogor@example.com',
      password: 'PasswordKuat1',
      regionSlug: 'kota-bogor',
      termsAccepted: true,
    });
    const verified = await verifyWebsiteOtp({
      email: 'dian.bogor@example.com',
      code: reg.devOtpCode,
    });

    // Moderator cannot manage roles (403)
    await expect(
      updateWebsiteUserRole({
        actorId: 'dummy-mod-1',
        actorRole: 'moderator',
        targetUserId: verified.id,
        nextRole: 'moderator',
      }),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Admin cannot change own role (400)
    await expect(
      updateWebsiteUserRole({
        actorId: 'dummy-admin-1',
        actorRole: 'admin',
        targetUserId: 'dummy-admin-1',
        nextRole: 'user',
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Admin promotes Dian to moderator -> live lookup reflects immediately
    const promoted = await updateWebsiteUserRole({
      actorId: 'dummy-admin-1',
      actorRole: 'admin',
      targetUserId: verified.id,
      nextRole: 'moderator',
    });
    expect(promoted.role).toBe('moderator');

    const liveCheck = await getWebsiteUserById(verified.id);
    expect(liveCheck?.role).toBe('moderator');
  });

  it('strips tampered HMAC cookies and blocks unauthorized /api/admin requests in proxy', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/roles', {
      method: 'GET',
      headers: {
        cookie: `${AUTH_SESSION_COOKIE_NAME}=tampered.invalidSignature`,
      },
    });
    const res = await proxy(req);
    expect(res.status).toBe(401);
    const setCookieHeader = res.headers.get('set-cookie') ?? '';
    expect(setCookieHeader).toContain(`${AUTH_SESSION_COOKIE_NAME}=`);
  });

  it('builds public Reddit-style /u/[username] profile without exposing private PII', async () => {
    const reg = await registerWebsiteUser({
      displayName: 'Galuh Pratama',
      username: 'galuh.depok',
      email: 'galuh.private@example.com',
      password: 'PasswordKuat1',
      regionSlug: 'kota-depok',
      termsAccepted: true,
    });
    const user = await verifyWebsiteOtp({
      email: 'galuh.private@example.com',
      code: reg.devOtpCode,
    });

    const session: ActiveSession = {
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      mode: 'website',
    };

    await createReport({
      author: session,
      title: 'Drainase mampet depan stasiun Depok Baru',
      body: 'Air menggenang setiap hujan lebat karena saluran tertutup sedimen.',
      regionSlug: 'kota-depok',
      categorySlug: 'drainase-banjir',
      districtName: 'Pancoran Mas',
    });

    const profile = await getPublicUserProfile('galuh.depok', null);
    expect(profile).not.toBeNull();
    expect(profile?.displayName).toBe('Galuh Pratama');
    expect(profile?.stats.totalReports).toBe(1);
    expect(profile?.reports[0]?.regionSlug).toBe('kota-depok');
    expect('email' in (profile ?? {})).toBe(false);
    expect(JSON.stringify(profile)).not.toContain('galuh.private@example.com');
  });
});
