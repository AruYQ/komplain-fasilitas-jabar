import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { getLocalDataDir } from '@/lib/storage-dir';
import { validateEmailAddress } from '@/lib/email-address';
import type { UserRole } from '@/lib/supabase/types';

const scryptAsync = promisify(scryptCallback);

export const AUTH_SESSION_COOKIE_NAME = 'kfj-auth-session';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days
const USERNAME_RE = /^[a-z0-9._-]{3,24}$/;

let cachedSecret: string | null = null;

async function getSessionSecret(): Promise<string> {
  const envSecret = process.env.AUTH_SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 32) {
    return envSecret;
  }
  if (cachedSecret) return cachedSecret;

  const secretPath = path.join(getLocalDataDir(), '.auth-secret');
  try {
    const existing = (await fs.readFile(/*turbopackIgnore: true*/ secretPath, 'utf8')).trim();
    if (existing.length >= 32) {
      cachedSecret = existing;
      return existing;
    }
  } catch {
    // Generate persistent local secret inside gitignored .local-dev/
  }

  const generated = randomBytes(48).toString('hex');
  try {
    await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(secretPath), { recursive: true });
    await fs.writeFile(/*turbopackIgnore: true*/ secretPath, generated, {
      encoding: 'utf8',
      mode: 0o600,
    });
  } catch {
    // Fallback to in-memory secret if filesystem is read-only
  }
  cachedSecret = generated;
  return generated;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return validateEmailAddress(email).valid;
}

export function emailValidationError(email: string): string | null {
  return validateEmailAddress(email).error;
}

export function isValidUsername(username: string): boolean {
  return USERNAME_RE.test(username.trim().toLowerCase());
}

export function validatePasswordStrength(password: string): string | null {
  if (password.length < 8) {
    return 'Kata sandi minimal 8 karakter.';
  }
  if (password.length > 128) {
    return 'Kata sandi terlalu panjang (maks. 128 karakter).';
  }
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Kata sandi wajib mengandung huruf besar, huruf kecil, dan angka.';
  }
  return null;
}

/**
 * Hashes a user password with a unique 16-byte cryptographic salt via Node `scrypt`.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return `scrypt:${salt}:${derived.toString('hex')}`;
}

/**
 * Timing-safe password verification against stored `scrypt:salt:hash`.
 */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) return false;

  try {
    const expected = Buffer.from(hexDigest, 'hex');
    const derived = (await scryptAsync(password, salt, expected.length)) as Buffer;
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function generateNumericOtp(): string {
  return String(randomInt(100000, 1000000));
}

export function hashOtpCode(email: string, code: string, salt: string): string {
  const normalized = `${normalizeEmail(email)}::${code.trim()}`;
  return createHmac('sha256', salt).update(normalized).digest('hex');
}

export function verifyOtpHash(
  email: string,
  code: string,
  salt: string,
  storedHash: string,
): boolean {
  if (!/^\d{6}$/.test(code.trim()) || !storedHash) return false;
  try {
    const candidate = Buffer.from(hashOtpCode(email, code, salt), 'hex');
    const expected = Buffer.from(storedHash, 'hex');
    if (candidate.length !== expected.length) return false;
    return timingSafeEqual(candidate, expected);
  } catch {
    return false;
  }
}

export interface SignedSessionPayload {
  userId: string;
  username: string;
  displayName: string;
  role: UserRole;
  provider: 'website' | 'google';
  /**
   * Fingerprint of the account's current password hash. A password reset
   * changes the hash, so every session token issued before the reset stops
   * matching the live account and is rejected (session invalidation without
   * a server-side session table).
   */
  pwv: string;
  exp: number;
}

/** Short non-reversible fingerprint of a password hash (null = Google-only). */
export function passwordFingerprint(passwordHash: string | null | undefined): string {
  return createHash('sha256')
    .update(passwordHash ?? 'google-only-account')
    .digest('hex')
    .slice(0, 24);
}

export async function signSessionToken(
  payload: Omit<SignedSessionPayload, 'exp'>,
): Promise<string> {
  const secret = await getSessionSecret();
  const fullPayload: SignedSessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const body = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export async function verifySessionToken(
  token: string | undefined | null,
): Promise<SignedSessionPayload | null> {
  if (!token) return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const body = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!body || !sig) return null;

  try {
    const secret = await getSessionSecret();
    const expectedSig = createHmac('sha256', secret).update(body).digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    const parsed = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8'),
    ) as Partial<SignedSessionPayload>;

    if (
      typeof parsed.userId !== 'string' ||
      typeof parsed.username !== 'string' ||
      typeof parsed.displayName !== 'string' ||
      typeof parsed.role !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }

    if (parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }

    return {
      userId: parsed.userId,
      username: parsed.username,
      displayName: parsed.displayName,
      role:
        parsed.role === 'admin' || parsed.role === 'moderator' || parsed.role === 'user'
          ? parsed.role
          : 'user',
      provider: parsed.provider === 'google' ? 'google' : 'website',
      // Tokens issued before password-reset session invalidation have no
      // fingerprint; they verify here but fail the live-account check.
      pwv: typeof parsed.pwv === 'string' ? parsed.pwv : '',
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function buildSessionCookieOptions(maxAgeSeconds = SESSION_TTL_SECONDS) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: maxAgeSeconds,
  };
}
