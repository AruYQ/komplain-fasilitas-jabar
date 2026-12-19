import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  getWebsiteUserPasswordFingerprint,
  loginWithGoogleSandbox,
  loginWithWebsiteCredentials,
  registerWebsiteUser,
  requestPasswordReset,
  resetPasswordWithOtp,
  verifyWebsiteOtp,
} from '@/lib/auth-users-store';
import { signSessionToken, verifySessionToken } from '@/lib/security/auth-crypto';

const OLD_PASSWORD = 'SandiLama123';
const NEW_PASSWORD = 'SandiBaru456';

async function createVerifiedUser(email: string, username: string) {
  const pending = await registerWebsiteUser({
    displayName: 'Warga Uji',
    username,
    email,
    password: OLD_PASSWORD,
    regionSlug: 'kota-bandung',
    termsAccepted: true,
  });
  return verifyWebsiteOtp({ email, code: pending.devOtpCode });
}

describe('forgot password (reset OTP rules)', () => {
  let tmpDir: string;
  let storePath: string;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kfj-forgot-'));
    storePath = path.join(tmpDir, 'users.json');
    process.env.KFJ_USERS_STORE_PATH = storePath;
    process.env.AUTH_SESSION_SECRET = 'forgot-password-test-secret-at-least-32-chars';
  });

  afterAll(async () => {
    delete process.env.KFJ_USERS_STORE_PATH;
    delete process.env.AUTH_SESSION_SECRET;
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('unknown, unverified, and Google-only emails are not eligible (generic response)', async () => {
    expect(await requestPasswordReset({ email: 'tidakada@example.com' })).toEqual({
      sent: false,
      reason: 'not_eligible',
    });

    await registerWebsiteUser({
      displayName: 'Belum Verifikasi',
      username: 'belum.verif',
      email: 'belum@example.com',
      password: OLD_PASSWORD,
      termsAccepted: true,
    });
    expect(await requestPasswordReset({ email: 'belum@example.com' })).toEqual({
      sent: false,
      reason: 'not_eligible',
    });

    await loginWithGoogleSandbox({
      email: 'google.only@example.com',
      displayName: 'Google Only',
      termsAccepted: true,
    });
    expect(await requestPasswordReset({ email: 'google.only@example.com' })).toEqual({
      sent: false,
      reason: 'not_eligible',
    });
  });

  it('reset code is single-use, old password dies, new password logs in, old sessions invalid', async () => {
    const user = await createVerifiedUser('reset@example.com', 'reset.warga');
    const fingerprintBefore = await getWebsiteUserPasswordFingerprint(user.id);
    const oldToken = await signSessionToken({
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      provider: 'website',
      pwv: fingerprintBefore ?? '',
    });

    const request = await requestPasswordReset({ email: 'reset@example.com' });
    expect(request.sent).toBe(true);
    if (!request.sent) throw new Error('expected reset code');
    expect(request.expiresInSec).toBe(15 * 60);

    // Cooldown: an immediate second request sends nothing new.
    expect(await requestPasswordReset({ email: 'reset@example.com' })).toEqual({
      sent: false,
      reason: 'cooldown',
    });

    // A reset code must not work as a login/registration OTP.
    await expect(
      verifyWebsiteOtp({ email: 'reset@example.com', code: request.code }),
    ).rejects.toThrow();

    // Weak new password is rejected without burning the code.
    await expect(
      resetPasswordWithOtp({
        email: 'reset@example.com',
        code: request.code,
        newPassword: 'lemah',
      }),
    ).rejects.toThrow();

    await resetPasswordWithOtp({
      email: 'reset@example.com',
      code: request.code,
      newPassword: NEW_PASSWORD,
    });

    // Single-use: the same code cannot reset again.
    await expect(
      resetPasswordWithOtp({
        email: 'reset@example.com',
        code: request.code,
        newPassword: 'SandiLain789',
      }),
    ).rejects.toThrow();

    // Old password fails, new password succeeds.
    await expect(
      loginWithWebsiteCredentials({ email: 'reset@example.com', password: OLD_PASSWORD }),
    ).rejects.toThrow();
    const login = await loginWithWebsiteCredentials({
      email: 'reset@example.com',
      password: NEW_PASSWORD,
    });
    expect(login.status).toBe('authenticated');

    // Session invalidation: pre-reset token fingerprint no longer matches.
    const decoded = await verifySessionToken(oldToken);
    const fingerprintAfter = await getWebsiteUserPasswordFingerprint(user.id);
    expect(decoded?.pwv).toBe(fingerprintBefore);
    expect(fingerprintAfter).not.toBe(fingerprintBefore);
  });

  it('wrong codes burn after 5 attempts and a new code invalidates the old one', async () => {
    await createVerifiedUser('burn@example.com', 'burn.warga');
    const first = await requestPasswordReset({ email: 'burn@example.com' });
    if (!first.sent) throw new Error('expected reset code');
    const wrong = first.code === '000000' ? '111111' : '000000';

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(
        resetPasswordWithOtp({
          email: 'burn@example.com',
          code: wrong,
          newPassword: NEW_PASSWORD,
        }),
      ).rejects.toThrow();
    }
    // Even the correct code is dead after 5 wrong attempts.
    await expect(
      resetPasswordWithOtp({
        email: 'burn@example.com',
        code: first.code,
        newPassword: NEW_PASSWORD,
      }),
    ).rejects.toThrow();

    // Simulate cooldown passing, then a fresh code replaces the old one.
    const raw = JSON.parse(await fs.readFile(storePath, 'utf8')) as {
      users: Array<Record<string, unknown>>;
    };
    const row = raw.users.find((u) => u.email === 'burn@example.com');
    if (!row) throw new Error('user row missing');
    row.otpLastSentAt = new Date(Date.now() - 61_000).toISOString();
    await fs.writeFile(storePath, JSON.stringify(raw), 'utf8');

    const second = await requestPasswordReset({ email: 'burn@example.com' });
    if (!second.sent) throw new Error('expected second reset code');
    if (second.code !== first.code) {
      await expect(
        resetPasswordWithOtp({
          email: 'burn@example.com',
          code: first.code,
          newPassword: NEW_PASSWORD,
        }),
      ).rejects.toThrow();
    }
    await resetPasswordWithOtp({
      email: 'burn@example.com',
      code: second.code,
      newPassword: NEW_PASSWORD,
    });
  });

  it('expired reset code is rejected', async () => {
    await createVerifiedUser('expired@example.com', 'expired.warga');
    const request = await requestPasswordReset({ email: 'expired@example.com' });
    if (!request.sent) throw new Error('expected reset code');

    const raw = JSON.parse(await fs.readFile(storePath, 'utf8')) as {
      users: Array<Record<string, unknown>>;
    };
    const row = raw.users.find((u) => u.email === 'expired@example.com');
    if (!row) throw new Error('user row missing');
    row.otpExpiresAt = new Date(Date.now() - 1000).toISOString();
    await fs.writeFile(storePath, JSON.stringify(raw), 'utf8');

    await expect(
      resetPasswordWithOtp({
        email: 'expired@example.com',
        code: request.code,
        newPassword: NEW_PASSWORD,
      }),
    ).rejects.toThrow();
  });
});
