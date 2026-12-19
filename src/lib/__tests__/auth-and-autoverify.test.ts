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
import { hashOtpCode, signSessionToken, verifySessionToken } from '@/lib/security/auth-crypto';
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
      pwv: 'test-fingerprint',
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

  it('pending registration does not reserve its username against another email', async () => {
    // First signup reaches the OTP stage with an email that turns out wrong.
    const firstTry = await registerWebsiteUser({
      displayName: 'Dedi Salah Email',
      username: 'dedi.jabar',
      email: 'dedi.salah@example.com',
      password: 'Password123',
      regionSlug: 'kota-bandung',
      termsAccepted: true,
    });
    expect(firstTry.devOtpCode).toMatch(/^\d{6}$/);

    // Retrying the same email refreshes the pending registration as before.
    const retrySameEmail = await registerWebsiteUser({
      displayName: 'Dedi Salah Email',
      username: 'dedi.jabar',
      email: 'dedi.salah@example.com',
      password: 'Password123',
      regionSlug: 'kota-bandung',
      termsAccepted: true,
    });
    expect(retrySameEmail.devOtpCode).toMatch(/^\d{6}$/);

    // A different email can claim the same username while the first is
    // still unverified, and receives its own OTP.
    const secondTry = await registerWebsiteUser({
      displayName: 'Dedi Asli',
      username: 'dedi.jabar',
      email: 'dedi.asli@example.com',
      password: 'Password123',
      regionSlug: 'kota-bandung',
      termsAccepted: true,
    });
    expect(secondTry.devOtpCode).toMatch(/^\d{6}$/);

    // The released pending no longer holds the username and its OTP is dead.
    await expect(
      verifyWebsiteOtp({ email: 'dedi.salah@example.com', code: retrySameEmail.devOtpCode }),
    ).rejects.toMatchObject({ statusCode: 401 });
    const storeRaw = await fs.readFile(process.env.KFJ_USERS_STORE_PATH as string, 'utf8');
    const store = JSON.parse(storeRaw) as {
      users: Array<{ email: string; username: string; emailVerified: boolean }>;
    };
    const released = store.users.find((u) => u.email === 'dedi.salah@example.com');
    expect(released?.username).not.toBe('dedi.jabar');
    expect(released?.username).toMatch(/^pending-[a-z0-9-]{3,16}$/);
    expect(released?.emailVerified).toBe(false);

    // The new owner verifies and now truly reserves the username.
    const verified = await verifyWebsiteOtp({
      email: 'dedi.asli@example.com',
      code: secondTry.devOtpCode,
    });
    expect(verified.username).toBe('dedi.jabar');
    await expect(
      registerWebsiteUser({
        displayName: 'Dedi Peniru',
        username: 'dedi.jabar',
        email: 'dedi.peniru@example.com',
        password: 'Password123',
        regionSlug: 'kota-bandung',
        termsAccepted: true,
      }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it('verify OTP rejects when a verified account already owns the username', async () => {
    // Craft the race directly in the store: a pending account whose
    // username was verified by someone else in the meantime.
    const storePath = process.env.KFJ_USERS_STORE_PATH as string;
    const store = JSON.parse(await fs.readFile(storePath, 'utf8')) as {
      version: number;
      users: Array<Record<string, unknown>>;
    };
    const nowIso = new Date().toISOString();
    const base = {
      displayName: 'Balapan Username',
      initials: 'BU',
      avatarUrl: null,
      bannerUrl: null,
      role: 'user',
      regionSlug: 'kota-bandung',
      regionHint: 'Kota Bandung',
      provider: 'website',
      passwordHash: null,
      termsAcceptedAt: nowIso,
      failedLoginAttempts: 0,
      lockedUntil: null,
      otpAttempts: 0,
      otpLastSentAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    store.users.push(
      {
        ...base,
        id: 'web-race-verified',
        email: 'race.menang@example.com',
        username: 'race.jabar',
        emailVerified: true,
        otpHash: null,
        otpSalt: null,
        otpExpiresAt: null,
        otpPurpose: null,
      },
      {
        ...base,
        id: 'web-race-pending',
        email: 'race.kalah@example.com',
        username: 'race.jabar',
        emailVerified: false,
        otpHash: hashOtpCode('race.kalah@example.com', '123456', 'race-salt'),
        otpSalt: 'race-salt',
        otpExpiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
        otpPurpose: 'register',
      },
    );
    await fs.writeFile(storePath, JSON.stringify(store, null, 2), 'utf8');

    await expect(
      verifyWebsiteOtp({ email: 'race.kalah@example.com', code: '123456' }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'username_taken' });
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
