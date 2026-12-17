import { afterEach, describe, expect, it, vi } from 'vitest';
import { composeEmail, parseEmailInput, validateEmailAddress } from '@/lib/email-address';
import { deliverOtpChallenge, OtpDeliveryError } from '@/lib/security/otp-mailer';

describe('email domain picker parsing', () => {
  it('keeps locked suffix when typing only the front part', () => {
    const parts = parseEmailInput('nama.anda', 'gmail.com');
    expect(composeEmail(parts)).toBe('nama.anda@gmail.com');
    expect(parts.presetId).toBe('gmail');
  });

  it('pasting a full email replaces the locked suffix with the typed domain', () => {
    const parts = parseEmailInput('nama@binus.ac.id', 'gmail.com');
    expect(composeEmail(parts)).toBe('nama@binus.ac.id');
    expect(parts.presetId).toBe('custom');
  });

  it('typing own domain switches to custom without doubling the suffix', () => {
    const parts = parseEmailInput('nama@outlook.com', 'gmail.com');
    expect(composeEmail(parts)).toBe('nama@outlook.com');
    expect(parts.presetId).toBe('outlook');
    const doubled = parseEmailInput('nama@gmail.com@gmail.com', 'gmail.com');
    expect(composeEmail(doubled)).toBe('nama@gmail.com');
  });
});

describe('email validation and typo domains', () => {
  it('rejects gmail.coo with a gmail.com suggestion', () => {
    const result = validateEmailAddress('nama@gmail.coo');
    expect(result.valid).toBe(false);
    expect(result.suggestion).toBe('nama@gmail.com');
    expect(result.error).toContain('nama@gmail.com');
  });

  it('rejects other provider typos', () => {
    for (const email of [
      'nama@gmial.com',
      'nama@yahoo.con',
      'nama@outlok.com',
      'nama@hotmail.cm',
      'nama@icloud.co',
    ]) {
      expect(validateEmailAddress(email).valid, email).toBe(false);
    }
  });

  it('accepts legitimate unknown and organization domains', () => {
    for (const email of ['nama@binus.ac.id', 'nama@contoh.id', 'nama@perusahaan.co.id']) {
      expect(validateEmailAddress(email).valid, email).toBe(true);
    }
  });
});

describe('OTP delivery fail-closed', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('never returns the OTP in production without a configured provider', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    delete process.env.RESEND_API_KEY;
    delete process.env.OTP_FROM_EMAIL;
    process.env.ENABLE_OTP_SANDBOX = 'true';
    await expect(
      deliverOtpChallenge({ email: 'nama@gmail.com', code: '123456', purpose: 'register' }),
    ).rejects.toBeInstanceOf(OtpDeliveryError);
  });

  it('fails closed in production when the provider rejects delivery', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    process.env.RESEND_API_KEY = 'test-key';
    process.env.OTP_FROM_EMAIL = 'Komplain Jabar <otp@contoh.id>';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('nope', { status: 403 }));
    await expect(
      deliverOtpChallenge({ email: 'nama@gmail.com', code: '123456', purpose: 'login' }),
    ).rejects.toBeInstanceOf(OtpDeliveryError);
  });

  it('sends via provider and returns no code on success', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    process.env.RESEND_API_KEY = 'test-key';
    process.env.OTP_FROM_EMAIL = 'Komplain Jabar <otp@contoh.id>';
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{"id":"1"}', { status: 200 }));
    const result = await deliverOtpChallenge({
      email: 'nama@gmail.com',
      code: '123456',
      purpose: 'register',
    });
    expect(result.delivery).toBe('email');
    expect(result.devOtpCode).toBeNull();
    expect(fetchSpy).toHaveBeenCalledOnce();
  });
});
