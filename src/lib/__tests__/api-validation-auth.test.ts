import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const cookieJar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name) } : undefined),
    getAll: () => [...cookieJar.entries()].map(([name, value]) => ({ name, value })),
    set: () => {},
  }),
}));

import { POST as loginPost } from '@/app/api/auth/login/route';
import { GET as meGet } from '@/app/api/auth/me/route';
import { POST as logoutPost } from '@/app/api/auth/logout/route';
import { POST as registerPost } from '@/app/api/auth/register/route';
import { POST as resendOtpPost } from '@/app/api/auth/resend-otp/route';
import { POST as verifyOtpPost } from '@/app/api/auth/verify-otp/route';
import { POST as googlePost } from '@/app/api/auth/google/route';
import { PATCH as profilePatch } from '@/app/api/profile/route';
import { PUT as followedPut } from '@/app/api/profile/followed-regions/route';
import {
  GET as notificationsGet,
  PATCH as notificationsPatch,
} from '@/app/api/notifications/route';
import {
  getPublicWebsiteUserByAuthorId,
  getWebsiteUserByUsername,
  isReservedUsername,
  loginWithGoogleSandbox,
  registerWebsiteUser,
  resendWebsiteOtp,
  verifyWebsiteOtp,
} from '@/lib/auth-users-store';
import {
  PayloadValidationError,
  assertPlainObject,
  enumField,
  readJsonBodyLimited,
  sanitizeDisplayName,
  sanitizeUsernameInput,
  stringField,
} from '@/lib/security/payload-validation';
import { isSafeClientMessage, safeErrorResponse } from '@/lib/security/safe-errors';

let ipCounter = 0;
function jsonRequest(url: string, body: unknown, method = 'POST'): Request {
  ipCounter += 1;
  return new Request(url, {
    method,
    headers: {
      'content-type': 'application/json',
      host: 'localhost:3000',
      origin: 'http://localhost:3000',
      'x-forwarded-for': `198.51.100.${ipCounter % 250}`,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const STRONG_PASSWORD = 'SandiKuat123';

describe('payload validation helpers', () => {
  it('rejects null/array/scalar roots and dangerous keys', () => {
    for (const bad of [null, [], 'x', 42, true]) {
      expect(() => assertPlainObject(bad)).toThrow(PayloadValidationError);
    }
    expect(() => assertPlainObject(JSON.parse('{"__proto__":{"a":1}}'))).toThrow(
      PayloadValidationError,
    );
    expect(() => assertPlainObject({ nested: { constructor: 1 } })).toThrow(PayloadValidationError);
    expect(assertPlainObject({ ok: 1 })).toEqual({ ok: 1 });
  });

  it('stringField/enumField reject wrong types instead of coercing', () => {
    expect(() => stringField({ email: 123 }, 'email', { required: true })).toThrow(
      PayloadValidationError,
    );
    expect(() => stringField({ email: { $gt: '' } }, 'email', { required: true })).toThrow(
      PayloadValidationError,
    );
    expect(() => stringField({}, 'email', { required: true })).toThrow(PayloadValidationError);
    expect(stringField({ email: ' a@b.co ' }, 'email')).toBe('a@b.co');
    expect(() => enumField({ purpose: 'admin' }, 'purpose', ['register', 'login'])).toThrow(
      PayloadValidationError,
    );
    expect(enumField({ purpose: 'login' }, 'purpose', ['register', 'login'])).toBe('login');
  });

  it('readJsonBodyLimited enforces actual streamed bytes, not headers', async () => {
    const big = JSON.stringify({ email: `${'a'.repeat(5000)}@example.com` });
    const req = new Request('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': '2' },
      body: big,
    });
    await expect(readJsonBodyLimited(req, { maxBytes: 1024 })).rejects.toMatchObject({
      statusCode: 400,
    });

    // Chunked stream without any content-length.
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"email":"'));
        controller.enqueue(new TextEncoder().encode('x'.repeat(3000)));
        controller.enqueue(new TextEncoder().encode('"}'));
        controller.close();
      },
    });
    const chunked = new Request('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: stream,
      // @ts-expect-error duplex is required by Node for stream bodies
      duplex: 'half',
    });
    await expect(readJsonBodyLimited(chunked, { maxBytes: 1024 })).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it('readJsonBodyLimited rejects bad content-type, malformed JSON, non-object roots', async () => {
    const wrongType = new Request('http://localhost/x', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: '{"a":1}',
    });
    await expect(readJsonBodyLimited(wrongType)).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      readJsonBodyLimited(jsonRequest('http://localhost/x', '{not json')),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      readJsonBodyLimited(jsonRequest('http://localhost/x', 'null')),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      readJsonBodyLimited(jsonRequest('http://localhost/x', '[1,2]')),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(readJsonBodyLimited(jsonRequest('http://localhost/x', ''))).rejects.toMatchObject({
      statusCode: 400,
    });
    await expect(
      readJsonBodyLimited(jsonRequest('http://localhost/x', ''), { allowEmpty: true }),
    ).resolves.toEqual({});
  });

  it('sanitises bidi/zero-width/control chars but keeps Indonesian names and emoji', () => {
    expect(sanitizeDisplayName('Aru\u202Eevil\u200B Budi\u0007')).toBe('Aruevil Budi');
    expect(sanitizeDisplayName('\u2066Admin\u2069 Jabar')).toBe('Admin Jabar');
    expect(sanitizeDisplayName('Siti Nurhaliza 🌸')).toBe('Siti Nurhaliza 🌸');
    expect(sanitizeDisplayName('Keluarga 👨‍👩‍👧 Bandung')).toBe('Keluarga 👨‍👩‍👧 Bandung');
    expect(sanitizeDisplayName('Dewi\nLestari\tSari')).toBe('Dewi Lestari Sari');
    expect(sanitizeUsernameInput('Ad\u202Emin.Jabar')).toBe('admin.jabar');
    expect(isReservedUsername(sanitizeUsernameInput('ad\u200Bmin'))).toBe(true);
  });
});

