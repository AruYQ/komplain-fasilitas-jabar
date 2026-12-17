import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getRegionBySlug } from '@/lib/format';
import { isAdminBootstrapEmail } from '@/lib/security/admin-bootstrap';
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
import { getSupabaseWriteContext } from '@/lib/supabase/bridge';
import { hasSupabaseServerWriteAccess } from '@/lib/supabase/config';
import type { UserRole } from '@/lib/supabase/types';
import { toSupabaseUserUuid } from '@/lib/supabase/uuid';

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
  avatarUrl?: string | null;
  bannerUrl?: string | null;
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
  avatarUrl: string | null;
  bannerUrl: string | null;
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
    avatarUrl: user.avatarUrl ?? null,
    bannerUrl: user.bannerUrl ?? null,
    role: user.role,
    regionHint: user.regionHint,
    provider: user.provider,
  };
}

function shouldUseSupabaseUsersBackend(): boolean {
  if (process.env.KFJ_USERS_STORE_PATH?.trim()) {
    return false;
  }
  return hasSupabaseServerWriteAccess();
}

function mapRowToStoredUser(row: Record<string, unknown>): StoredWebsiteUser {
  return {
    id: String(row.id),
    email: String(row.email),
    username: String(row.username),
    displayName: String(row.display_name),
    initials: String(row.initials ?? 'WJ'),
    avatarUrl: (row.avatar_url as string | null | undefined) ?? null,
    bannerUrl: (row.banner_url as string | null | undefined) ?? null,
    role: (row.role as UserRole) ?? 'user',
    regionSlug: String(row.region_slug ?? 'kota-bandung'),
    regionHint: String(row.region_hint ?? 'Kota Bandung'),
    provider: row.provider === 'google' ? 'google' : 'website',
    passwordHash: (row.password_hash as string | null) ?? null,
    emailVerified: Boolean(row.email_verified),
    termsAcceptedAt: String(row.terms_accepted_at ?? new Date().toISOString()),
    failedLoginAttempts: Number(row.failed_login_attempts ?? 0),
    lockedUntil: (row.locked_until as string | null) ?? null,
    otpHash: (row.otp_hash as string | null) ?? null,
    otpSalt: (row.otp_salt as string | null) ?? null,
    otpExpiresAt: (row.otp_expires_at as string | null) ?? null,
    otpAttempts: Number(row.otp_attempts ?? 0),
    otpLastSentAt: (row.otp_last_sent_at as string | null) ?? null,
    otpPurpose:
      row.otp_purpose === 'login' ? 'login' : row.otp_purpose === 'register' ? 'register' : null,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function toDbAccountPayload(user: StoredWebsiteUser) {
  return {
    id: toSupabaseUserUuid(user.id),
    email: user.email,
    username: user.username,
    display_name: user.displayName,
    initials: user.initials,
    role: user.role,
    region_slug: user.regionSlug,
    region_hint: user.regionHint,
    provider: user.provider,
    password_hash: user.passwordHash,
    email_verified: user.emailVerified,
    terms_accepted_at: user.termsAcceptedAt,
    failed_login_attempts: user.failedLoginAttempts,
    locked_until: user.lockedUntil,
    otp_hash: user.otpHash,
    otp_salt: user.otpSalt,
    otp_expires_at: user.otpExpiresAt,
    otp_attempts: user.otpAttempts,
    otp_last_sent_at: user.otpLastSentAt,
    otp_purpose: user.otpPurpose,
    created_at: user.createdAt,
  };
}

async function readUsersDb(): Promise<UsersDbSchema> {
  if (shouldUseSupabaseUsersBackend()) {
    const ctx = getSupabaseWriteContext();
    if (ctx) {
      const { data, error } = await ctx.client.rpc('kfj_list_website_accounts', {
        p_secret: ctx.secret,
      });
      if (error) {
        throw new AuthStoreError(`Gagal membaca akun pengguna: ${error.message}`, 500);
      }
      const rows = Array.isArray(data) ? (data as Array<Record<string, unknown>>) : [];
      return {
        version: USERS_STORE_VERSION,
        users: rows.map(mapRowToStoredUser),
      };
    }
  }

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

async function syncSupabaseAccountDiff(
  beforeMap: Map<string, string>,
  usersAfter: StoredWebsiteUser[],
): Promise<void> {
  const ctx = getSupabaseWriteContext();
  if (!ctx) return;
  for (const user of usersAfter) {
    const normalizedId = toSupabaseUserUuid(user.id);
    if (user.id !== normalizedId) {
      user.id = normalizedId;
    }
    const serialized = JSON.stringify(user);
    if (beforeMap.get(user.id) !== serialized) {
      const { error } = await ctx.client.rpc('kfj_website_account_upsert', {
        p_secret: ctx.secret,
        p_payload: toDbAccountPayload(user),
      });
      if (error) {
        throw new AuthStoreError(`Gagal menyimpan akun ke database: ${error.message}`, 500);
      }
    }
  }
}

async function mutateUsersDb<T>(mutator: (db: UsersDbSchema) => T | Promise<T>): Promise<T> {
  const run = usersWriteQueue.then(async () => {
    const useSupabase = shouldUseSupabaseUsersBackend();
    const db = await readUsersDb();
    const beforeMap = new Map(db.users.map((u) => [u.id, JSON.stringify(u)]));
    try {
      const result = await mutator(db);
      if (useSupabase) {
        await syncSupabaseAccountDiff(beforeMap, db.users);
      } else {
        await writeUsersAtomically(getUsersStorePath(), db);
      }
      return result;
    } catch (error) {
      // Security counters (failedLoginAttempts, lockedUntil, otpAttempts) must persist even on rejected attempts
      if (error instanceof AuthStoreError) {
        if (useSupabase) {
          await syncSupabaseAccountDiff(beforeMap, db.users);
        } else {
          await writeUsersAtomically(getUsersStorePath(), db);
        }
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
  const mappedId = toSupabaseUserUuid(userId);
  const found = db.users.find((u) => u.id === userId || u.id === mappedId);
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
  const list: AdminUserSummary[] = db.users.map((u) => ({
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
  }));

  if (shouldUseSupabaseUsersBackend()) {
    const ctx = getSupabaseWriteContext();
    if (ctx) {
      const seenIds = new Set(list.map((u) => u.id));
      const { data } = await ctx.client.rpc('kfj_list_non_dummy_profiles', {
        p_secret: ctx.secret,
      });
      const profiles = Array.isArray(data) ? (data as Array<Record<string, unknown>>) : [];
      for (const p of profiles) {
        const pid = String(p.id);
        if (seenIds.has(pid)) continue;
        seenIds.add(pid);
        list.push({
          id: pid,
          username: String(p.username ?? 'warga'),
          displayName: String(p.display_name ?? 'Warga Jabar'),
          initials: String(p.initials ?? 'WJ'),
          maskedEmail: 'Google OAuth (Supabase)',
          role: (p.role as UserRole) ?? 'user',
          provider: p.provider === 'google' ? 'google' : 'website',
          emailVerified: true,
          regionHint: String(p.region_hint ?? 'Jawa Barat'),
          createdAt: String(p.created_at ?? new Date().toISOString()),
        });
      }
    }
  }

  return list.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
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

  const fromWebsite = await mutateUsersDb((db) => {
    const target = db.users.find((u) => u.id === input.targetUserId);
    if (!target) {
      return null;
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

  if (fromWebsite) {
    return fromWebsite;
  }

  if (shouldUseSupabaseUsersBackend()) {
    const ctx = getSupabaseWriteContext();
    if (ctx) {
      const { data, error } = await ctx.client.rpc('kfj_admin_set_profile_role', {
        p_secret: ctx.secret,
        p_user_id: toSupabaseUserUuid(input.targetUserId),
        p_role: input.nextRole,
      });
      if (!error && data) {
        const p = data as Record<string, unknown>;
        return {
          id: String(p.id),
          username: String(p.username ?? 'warga'),
          displayName: String(p.display_name ?? 'Warga Jabar'),
          initials: String(p.initials ?? 'WJ'),
          maskedEmail: 'Google OAuth (Supabase)',
          role: (p.role as UserRole) ?? input.nextRole,
          provider: p.provider === 'google' ? 'google' : 'website',
          emailVerified: true,
          regionHint: String(p.region_hint ?? 'Jawa Barat'),
          createdAt: String(p.created_at ?? new Date().toISOString()),
        };
      }
    }
  }

  throw new AuthStoreError('Pengguna tidak ditemukan.', 404);
}

export interface SearchableWebsiteUser {
  username: string;
  displayName: string;
  initials: string;
  avatarUrl: string | null;
  role: UserRole;
  regionHint: string;
}

/** Public profile fields for search only — never includes email or credentials. */
export async function listWebsiteUsersForSearch(): Promise<SearchableWebsiteUser[]> {
  const db = await readUsersDb();
  return db.users.map((user) => ({
    username: user.username,
    displayName: user.displayName,
    initials: user.initials,
    avatarUrl: user.avatarUrl ?? null,
    role: user.role,
    regionHint: user.regionHint,
  }));
}

export async function getWebsiteUsersAvatarMap(): Promise<Map<string, string | null>> {
  const db = await readUsersDb();
  const map = new Map<string, string | null>();
  for (const user of db.users) {
    map.set(user.id, user.avatarUrl ?? null);
    map.set(toSupabaseUserUuid(user.id), user.avatarUrl ?? null);
    map.set(user.username.toLowerCase(), user.avatarUrl ?? null);
  }
  return map;
}

export async function updateWebsiteUserProfile(input: {
  userId: string;
  username: string;
  role: UserRole;
  mode: 'supabase' | 'website' | 'google' | 'dummy';
  displayName: string;
  regionSlug?: string;
  avatarUrl?: string | null;
  clearAvatar?: boolean;
  bannerUrl?: string | null;
  clearBanner?: boolean;
}): Promise<PublicAuthUser> {
  if (input.mode === 'dummy') {
    throw new AuthStoreError(
      'Akun pratinjau demo tidak mendukung edit profil permanen. Masuk dengan akun warga atau Google terlebih dahulu.',
      403,
    );
  }

  const displayName = sanitizePlainText(input.displayName, 60);
  if (displayName.length < 3 || displayName.length > 60) {
    throw new AuthStoreError('Nama tampilan harus antara 3 hingga 60 karakter.', 400);
  }
  const initials = buildInitials(displayName);

  const region = input.regionSlug ? getRegionBySlug(input.regionSlug) : null;
  if (input.regionSlug && !region) {
    throw new AuthStoreError('Wilayah kabupaten/kota tidak valid.', 400);
  }

  const nextAvatar = input.clearAvatar ? null : input.avatarUrl?.trim() || undefined;
  const nextBanner = input.clearBanner ? null : input.bannerUrl?.trim() || undefined;

  const updatedLocal = await mutateUsersDb((db) => {
    const mappedId = toSupabaseUserUuid(input.userId);
    const target = db.users.find((u) => u.id === input.userId || u.id === mappedId);
    if (!target) return null;

    target.displayName = displayName;
    target.initials = initials;
    if (region) {
      target.regionSlug = region.slug;
      target.regionHint = region.displayName;
    }
    if (input.clearAvatar) {
      target.avatarUrl = null;
    } else if (nextAvatar !== undefined) {
      target.avatarUrl = nextAvatar;
    }
    if (input.clearBanner) {
      target.bannerUrl = null;
    } else if (nextBanner !== undefined) {
      target.bannerUrl = nextBanner;
    }
    target.updatedAt = new Date().toISOString();
    return toPublicAuthUser(target);
  });

  if (shouldUseSupabaseUsersBackend()) {
    const ctx = getSupabaseWriteContext();
    if (ctx) {
      const { data, error } = await ctx.client.rpc('kfj_update_profile', {
        p_secret: ctx.secret,
        p_user_id: toSupabaseUserUuid(input.userId),
        p_display_name: displayName,
        p_initials: initials,
        p_region_slug: region?.slug ?? null,
        p_region_hint: region?.displayName ?? null,
        p_avatar_url: nextAvatar ?? null,
        p_clear_avatar: Boolean(input.clearAvatar),
        p_banner_url: nextBanner ?? null,
        p_clear_banner: Boolean(input.clearBanner),
      });
      if (error) {
        throw new AuthStoreError(`Gagal memperbarui profil: ${error.message}`, 500);
      }
      if (updatedLocal) {
        return updatedLocal;
      }
      const row = (data ?? {}) as Record<string, unknown>;
      return {
        id: input.userId,
        email: '',
        username: input.username,
        displayName: String(row.displayName ?? displayName),
        initials: String(row.initials ?? initials),
        avatarUrl: (row.avatarUrl as string | null | undefined) ?? null,
        bannerUrl: (row.bannerUrl as string | null | undefined) ?? null,
        role: input.role,
        regionHint: String(row.regionHint ?? region?.displayName ?? 'Jawa Barat'),
        provider: 'google',
      };
    }
  }

  if (updatedLocal) {
    return updatedLocal;
  }

  throw new AuthStoreError('Profil akun tidak ditemukan.', 404);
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
        id: shouldUseSupabaseUsersBackend() ? randomUUID() : `web-${randomUUID()}`,
        email,
        username,
        displayName,
        initials: buildInitials(displayName),
        role: isAdminBootstrapEmail(email) ? 'admin' : 'user',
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
    if (isAdminBootstrapEmail(user.email)) {
      user.role = 'admin';
    }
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
    if (isAdminBootstrapEmail(user.email)) {
      user.role = 'admin';
    }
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
      if (isAdminBootstrapEmail(existing.email)) {
        existing.role = 'admin';
      }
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
      id: shouldUseSupabaseUsersBackend() ? randomUUID() : `google-${randomUUID()}`,
      email,
      username: uniqueUsername,
      displayName,
      initials: buildInitials(displayName),
      role: isAdminBootstrapEmail(email) ? 'admin' : 'user',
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
