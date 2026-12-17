import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getRegionBySlug } from '@/lib/format';
import {
  generateNumericOtp,
  hashOtpCode,
  hashPassword,
  isValidEmail,
  isValidUsername,
  normalizeEmail,
  validatePasswordStrength,
  verifyOtpHash,
  verifyPassword,
} from '@/lib/security/auth-crypto';
import { sanitizePlainText } from '@/lib/security/input-sanitizer';
import { getLocalDataDir } from '@/lib/storage-dir';
import type { UserRole } from '@/lib/supabase/types';

export class AuthStoreError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = 'AuthStoreError';
  }
}

export interface StoredWebsiteUser {
  id: string;
  email: string;
  username: string;
  displayName: string;
  initials: string;
  role: UserRole;
  regionSlug: string;
  regionHint: string;
  provider: 'website' | 'google';
  passwordHash: string | null;
  emailVerified: boolean;
  termsAcceptedAt: string;
  failedLoginAttempts: number;
  lockedUntil: string | null;
  otpHash: string | null;
  otpSalt: string | null;
  otpExpiresAt: string | null;
  otpAttempts: number;
  otpLastSentAt: string | null;
  otpPurpose: 'register' | 'login' | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicAuthUser {
  id: string;
  email: string;
  username: string;
  displayName: string;
  initials: string;
  role: UserRole;
  regionHint: string;
  provider: 'website' | 'google' | 'dummy';
}

interface UsersDbSchema {
  version: number;
  users: StoredWebsiteUser[];
}

const USERS_STORE_VERSION = 1;
const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const OTP_RESEND_COOLDOWN_MS = 45 * 1000; // 45 seconds
const MAX_OTP_ATTEMPTS = 5;
const MAX_FAILED_LOGINS = 5;
const LOCKOUT_DURATION_MS = 10 * 60 * 1000; // 10 minutes

let usersWriteQueue: Promise<unknown> = Promise.resolve();

function getUsersStorePath(): string {
  if (process.env.KFJ_USERS_STORE_PATH) {
    return path.resolve(process.env.KFJ_USERS_STORE_PATH);
  }
  return path.join(getLocalDataDir(), 'users.json');
}

function buildInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]?.charAt(0) ?? ''}${parts[1]?.charAt(0) ?? ''}`.toUpperCase();
  }
  return (parts[0] ?? 'WJ').slice(0, 2).toUpperCase();
}

export function toPublicAuthUser(user: StoredWebsiteUser): PublicAuthUser {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    displayName: user.displayName,
    initials: user.initials,
    role: user.role,
    regionHint: user.regionHint,
    provider: user.provider,
  };
}

async function readUsersDb(): Promise<UsersDbSchema> {
  const filePath = getUsersStorePath();
  try {
    const raw = await fs.readFile(/*turbopackIgnore: true*/ filePath, 'utf8');
    const parsed = JSON.parse(raw) as UsersDbSchema;
    if (Array.isArray(parsed.users)) {
      return parsed;
    }
  } catch {
    // Initialize empty user store
  }
  const initial: UsersDbSchema = { version: USERS_STORE_VERSION, users: [] };
  await writeUsersAtomically(filePath, initial);
  return initial;
}

async function writeUsersAtomically(filePath: string, data: UsersDbSchema): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(/*turbopackIgnore: true*/ dir, { recursive: true });
  const tempPath = `${filePath}.${randomUUID()}.tmp`;
  await fs.writeFile(/*turbopackIgnore: true*/ tempPath, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(/*turbopackIgnore: true*/ tempPath, filePath);
}

async function mutateUsersDb<T>(mutator: (db: UsersDbSchema) => T | Promise<T>): Promise<T> {
  const run = usersWriteQueue.then(async () => {
    const db = await readUsersDb();
    try {
      const result = await mutator(db);
      await writeUsersAtomically(getUsersStorePath(), db);
      return result;
    } catch (error) {
      // Security counters (failedLoginAttempts, lockedUntil, otpAttempts) must persist even on rejected attempts
      if (error instanceof AuthStoreError) {
        await writeUsersAtomically(getUsersStorePath(), db);
      }
      throw error;
    }
  });
  usersWriteQueue = run.catch(() => {});
  return run;
}

function issueOtpFields(email: string, purpose: 'register' | 'login') {
  const code = generateNumericOtp();
  const salt = randomBytes(16).toString('hex');
  const hash = hashOtpCode(email, code, salt);
  const now = Date.now();
  return {
    code,
    fields: {
      otpHash: hash,
      otpSalt: salt,
      otpExpiresAt: new Date(now + OTP_TTL_MS).toISOString(),
      otpAttempts: 0,
      otpLastSentAt: new Date(now).toISOString(),
      otpPurpose: purpose,
    },
  };
}

export async function getWebsiteUserById(userId: string): Promise<PublicAuthUser | null> {
  const db = await readUsersDb();
  const found = db.users.find((u) => u.id === userId);
  return found ? toPublicAuthUser(found) : null;
}

export async function getWebsiteUserByUsername(username: string): Promise<PublicAuthUser | null> {
  const normalized = username.trim().toLowerCase();
  const db = await readUsersDb();
  const found = db.users.find((u) => u.username === normalized);
  return found ? toPublicAuthUser(found) : null;
}

export interface AdminUserSummary {
  id: string;
  username: string;
  displayName: string;
  initials: string;
  maskedEmail: string;
  role: UserRole;
  provider: 'website' | 'google';
  emailVerified: boolean;
  regionHint: string;
  createdAt: string;
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  return `${local.slice(0, 2)}${'*'.repeat(Math.max(2, local.length - 2))}@${domain}`;
}

export async function listWebsiteUsersForAdmin(): Promise<AdminUserSummary[]> {
  const db = await readUsersDb();
  return db.users
    .map((u) => ({
      id: u.id,
      username: u.username,
      displayName: u.displayName,
      initials: u.initials,
      maskedEmail: maskEmail(u.email),
      role: u.role,
      provider: u.provider,
      emailVerified: u.emailVerified,
      regionHint: u.regionHint,
      createdAt: u.createdAt,
    }))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export async function updateWebsiteUserRole(input: {
  actorId: string;
  actorRole: UserRole;
  targetUserId: string;
  nextRole: UserRole;
}): Promise<AdminUserSummary> {
  if (input.actorRole !== 'admin') {
    throw new AuthStoreError('Hanya Admin Provinsi yang berhak mengubah role pengguna.', 403);
  }
  if (input.targetUserId === input.actorId) {
    throw new AuthStoreError(
      'Admin tidak dapat mengubah role akun miliknya sendiri demi mencegah terkunci.',
      400,
    );
  }
  if (input.nextRole !== 'user' && input.nextRole !== 'moderator' && input.nextRole !== 'admin') {
    throw new AuthStoreError('Role tujuan tidak valid.', 400);
  }

  return mutateUsersDb((db) => {
    const target = db.users.find((u) => u.id === input.targetUserId);
    if (!target) {
      throw new AuthStoreError('Pengguna tidak ditemukan.', 404);
    }
    target.role = input.nextRole;
    target.updatedAt = new Date().toISOString();
    return {
      id: target.id,
      username: target.username,
      displayName: target.displayName,
      initials: target.initials,
      maskedEmail: maskEmail(target.email),
      role: target.role,
      provider: target.provider,
      emailVerified: target.emailVerified,
      regionHint: target.regionHint,
      createdAt: target.createdAt,
    };
  });
}

export async function registerWebsiteUser(input: {
  displayName: string;
  username: string;
  email: string;
  password: string;
  regionSlug?: string;
  termsAccepted: boolean;
}): Promise<{
  email: string;
  displayName: string;
  otpExpiresInSec: number;
  devOtpCode: string;
}> {
  if (!input.termsAccepted) {
    throw new AuthStoreError(
      'Anda wajib menyetujui Syarat & Ketentuan serta Kebijakan Privasi.',
      400,
    );
  }

  const displayName = sanitizePlainText(input.displayName, 60);
  if (displayName.length < 3) {
    throw new AuthStoreError('Nama tampilan minimal 3 karakter.', 400);
  }

  const username = sanitizePlainText(input.username, 24).toLowerCase();
  if (!isValidUsername(username)) {
    throw new AuthStoreError(
      'Username harus 3–24 karakter (huruf kecil, angka, titik, garis bawah, atau strip).',
      400,
    );
  }

  const email = normalizeEmail(input.email);
  if (!isValidEmail(email)) {
    throw new AuthStoreError('Format alamat email tidak valid.', 400);
  }

  const passwordErr = validatePasswordStrength(input.password);
  if (passwordErr) {
    throw new AuthStoreError(passwordErr, 400);
  }

  const region = input.regionSlug ? getRegionBySlug(input.regionSlug) : null;
  const regionSlug = region?.slug ?? 'kota-bandung';
  const regionHint = region?.displayName ?? 'Jawa Barat';

  const passwordHash = await hashPassword(input.password);

  return mutateUsersDb((db) => {
    const existingByEmail = db.users.find((u) => u.email === email);
    const existingByUsername = db.users.find((u) => u.username === username && u.email !== email);

    if (existingByUsername) {
      throw new AuthStoreError('Username sudah digunakan warga lain. Pilih username lain.', 409);
    }

    if (existingByEmail && existingByEmail.emailVerified) {
      throw new AuthStoreError(
        'Email sudah terdaftar dan terverifikasi. Silakan masuk di halaman Login.',
        409,
      );
    }

    const { code, fields } = issueOtpFields(email, 'register');
    const nowIso = new Date().toISOString();

    if (existingByEmail && !existingByEmail.emailVerified) {
      // Refresh unverified pending registration safely
      existingByEmail.displayName = displayName;
      existingByEmail.username = username;
      existingByEmail.initials = buildInitials(displayName);
      existingByEmail.regionSlug = regionSlug;
      existingByEmail.regionHint = regionHint;
      existingByEmail.passwordHash = passwordHash;
      existingByEmail.termsAcceptedAt = nowIso;
      existingByEmail.updatedAt = nowIso;
      Object.assign(existingByEmail, fields);
    } else {
      db.users.push({
        id: `web-${randomUUID()}`,
        email,
        username,
        displayName,
        initials: buildInitials(displayName),
        role: 'user',
        regionSlug,
        regionHint,
        provider: 'website',
        passwordHash,
        emailVerified: false,
        termsAcceptedAt: nowIso,
        failedLoginAttempts: 0,
        lockedUntil: null,
        ...fields,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }

    return {
      email,
      displayName,
      otpExpiresInSec: Math.floor(OTP_TTL_MS / 1000),
      devOtpCode: code,
    };
  });
}

export async function verifyWebsiteOtp(input: {
  email: string;
  code: string;
}): Promise<PublicAuthUser> {
  const email = normalizeEmail(input.email);
  const code = input.code.trim();

  if (!isValidEmail(email)) {
    throw new AuthStoreError('Alamat email tidak valid.', 400);
  }
  if (!/^\d{6}$/.test(code)) {
    throw new AuthStoreError('Kode OTP harus berupa 6 digit angka.', 400);
  }

  return mutateUsersDb((db) => {
    const user = db.users.find((u) => u.email === email);
    if (!user || !user.otpHash || !user.otpSalt || !user.otpExpiresAt) {
      throw new AuthStoreError('Permintaan OTP tidak ditemukan atau sudah kedaluwarsa.', 400);
    }

    if (Date.parse(user.otpExpiresAt) < Date.now()) {
      user.otpHash = null;
      user.otpSalt = null;
      user.otpExpiresAt = null;
      throw new AuthStoreError('Kode OTP sudah kedaluwarsa. Minta kode OTP baru.', 410);
    }

    if (user.otpAttempts >= MAX_OTP_ATTEMPTS) {
      user.otpHash = null;
      user.otpSalt = null;
      user.otpExpiresAt = null;
      throw new AuthStoreError(
        'Terlalu banyak percobaan OTP salah. Silakan kirim ulang kode OTP baru.',
        429,
      );
    }

    const ok = verifyOtpHash(email, code, user.otpSalt, user.otpHash);
    if (!ok) {
      user.otpAttempts += 1;
      const remaining = Math.max(0, MAX_OTP_ATTEMPTS - user.otpAttempts);
      throw new AuthStoreError(
        remaining > 0
          ? `Kode OTP salah. Sisa percobaan: ${remaining} kali.`
          : 'Kode OTP dibatalkan karena terlalu banyak percobaan salah.',
        401,
      );
    }

    user.emailVerified = true;
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    user.otpHash = null;
    user.otpSalt = null;
    user.otpExpiresAt = null;
    user.otpAttempts = 0;
    user.otpPurpose = null;
    user.updatedAt = new Date().toISOString();

    return toPublicAuthUser(user);
  });
}

export async function resendWebsiteOtp(input: {
  email: string;
  purpose?: 'register' | 'login';
}): Promise<{ email: string; otpExpiresInSec: number; devOtpCode: string }> {
  const email = normalizeEmail(input.email);
  if (!isValidEmail(email)) {
    throw new AuthStoreError('Format email tidak valid.', 400);
  }

  return mutateUsersDb((db) => {
    const user = db.users.find((u) => u.email === email);
    if (!user) {
      throw new AuthStoreError('Akun dengan email tersebut belum terdaftar.', 404);
    }

    if (user.otpLastSentAt) {
      const elapsed = Date.now() - Date.parse(user.otpLastSentAt);
      if (elapsed < OTP_RESEND_COOLDOWN_MS) {
        const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000);
        throw new AuthStoreError(`Tunggu ${waitSec} detik sebelum mengirim ulang OTP.`, 429);
      }
    }

    const purpose = input.purpose ?? (user.emailVerified ? 'login' : 'register');
    const { code, fields } = issueOtpFields(email, purpose);
    Object.assign(user, fields);
    user.updatedAt = new Date().toISOString();

    return {
      email,
      otpExpiresInSec: Math.floor(OTP_TTL_MS / 1000),
      devOtpCode: code,
    };
  });
}

export async function loginWithWebsiteCredentials(input: {
  email: string;
  password: string;
  requireOtp2fa?: boolean;
}): Promise<
  | { status: 'authenticated'; user: PublicAuthUser }
  | { status: 'otp_required'; email: string; otpExpiresInSec: number; devOtpCode: string }
> {
  const email = normalizeEmail(input.email);
  if (!isValidEmail(email) || !input.password) {
    throw new AuthStoreError('Email atau kata sandi wajib diisi dengan benar.', 400);
  }

  return mutateUsersDb(async (db) => {
    const user = db.users.find((u) => u.email === email);
    if (!user || !user.passwordHash) {
      throw new AuthStoreError('Email atau kata sandi salah.', 401);
    }

    if (user.lockedUntil && Date.parse(user.lockedUntil) > Date.now()) {
      const waitMin = Math.max(1, Math.ceil((Date.parse(user.lockedUntil) - Date.now()) / 60000));
      throw new AuthStoreError(
        `Akun dikunci sementara demi keamanan (${MAX_FAILED_LOGINS}x salah). Coba lagi dalam ${waitMin} menit.`,
        423,
      );
    }

    const validPassword = await verifyPassword(input.password, user.passwordHash);
    if (!validPassword) {
      user.failedLoginAttempts += 1;
      if (user.failedLoginAttempts >= MAX_FAILED_LOGINS) {
        user.lockedUntil = new Date(Date.now() + LOCKOUT_DURATION_MS).toISOString();
      }
      user.updatedAt = new Date().toISOString();
      throw new AuthStoreError('Email atau kata sandi salah.', 401);
    }

    // Reset brute-force counter on correct password
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;

    // Require OTP if email isn't verified yet OR if user chose 2FA OTP challenge
    if (!user.emailVerified || input.requireOtp2fa) {
      const { code, fields } = issueOtpFields(email, user.emailVerified ? 'login' : 'register');
      Object.assign(user, fields);
      user.updatedAt = new Date().toISOString();
      return {
        status: 'otp_required',
        email,
        otpExpiresInSec: Math.floor(OTP_TTL_MS / 1000),
        devOtpCode: code,
      };
    }

    user.updatedAt = new Date().toISOString();
    return {
      status: 'authenticated',
      user: toPublicAuthUser(user),
    };
  });
}

export async function loginWithGoogleSandbox(input: {
  email: string;
  displayName: string;
  regionSlug?: string;
  termsAccepted: boolean;
}): Promise<PublicAuthUser> {
  if (!input.termsAccepted) {
    throw new AuthStoreError(
      'Anda wajib menyetujui Syarat & Ketentuan serta Kebijakan Privasi.',
      400,
    );
  }
  const email = normalizeEmail(input.email);
  if (!isValidEmail(email)) {
    throw new AuthStoreError('Alamat email Google tidak valid.', 400);
  }
  const displayName = sanitizePlainText(input.displayName, 60) || 'Warga Google Jabar';
  const region = input.regionSlug ? getRegionBySlug(input.regionSlug) : null;
  const regionSlug = region?.slug ?? 'kota-bandung';
  const regionHint = region?.displayName ?? 'Kota Bandung';

  return mutateUsersDb((db) => {
    const existing = db.users.find((u) => u.email === email);
    const nowIso = new Date().toISOString();

    if (existing) {
      existing.displayName = displayName;
      existing.initials = buildInitials(displayName);
      existing.emailVerified = true;
      existing.updatedAt = nowIso;
      return toPublicAuthUser(existing);
    }

    const baseUsername =
      email
        .split('@')[0]
        ?.replace(/[^a-z0-9._-]/g, '')
        .slice(0, 18) || 'warga';
    const uniqueUsername = db.users.some((u) => u.username === baseUsername)
      ? `${baseUsername.slice(0, 14)}.${randomInt(100, 999)}`
      : baseUsername.length >= 3
        ? baseUsername
        : `warga.${randomInt(100, 999)}`;

    const created: StoredWebsiteUser = {
      id: `google-${randomUUID()}`,
      email,
      username: uniqueUsername,
      displayName,
      initials: buildInitials(displayName),
      role: 'user',
      regionSlug,
      regionHint,
      provider: 'google',
      passwordHash: null,
      emailVerified: true,
      termsAcceptedAt: nowIso,
      failedLoginAttempts: 0,
      lockedUntil: null,
      otpHash: null,
      otpSalt: null,
      otpExpiresAt: null,
      otpAttempts: 0,
      otpLastSentAt: null,
      otpPurpose: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.users.push(created);
    return toPublicAuthUser(created);
  });
}