describe('safe errors', () => {
  it('never forwards raw upstream messages and logs without PII', async () => {
    const logged: string[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((line: unknown) => {
      logged.push(String(line));
    });
    try {
      const upstream = Object.assign(
        new Error(
          'duplicate key value violates unique constraint "profiles_pkey" for user budi@example.com (supabase postgres)',
        ),
        { code: '23505', statusCode: 500 },
      );
      const res = safeErrorResponse(upstream, {
        route: 'test/route',
        fallbackMessage: 'Gagal memproses.',
      });
      expect(res.status).toBe(500);
      const body = (await res.json()) as { error: string };
      expect(body.error).toBe('Gagal memproses.');
      expect(body.error).not.toContain('budi@example.com');
      expect(logged.join(' ')).not.toContain('budi@example.com');
      expect(logged.join(' ')).not.toContain('duplicate key');
      expect(logged.join(' ')).toContain('23505');
    } finally {
      spy.mockRestore();
    }
    expect(isSafeClientMessage('Email atau kata sandi salah.')).toBe(true);
    expect(isSafeClientMessage('error for budi@example.com')).toBe(false);
  });
});

describe('auth/profile/notifications routes (local store)', () => {
  let tmpDir: string;
  const savedEnv: Record<string, string | undefined> = {};

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kfj-api-validation-'));
    for (const key of [
      'KFJ_USERS_STORE_PATH',
      'KFJ_LOCAL_STORE_PATH',
      'AUTH_SESSION_SECRET',
      'NEXT_PUBLIC_SUPABASE_URL',
      'NEXT_PUBLIC_SUPABASE_ANON_KEY',
      'RESEND_API_KEY',
      'ENABLE_GOOGLE_SANDBOX',
      'ENABLE_OTP_SANDBOX',
    ]) {
      savedEnv[key] = process.env[key];
    }
    process.env.KFJ_USERS_STORE_PATH = path.join(tmpDir, 'users.json');
    process.env.KFJ_LOCAL_STORE_PATH = path.join(tmpDir, 'store.json');
    process.env.AUTH_SESSION_SECRET = 'test-secret-for-api-validation-suite-0123456789';
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.RESEND_API_KEY;
    process.env.ENABLE_OTP_SANDBOX = 'true';
  });

  afterAll(async () => {
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    cookieJar.clear();
  });

  it('login rejects null/array/wrong-type/unknown/oversized payloads with 400', async () => {
    for (const body of [
      'null',
      '[]',
      { email: 42, password: STRONG_PASSWORD },
      { email: { $ne: null }, password: STRONG_PASSWORD },
      { email: 'a@example.com', password: STRONG_PASSWORD, role: 'admin' },
      { email: 'a@example.com' },
      { email: 'a@example.com', password: STRONG_PASSWORD, requireOtp2fa: 'yes' },
    ]) {
      const res = await loginPost(jsonRequest('http://localhost:3000/api/auth/login', body));
      expect(res.status).toBe(400);
    }
    const oversized = await loginPost(
      jsonRequest('http://localhost:3000/api/auth/login', {
        email: `${'a'.repeat(9000)}@example.com`,
        password: STRONG_PASSWORD,
      }),
    );
    expect(oversized.status).toBe(400);
  });

  it('register -> OTP -> login happy path, generic anti-enumeration responses', async () => {
    const registerBody = {
      displayName: 'Budi\u202E Santoso 🌸',
      username: 'budi.validasi',
      email: 'budi.validasi@example.com',
      password: STRONG_PASSWORD,
      regionSlug: 'kota-bandung',
      termsAccepted: true,
    };
    const reg = await registerPost(
      jsonRequest('http://localhost:3000/api/auth/register', registerBody),
    );
    expect(reg.status).toBe(200);
    const regBody = (await reg.json()) as { devOtpCode: string; displayName: string };
    expect(regBody.displayName).toBe('Budi Santoso 🌸');
    expect(regBody.devOtpCode).toMatch(/^\d{6}$/);

    // Unverified account is invisible in public profile lookups.
    expect(await getWebsiteUserByUsername('budi.validasi')).toBeNull();

    // Wrong OTP and unknown-email OTP look identical.
    const wrong = await verifyOtpPost(
      jsonRequest('http://localhost:3000/api/auth/verify-otp', {
        email: registerBody.email,
        code: '000000',
      }),
    );
    const unknown = await verifyOtpPost(
      jsonRequest('http://localhost:3000/api/auth/verify-otp', {
        email: 'tidak-ada@example.com',
        code: '000000',
      }),
    );
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(((await wrong.json()) as { error: string }).error).toBe(
      ((await unknown.json()) as { error: string }).error,
    );

    const verified = await verifyOtpPost(
      jsonRequest('http://localhost:3000/api/auth/verify-otp', {
        email: registerBody.email,
        code: regBody.devOtpCode,
      }),
    );
    expect(verified.status).toBe(200);
    const verifiedBody = (await verified.json()) as { user: { id: string } };
    expect(verified.headers.get('set-cookie')).toContain('kfj-auth-session');

    // Public lookup by author id works once verified; username lookup too.
    expect((await getPublicWebsiteUserByAuthorId(verifiedBody.user.id))?.username).toBe(
      'budi.validasi',
    );
    expect((await getWebsiteUserByUsername('budi.validasi'))?.id).toBe(verifiedBody.user.id);

    // Re-registering the verified email returns the generic accepted shape.
    const again = await registerPost(
      jsonRequest('http://localhost:3000/api/auth/register', {
        ...registerBody,
        username: 'budi.lain',
      }),
    );
    expect(again.status).toBe(200);
    const againBody = (await again.json()) as Record<string, unknown>;
    expect(againBody.requiresOtp).toBe(true);
    expect(againBody.devOtpCode).toBeUndefined();

    // Resend for an unknown email is generic, not a 404 oracle.
    const resendUnknown = await resendOtpPost(
      jsonRequest('http://localhost:3000/api/auth/resend-otp', {
        email: 'hantu@example.com',
        purpose: 'register',
      }),
    );
    expect(resendUnknown.status).toBe(200);
    expect(((await resendUnknown.json()) as Record<string, unknown>).otpDelivery).toBe('generic');

    // Invalid purpose is a strict 400 now.
    const badPurpose = await resendOtpPost(
      jsonRequest('http://localhost:3000/api/auth/resend-otp', {
        email: registerBody.email,
        purpose: 'admin',
      }),
    );
    expect(badPurpose.status).toBe(400);

    // Login works; wrong password and unknown email are indistinguishable.
    const login = await loginPost(
      jsonRequest('http://localhost:3000/api/auth/login', {
        email: registerBody.email,
        password: STRONG_PASSWORD,
      }),
    );
    expect(login.status).toBe(200);
    const wrongPw = await loginPost(
      jsonRequest('http://localhost:3000/api/auth/login', {
        email: registerBody.email,
        password: 'Salah12345',
      }),
    );
    const unknownEmail = await loginPost(
      jsonRequest('http://localhost:3000/api/auth/login', {
        email: 'hantu2@example.com',
        password: 'Salah12345',
      }),
    );
    expect(wrongPw.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(((await wrongPw.json()) as { error: string }).error).toBe(
      ((await unknownEmail.json()) as { error: string }).error,
    );
  });

  it('OTP attempts burn the code and resend cooldown is enforced', async () => {
    const pending = await registerWebsiteUser({
      displayName: 'Citra Lestari',
      username: 'citra.validasi',
      email: 'citra.validasi@example.com',
      password: STRONG_PASSWORD,
      termsAccepted: true,
    });
    await expect(
      resendWebsiteOtp({ email: 'citra.validasi@example.com', purpose: 'register' }),
    ).rejects.toMatchObject({ statusCode: 429 });

    for (let i = 0; i < 4; i += 1) {
      await expect(
        verifyWebsiteOtp({ email: 'citra.validasi@example.com', code: '000000' }),
      ).rejects.toMatchObject({ statusCode: 401 });
    }
    await expect(
      verifyWebsiteOtp({ email: 'citra.validasi@example.com', code: '000000' }),
    ).rejects.toMatchObject({ statusCode: 429 });
    // Even the correct code is dead after the attempt budget is spent.
    await expect(
      verifyWebsiteOtp({ email: 'citra.validasi@example.com', code: pending.devOtpCode }),
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  it('reserved/bidi usernames and invalid regions are rejected at register', async () => {
    const reserved = await registerPost(
      jsonRequest('http://localhost:3000/api/auth/register', {
        displayName: 'Penyamar',
        username: 'ad\u200Bmin',
        email: 'penyamar2@example.com',
        password: STRONG_PASSWORD,
        termsAccepted: true,
      }),
    );
    expect(reserved.status).toBe(409);

    const badRegion = await registerPost(
      jsonRequest('http://localhost:3000/api/auth/register', {
        displayName: 'Warga Uji',
        username: 'warga.uji',
        email: 'warga.uji@example.com',
        password: STRONG_PASSWORD,
        regionSlug: 'kota-fiktif',
        termsAccepted: true,
      }),
    );
    expect(badRegion.status).toBe(400);
  });

  it('google sandbox still works outside production and sanitises the name', async () => {
    const res = await googlePost(
      jsonRequest('http://localhost:3000/api/auth/google', {
        email: 'sari.sandbox@example.com',
        displayName: 'Sari\u2066 Google\u2069',
        regionSlug: 'kota-bogor',
        termsAccepted: true,
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { displayName: string; provider: string } };
    expect(body.user.displayName).toBe('Sari Google');
    expect(body.user.provider).toBe('google');

    const direct = await loginWithGoogleSandbox({
      email: 'sari.sandbox@example.com',
      displayName: 'Sari Google',
      termsAccepted: true,
    });
    expect(direct.email).toBe('sari.sandbox@example.com');

    const badType = await googlePost(
      jsonRequest('http://localhost:3000/api/auth/google', { email: 123, termsAccepted: true }),
    );
    expect(badType.status).toBe(400);
  });

  it('/api/auth/me is no-store, 200 anonymous, 401 for expired cookie', async () => {
    const anon = await meGet();
    expect(anon.status).toBe(200);
    expect(anon.headers.get('cache-control')).toContain('no-store');
    expect(((await anon.json()) as { user: unknown }).user).toBeNull();

    cookieJar.set('kfj-auth-session', 'expired.or.tampered');
    const expired = await meGet();
    expect(expired.status).toBe(401);
    expect(expired.headers.get('cache-control')).toContain('no-store');
    expect(((await expired.json()) as { code: string }).code).toBe('session_expired');
  });

  it('logout is idempotent with or without a session/body', async () => {
    const first = await logoutPost(
      new Request('http://localhost:3000/api/auth/logout', {
        method: 'POST',
        headers: { host: 'localhost:3000', origin: 'http://localhost:3000' },
      }),
    );
    expect(first.status).toBe(200);
    const second = await logoutPost(jsonRequest('http://localhost:3000/api/auth/logout', {}));
    expect(second.status).toBe(200);
    const withFields = await logoutPost(
      jsonRequest('http://localhost:3000/api/auth/logout', { userId: 'x' }),
    );
    expect(withFields.status).toBe(400);
  });

  it('profile PATCH validates payload types before touching the store', async () => {
    cookieJar.set('kfj-dummy-user-id', 'dummy-warga-2');
    for (const body of [
      { displayName: 42 },
      { regionSlug: 'kota-fiktif' },
      { avatarUrl: 'javascript:alert(1)' },
      { clearAvatar: 'yes' },
      { role: 'admin' },
      {},
    ]) {
      const res = await profilePatch(
        jsonRequest('http://localhost:3000/api/profile', body, 'PATCH'),
      );
      expect(res.status).toBe(400);
    }
    // Valid payload reaches the store, which refuses demo-profile edits.
    const valid = await profilePatch(
      jsonRequest(
        'http://localhost:3000/api/profile',
        { displayName: 'Siti Baru', regionSlug: 'kota-bekasi' },
        'PATCH',
      ),
    );
    expect(valid.status).toBe(403);
  });

  it('followed-regions: expectedUserId mismatch 409, slug validation 400, happy path 200', async () => {
    cookieJar.set('kfj-dummy-user-id', 'dummy-warga-2');
    const url = 'http://localhost:3000/api/profile/followed-regions';

    const mismatch = await followedPut(
      jsonRequest(url, { regionSlugs: ['kota-bekasi'], expectedUserId: 'dummy-warga-1' }, 'PUT'),
    );
    expect(mismatch.status).toBe(409);

    const missing = await followedPut(jsonRequest(url, { regionSlugs: ['kota-bekasi'] }, 'PUT'));
    expect(missing.status).toBe(409);

    for (const regionSlugs of [
      'kota-bekasi',
      ['kota-bekasi', 'kota-bekasi'],
      ['kota-fiktif'],
      [42],
      Array.from({ length: 28 }, (_, i) => `slug-${i}`),
    ]) {
      const res = await followedPut(
        jsonRequest(url, { regionSlugs, expectedUserId: 'dummy-warga-2' }, 'PUT'),
      );
      expect(res.status).toBe(400);
    }

    const ok = await followedPut(
      jsonRequest(
        url,
        { regionSlugs: ['kota-bekasi', 'kab-bandung'], expectedUserId: 'dummy-warga-2' },
        'PUT',
      ),
    );
    expect(ok.status).toBe(200);
    expect(ok.headers.get('cache-control')).toContain('no-store');
    const okBody = (await ok.json()) as { regionSlugs: string[] };
    expect(okBody.regionSlugs).toEqual(['kota-bekasi', 'kab-bandung']);
  });

  it('notifications: invalid limit/id 400, mark-all only via explicit {}', async () => {
    cookieJar.set('kfj-dummy-user-id', 'dummy-warga-2');

    const badLimit = await notificationsGet(
      new Request('http://localhost:3000/api/notifications?limit=abc'),
    );
    expect(badLimit.status).toBe(400);
    const bigLimit = await notificationsGet(
      new Request('http://localhost:3000/api/notifications?limit=500'),
    );
    expect(bigLimit.status).toBe(400);

    for (const body of [{ id: 42 }, { id: '' }, { id: null }, { all: true }, 'null', '[]']) {
      const res = await notificationsPatch(
        jsonRequest('http://localhost:3000/api/notifications', body, 'PATCH'),
      );
      expect(res.status).toBe(400);
    }

    const emptyBody = await notificationsPatch(
      new Request('http://localhost:3000/api/notifications', {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
        },
      }),
    );
    expect(emptyBody.status).toBe(400);

    const markAll = await notificationsPatch(
      jsonRequest('http://localhost:3000/api/notifications', {}, 'PATCH'),
    );
    expect(markAll.status).toBe(200);
    expect(markAll.headers.get('cache-control')).toContain('no-store');
  });

  it('rate limit caps credential attempts per subject across rotating IPs', async () => {
    let lastStatus = 0;
    for (let i = 0; i < 17; i += 1) {
      const res = await loginPost(
        jsonRequest('http://localhost:3000/api/auth/login', {
          email: 'target.ratelimit@example.com',
          password: 'Salah12345',
        }),
      );
      lastStatus = res.status;
      if (res.status === 429) break;
    }
    expect(lastStatus).toBe(429);
  });
});
