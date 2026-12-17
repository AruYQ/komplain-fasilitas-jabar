import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createReport,
  registerUpload,
  getReportDetail,
  toggleVote,
} from '@/features/reports/repository';
import type { ActiveSession } from '@/lib/auth-session';
import {
  loginWithGoogleSandbox,
  loginWithWebsiteCredentials,
  registerWebsiteUser,
  verifyWebsiteOtp,
} from '@/lib/auth-users-store';
import { signSessionToken, verifySessionToken } from '@/lib/security/auth-crypto';
import { deliverOtpChallenge } from '@/lib/security/otp-mailer';

const AUTHOR_USER: ActiveSession = {
  userId: 'warga-auto-0',
  username: 'warga.auto',
  displayName: 'Warga Bandung',
  role: 'user',
  mode: 'website',
};

describe('Auth (scrypt + OTP + Google + HMAC) & Automated Verified Consensus', () => {
  let tmpDir: string;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kfj-auth-'));
    process.env.KFJ_USERS_STORE_PATH = path.join(tmpDir, 'users.json');
    process.env.KFJ_LOCAL_STORE_PATH = path.join(tmpDir, 'store.json');
    process.env.AUTH_SESSION_SECRET = 'test-super-secret-signing-key-32-chars-min!!';
  });

  afterAll(async () => {
    delete process.env.KFJ_USERS_STORE_PATH;
    delete process.env.KFJ_LOCAL_STORE_PATH;
    delete process.env.AUTH_SESSION_SECRET;
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('requires legal consent, hashes passwords, verifies 6-digit OTP, and signs HMAC session tokens', async () => {
    await expect(
      registerWebsiteUser({
        displayName: 'Budi Santoso',
        username: 'budi.bandung',
        email: 'budi@example.com',
        password: 'Password123',
        regionSlug: 'kota-bandung',
        termsAccepted: false,
      }),
    ).rejects.toThrow();

    const pending = await registerWebsiteUser({
      displayName: 'Budi Santoso',
      username: 'budi.bandung',
      email: 'Budi@Example.com',
      password: 'Password123',
      regionSlug: 'kota-bandung',
      termsAccepted: true,
    });
    expect(pending.devOtpCode).toMatch(/^\d{6}$/);

    // Wrong OTP fails safely
    await expect(
      verifyWebsiteOtp({ email: 'budi@example.com', code: '000000' }),
    ).rejects.toMatchObject({ statusCode: 401 });

    // Correct OTP verifies user
    const verified = await verifyWebsiteOtp({
      email: 'budi@example.com',
      code: pending.devOtpCode,
    });
    expect(verified.email).toBe('budi@example.com');
    expect(verified.provider).toBe('website');

    // HMAC session token rejects tampering
    const token = await signSessionToken({
      userId: verified.id,
      username: verified.username,
      displayName: verified.displayName,
      role: verified.role,
      provider: 'website',
    });
    const decoded = await verifySessionToken(token);
    expect(decoded?.userId).toBe(verified.id);

    const tampered = `${token.slice(0, -2)}xx`;
    expect(await verifySessionToken(tampered)).toBeNull();
  });

  it('enforces brute-force account lockout after 5 wrong logins and supports 2FA + Google sandbox', async () => {
    const res = await registerWebsiteUser({
      displayName: 'Ani Rahma',
      username: 'ani.cimahi',
      email: 'ani@example.com',
      password: 'AmanJabar99',
      regionSlug: 'kota-cimahi',
      termsAccepted: true,
    });
    await verifyWebsiteOtp({ email: 'ani@example.com', code: res.devOtpCode });

    // Optional 2FA OTP challenge on login
    const twoFa = await loginWithWebsiteCredentials({
      email: 'ani@example.com',
      password: 'AmanJabar99',
      requireOtp2fa: true,
    });
    expect(twoFa.status).toBe('otp_required');
    if (twoFa.status === 'otp_required') {
      const confirmed = await verifyWebsiteOtp({
        email: 'ani@example.com',
        code: twoFa.devOtpCode,
      });
      expect(confirmed.username).toBe('ani.cimahi');
    }

    // 5 wrong passwords trigger 423 account lock
    for (let i = 0; i < 5; i += 1) {
      await expect(
        loginWithWebsiteCredentials({
          email: 'ani@example.com',
          password: 'WrongPassword1',
        }),
      ).rejects.toMatchObject({ statusCode: 401 });
    }
    await expect(
      loginWithWebsiteCredentials({
        email: 'ani@example.com',
        password: 'AmanJabar99',
      }),
    ).rejects.toMatchObject({ statusCode: 423 });

    // Google sandbox login creates verified google account
    const googleUser = await loginWithGoogleSandbox({
      email: 'sari.google@gmail.com',
      displayName: 'Sari Google',
      regionSlug: 'kota-bogor',
      termsAccepted: true,
    });
    expect(googleUser.provider).toBe('google');
    expect(googleUser.regionHint).toBe('Kota Bogor');
  });

  it('auto-verifies photo report at >= 5 non-author votes and blocks PII/spam reports into moderator flags', async () => {
    await registerUpload({
      ownerId: AUTHOR_USER.userId,
      storagePath: '/api/media/warga-auto-0/photo-1.webp',
      thumbPath: '/api/media/warga-auto-0/photo-1_thumb.webp',
      purpose: 'awal',
    });
    const cleanReport = await createReport({
      author: AUTHOR_USER,
      title: 'Jalan berlubang parah di dekat Simpang Dago',
      body: 'Lubang aspal sedalam 15 cm membahayakan pengendara motor setiap malam saat hujan turun.',
      regionSlug: 'kota-bandung',
      categorySlug: 'jalan-trotoar',
      districtName: 'Coblong',
      photos: [
        {
          storagePath: '/api/media/warga-auto-0/photo-1.webp',
          thumbPath: '/api/media/warga-auto-0/photo-1_thumb.webp',
        },
      ],
    });
    expect(cleanReport.status).toBe('baru');

    // Author auto-vote does not count: 5 non-author upvotes are required.
    for (let i = 1; i <= 4; i += 1) {
      const vote = await toggleVote(cleanReport.id, `voter-clean-${i}`, 1);
      expect(vote.autoVerified).toBe(false);
    }
    const fifthVote = await toggleVote(cleanReport.id, 'voter-clean-5', 1);
    expect(fifthVote.voteCount).toBe(6);
    expect(fifthVote.autoVerified).toBe(true);

    const updatedDetail = await getReportDetail(cleanReport.id, AUTHOR_USER.userId);
    expect(updatedDetail?.status).toBe('terverifikasi');
    expect(updatedDetail?.statusHistory.some((h) => h.actorId === 'system-autoverify')).toBe(true);

    // Report containing a private phone number is rejected before it can
    // ever reach the public feed (previously it published, then flagged).
    await expect(
      createReport({
        author: AUTHOR_USER,
        title: 'Lampu jalan mati tolong hubungi 081234567890 secepatnya',
        body: 'Lampu penerangan jalan umum mati total sudah 5 malam di depan gang utama warga.',
        regionSlug: 'kota-bandung',
        categorySlug: 'lampu-jalan',
      }),
    ).rejects.toThrow('telepon');

    // Explicit non-production sandbox mode shows the OTP locally
    delete process.env.RESEND_API_KEY;
    process.env.ENABLE_OTP_SANDBOX = 'true';
    const delivery = await deliverOtpChallenge({
      email: 'warga@example.com',
      code: '123456',
      purpose: 'register',
    });
    expect(delivery.delivery).toBe('sandbox');
    expect(delivery.devOtpCode).toBe('123456');
  });
});
