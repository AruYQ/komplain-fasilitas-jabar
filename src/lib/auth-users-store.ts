import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getRegionBySlug, resolveRegionDisplayName } from '@/lib/format';
import { isAdminBootstrapEmail } from '@/lib/security/admin-bootstrap';
import {
  generateNumericOtp,
  hashOtpCode,
  hashPassword,
  emailValidationError,
  isValidEmail,
  isValidUsername,
  normalizeEmail,
  passwordFingerprint,
  validatePasswordStrength,
  verifyOtpHash,
  verifyPassword,
} from '@/lib/security/auth-crypto';
import { DUMMY_PERSONAS } from '@/lib/dummy-personas';
import { sanitizeDisplayName, sanitizeUsernameInput } from '@/lib/security/payload-validation';
import { logSafeError } from '@/lib/security/safe-errors';
import { getLocalDataDir } from '@/lib/storage-dir';
import { getSupabaseWriteContext } from '@/lib/supabase/bridge';
import { hasSupabaseServerWriteAccess } from '@/lib/supabase/config';
import type { UserRole } from '@/lib/supabase/types';
import { toSupabaseUserUuid } from '@/lib/supabase/uuid';

const RESERVED_USERNAMES = new Set<string>([
  ...DUMMY_PERSONAS.map((persona) => persona.username),
  // Seed/community authors whose reports already exist under these names.
  'asep.sukabumi',
  'dewi.karawang',
  'fajar.cirebon',
  'galih.cimahi',
  'hendra.tasik',
  'intan.bogor',
  'nisa.cianjur',
  'yusuf.pangandaran',
  'admin',
  'administrator',
  'moderator',
  'mod',
  'official',
  'komplain.jabar',
  'komplainjabar',
  'system',
  'support',
]);

export function isReservedUsername(username: string): boolean {
  return RESERVED_USERNAMES.has(username.trim().toLowerCase());
}

export class AuthStoreError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
    public readonly code?: string,
    public readonly details?: Record<string, number>,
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
  otpPurpose: 'register' | 'login' | 'reset' | null;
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
  roleAudit?: Array<{
    actorId: string;
    targetUserId: string;
    fromRole: UserRole;
    toRole: UserRole;
    createdAt: string;
  }>;
}

const USERS_STORE_VERSION = 1;
const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const RESET_OTP_TTL_MS = 15 * 60 * 1000; // password-reset codes live 15 minutes
const RESET_RESEND_COOLDOWN_MS = 60 * 1000; // one reset email per minute per account
const OTP_RESEND_COOLDOWN_MS = 45 * 1000; // 45 seconds
const MAX_OTP_ATTEMPTS = 5;
const MAX_FAILED_LOGINS = 5;
const LOCKOUT_DURATION_MS = 10 * 60 * 1000; // 10 minutes
// Well-formed scrypt hash of a throwaway value, only for timing equalisation.
const DUMMY_PASSWORD_HASH = `scrypt:${'0'.repeat(32)}:${'0'.repeat(128)}`;

let usersWriteQueue: Promise<unknown> = Promise.resolve();

function getUsersStorePath(): string {
  if (process.env.KFJ_USERS_STORE_PATH) {
    return path.resolve(process.env.KFJ_USERS_STORE_PATH);
  }
  return path.join(getLocalDataDir(), 'users.json');
}

function buildInitials(name: string): string {
  const parts = sanitizeDisplayName(name).split(/\s+/).filter(Boolean);
  const first = [...(parts[0] ?? 'W')][0] ?? 'W';
  const second =
    parts.length >= 2 ? ([...(parts[1] ?? '')][0] ?? '') : ([...(parts[0] ?? '')][1] ?? 'J');
  return `${first}${second}`.toUpperCase();
}

export function toPublicAuthUser(user: StoredWebsiteUser): PublicAuthUser {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    displayName: sanitizeDisplayName(user.displayName) || 'Warga Jabar',
    initials: sanitizeDisplayName(user.initials, 4) || 'WJ',
    avatarUrl: user.avatarUrl ?? null,
    bannerUrl: user.bannerUrl ?? null,
    role: user.role,
    regionHint: resolveRegionDisplayName(user.regionHint, user.regionSlug),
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
  const regionSlug = String(row.region_slug ?? 'kota-bandung');
  return {
    id: String(row.id),
    email: String(row.email),
    username: String(row.username),
    displayName: sanitizeDisplayName(String(row.display_name)) || 'Warga Jabar',
    initials: String(row.initials ?? 'WJ'),
    avatarUrl: (row.avatar_url as string | null | undefined) ?? null,
    bannerUrl: (row.banner_url as string | null | undefined) ?? null,
    role: (row.role as UserRole) ?? 'user',
    regionSlug,
    // Generic/null hint + real slug (legacy ensure-profile reset) shows the
    // kab/kota; missing slug keeps the historical Kota Bandung default via
    // the effective slug above.
    regionHint: resolveRegionDisplayName(row.region_hint as string | null | undefined, regionSlug),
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
      row.otp_purpose === 'login'
        ? 'login'
        : row.otp_purpose === 'register'
          ? 'register'
          : row.otp_purpose === 'reset'
            ? 'reset'
            : null,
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

export function extractWebsiteAccountRows(data: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(data)) return data as Array<Record<string, unknown>>;
  if (data && typeof data === 'object') {
    const items = (data as { items?: unknown }).items;
    if (Array.isArray(items)) return items as Array<Record<string, unknown>>;
  }
  return [];
}

async function readUsersDb(): Promise<UsersDbSchema> {
  if (shouldUseSupabaseUsersBackend()) {
    const ctx = getSupabaseWriteContext();
    if (ctx) {
      const { data, error } = await ctx.client.rpc('kfj_list_website_accounts', {
        p_secret: ctx.secret,
      });
      if (error) {
        logSafeError('auth-users-store:list', error, 500);
        throw new AuthStoreError('Gagal membaca akun pengguna.', 500);
      }
      const rows = extractWebsiteAccountRows(data);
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
        logSafeError('auth-users-store:upsert', error, 500);
        throw new AuthStoreError('Gagal menyimpan akun ke database.', 500);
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

function issueOtpFields(
  email: string,
  purpose: 'register' | 'login' | 'reset',
  ttlMs: number = OTP_TTL_MS,
) {
  const code = generateNumericOtp();
  const salt = randomBytes(16).toString('hex');
  const hash = hashOtpCode(email, code, salt);
  const now = Date.now();
  return {
    code,
    fields: {
      otpHash: hash,
      otpSalt: salt,
      otpExpiresAt: new Date(now + ttlMs).toISOString(),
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
  // Only used for public profiles: unverified accounts stay invisible.
  return found && found.emailVerified ? toPublicAuthUser(found) : null;
}

export type AdminAccountProvider = 'website' | 'google' | 'supabase';

export interface AdminUserSummary {
  id: string;
  username: string;
  displayName: string;
  initials: string;
  maskedEmail: string;
  role: UserRole;
  provider: AdminAccountProvider;
  emailVerified: boolean;
  regionHint: string;
  createdAt: string;
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  return `${local.slice(0, 2)}${'*'.repeat(Math.max(2, local.length - 2))}@${domain}`;
}

function normalizeAdminProvider(raw: unknown): AdminAccountProvider | null {
  const provider = String(raw ?? 'website')
    .trim()
    .toLowerCase();
  if (provider === 'google' || provider === 'supabase' || provider === 'website') {
    return provider;
  }
  // Legacy/unknown labels on a real profile still belong in Roles; only
  // demo/dummy profiles are excluded. Treat anything else as website.
  if (provider === 'dummy' || provider === 'demo') return null;
  return 'website';
}

function profileEmailVerified(p: Record<string, unknown>): boolean {
  if (typeof p.email_verified === 'boolean') return p.email_verified;
  if (typeof p.emailVerified === 'boolean') return p.emailVerified;
  // Pre-0016 RPC only returned Google + verified website rows, and
  // Google/Supabase Auth accounts are verified by their provider.
  return true;
}

/**
 * Merge website-account rows with Supabase profiles for Admin -> Roles.
 * Every real non-dummy/non-seed account is listed, including provider
 * 'supabase' and website accounts whose email is not verified yet
 * (labelled via emailVerified=false in the UI, never silently hidden).
 */
export function mergeAdminUserSummaries(
  local: AdminUserSummary[],
  profiles: Array<Record<string, unknown>>,
): AdminUserSummary[] {
  const list = [...local];
  const byKey = new Map<string, AdminUserSummary>();
  const index = (u: AdminUserSummary) => {
    byKey.set(u.id, u);
    byKey.set(toSupabaseUserUuid(u.id), u);
    byKey.set(`u:${u.username.toLowerCase()}`, u);
  };
  list.forEach(index);

  for (const p of profiles) {
    const username = String(p.username ?? 'warga');
    if (p.is_dummy === true || isReservedUsername(username)) continue;
    const provider = normalizeAdminProvider(p.provider);
    if (!provider) continue;
    const pid = String(p.id);
    const existing = byKey.get(pid) ?? byKey.get(`u:${username.toLowerCase()}`);
    const emailVerified = profileEmailVerified(p);
    if (existing) {
      // Profile row is authoritative for role/provider (e.g. an admin
      // promoted in the database, provider 'supabase'); keep the masked
      // email from the website account when we have one.
      existing.role = (p.role as UserRole) ?? existing.role;
      existing.provider = provider;
      existing.emailVerified = existing.emailVerified || emailVerified;
      if (p.display_name) {
        existing.displayName = sanitizeDisplayName(String(p.display_name)) || existing.displayName;
      }
      existing.regionHint = resolveRegionDisplayName(
        (p.region_hint as string | null | undefined) ?? existing.regionHint,
        p.region_slug as string | null | undefined,
      );
      index(existing);
      continue;
    }
    const summary: AdminUserSummary = {
      id: pid,
      username,
      displayName: sanitizeDisplayName(String(p.display_name ?? 'Warga Jabar')) || 'Warga Jabar',
      initials: String(p.initials ?? 'WJ'),
      maskedEmail:
        provider === 'google'
          ? 'Google OAuth'
          : provider === 'supabase'
            ? 'Akun Supabase'
            : 'Akun website',
      role: (p.role as UserRole) ?? 'user',
      provider,
      emailVerified,
      regionHint: resolveRegionDisplayName(
        p.region_hint as string | null | undefined,
        p.region_slug as string | null | undefined,
      ),
      createdAt: String(p.created_at ?? new Date().toISOString()),
    };
    list.push(summary);
    index(summary);
  }

  const rank = (role: UserRole) => (role === 'admin' ? 0 : role === 'moderator' ? 1 : 2);
  return list.sort(
    (a, b) => rank(a.role) - rank(b.role) || Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
}

export async function listWebsiteUsersForAdmin(): Promise<AdminUserSummary[]> {
  const db = await readUsersDb();
  // Unverified/pending website accounts are included and labelled in the
  // UI; hiding them made real friends impossible to promote.
  const local: AdminUserSummary[] = db.users
    .filter((u) => !isReservedUsername(u.username))
    .map((u) => ({
      id: u.id,
      username: u.username,
      displayName: sanitizeDisplayName(u.displayName) || 'Warga Jabar',
      initials: u.initials,
      maskedEmail: maskEmail(u.email),
      role: u.role,
      provider: u.provider,
      emailVerified: u.emailVerified,
      regionHint: resolveRegionDisplayName(u.regionHint, u.regionSlug),
      createdAt: u.createdAt,
    }));

  if (shouldUseSupabaseUsersBackend()) {
    const ctx = getSupabaseWriteContext();
    if (ctx) {
      const { data } = await ctx.client.rpc('kfj_list_non_dummy_profiles', {
        p_secret: ctx.secret,
      });
      const profiles = Array.isArray(data) ? (data as Array<Record<string, unknown>>) : [];
      return mergeAdminUserSummaries(local, profiles);
    }
  }

  return mergeAdminUserSummaries(local, []);
}

export async function updateWebsiteUserRole(input: {
  actorId: string;
  actorRole: UserRole;
  targetUserId: string;
  nextRole: UserRole;
}): Promise<AdminUserSummary> {
  if (input.actorRole !== 'admin') {
    throw new AuthStoreError(
      'Hanya Admin Provinsi yang berhak mengubah role pengguna.',
      403,
      'forbidden',
    );
  }
  if (
    input.targetUserId === input.actorId ||
    toSupabaseUserUuid(input.targetUserId) === toSupabaseUserUuid(input.actorId)
  ) {
    throw new AuthStoreError(
      'Admin tidak dapat mengubah role akun miliknya sendiri demi mencegah terkunci.',
      400,
      'forbidden',
    );
  }
  if (input.nextRole !== 'user' && input.nextRole !== 'moderator' && input.nextRole !== 'admin') {
    throw new AuthStoreError('Role tujuan tidak valid.', 400, 'invalid_payload');
  }

  // Supabase first through the dedicated role RPC: it updates profiles +
  // website_accounts together and writes the audit row atomically. The
  // generic account upsert intentionally refuses stale downgrades, so a
  // demotion done only through mutateUsersDb would silently not stick.
  if (shouldUseSupabaseUsersBackend()) {
    const ctx = getSupabaseWriteContext();
    if (ctx) {
      const { data, error } = await ctx.client.rpc('kfj_admin_set_profile_role', {
        p_secret: ctx.secret,
        p_actor_id: toSupabaseUserUuid(input.actorId),
        p_user_id: toSupabaseUserUuid(input.targetUserId),
        p_role: input.nextRole,
      });
      if (!error && data) {
        const p = data as Record<string, unknown>;
        // Keep any website-account row in step for session lookups; the
        // fresh read already carries the new role, so this cannot revert it.
        await mutateUsersDb((db) => {
          const target = db.users.find(
            (u) => u.id === input.targetUserId || u.id === toSupabaseUserUuid(input.targetUserId),
          );
          if (target) {
            target.role = input.nextRole;
            target.updatedAt = new Date().toISOString();
          }
          return null;
        }).catch(() => null);
        const account = (await readUsersDb()).users.find(
          (u) => u.id === String(p.id) || u.id === input.targetUserId,
        );
        return {
          id: String(p.id),
          username: String(p.username ?? account?.username ?? 'warga'),
          displayName:
            sanitizeDisplayName(String(p.display_name ?? account?.displayName ?? 'Warga Jabar')) ||
            'Warga Jabar',
          initials: String(p.initials ?? account?.initials ?? 'WJ'),
          maskedEmail: account
            ? maskEmail(account.email)
            : p.provider === 'google'
              ? 'Google OAuth'
              : p.provider === 'supabase'
                ? 'Akun Supabase'
                : 'Akun website',
          role: (p.role as UserRole) ?? input.nextRole,
          provider: normalizeAdminProvider(p.provider) ?? account?.provider ?? 'website',
          emailVerified: account?.emailVerified ?? profileEmailVerified(p),
          regionHint: resolveRegionDisplayName(
            p.region_hint as string | null | undefined,
            p.region_slug as string | null | undefined,
          ),
          createdAt: String(p.created_at ?? account?.createdAt ?? new Date().toISOString()),
        };
      }
      const message = error?.message ?? '';
      if (!/tidak ditemukan|not found/i.test(message)) {
        logSafeError('auth-users-store:set-role', error, 500);
        throw new AuthStoreError('Gagal memperbarui role pengguna.', 500);
      }
      // No profile row yet: fall through to the website-account path,
      // whose upsert creates the profile with the new role.
    }
  }

  const fromWebsite = await mutateUsersDb((db) => {
    const target = db.users.find(
      (u) => u.id === input.targetUserId || u.id === toSupabaseUserUuid(input.targetUserId),
    );
    if (!target) {
      return null;
    }
    const fromRole = target.role;
    target.role = input.nextRole;
    target.updatedAt = new Date().toISOString();
    if (fromRole !== input.nextRole) {
      db.roleAudit = [
        ...(db.roleAudit ?? []),
        {
          actorId: input.actorId,
          targetUserId: target.id,
          fromRole,
          toRole: input.nextRole,
          createdAt: new Date().toISOString(),
        },
      ];
    }
    return {
      id: target.id,
      username: target.username,
      displayName: sanitizeDisplayName(target.displayName) || 'Warga Jabar',
      initials: target.initials,
      maskedEmail: maskEmail(target.email),
      role: target.role,
      provider: target.provider,
      emailVerified: target.emailVerified,
      regionHint: resolveRegionDisplayName(target.regionHint, target.regionSlug),
      createdAt: target.createdAt,
    };
  });

  if (fromWebsite) {
    return fromWebsite;
  }

  throw new AuthStoreError('Pengguna tidak ditemukan.', 404, 'account_not_found');
}

/** Public profile lookup by stable author id; unverified accounts stay hidden. */
export async function getPublicWebsiteUserByAuthorId(
  authorId: string,
): Promise<PublicAuthUser | null> {
  const db = await readUsersDb();
  const mappedId = toSupabaseUserUuid(authorId);
  const found = db.users.find((u) => u.id === authorId || u.id === mappedId);
  return found && found.emailVerified ? toPublicAuthUser(found) : null;
}

export interface SearchableWebsiteUser {
  id: string;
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
  // Accounts that never verified their email are not public profiles yet.
  return db.users
    .filter((user) => user.emailVerified)
    .map((user) => ({
      id: user.id,
      username: user.username,
      displayName: sanitizeDisplayName(user.displayName) || 'Warga Jabar',
      initials: sanitizeDisplayName(user.initials, 4) || 'WJ',
      avatarUrl: user.avatarUrl ?? null,
      role: user.role,
      regionHint: resolveRegionDisplayName(user.regionHint, user.regionSlug),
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

export interface WebsiteUserProfileMedia {
  userId: string;
  avatarUrl: string | null;
  bannerUrl: string | null;
}

/**
 * Avatar/banner URLs currently referenced by verified website accounts.
 * Upload GC uses this to claim legacy profile media (saved before the
 * registry claim existed) instead of deleting a live avatar/banner.
 */
export async function listWebsiteUserProfileMedia(): Promise<WebsiteUserProfileMedia[]> {
  const db = await readUsersDb();
  return db.users
    .filter((user) => user.emailVerified)
    .map((user) => ({
      userId: user.id,
      avatarUrl: user.avatarUrl ?? null,
      bannerUrl: user.bannerUrl ?? null,
    }));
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
      'forbidden',
    );
  }

  const displayName = sanitizeDisplayName(input.displayName, 60);
  if ([...displayName].length < 3) {
    throw new AuthStoreError(
      'Nama tampilan harus antara 3 hingga 60 karakter.',
      400,
      'display_name_invalid',
    );
  }
  const initials = buildInitials(displayName);

  const region = input.regionSlug ? getRegionBySlug(input.regionSlug) : null;
  if (input.regionSlug && !region) {
    throw new AuthStoreError('Wilayah kabupaten/kota tidak valid.', 400, 'region_invalid');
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
        logSafeError('auth-users-store:update-profile', error, 500);
        throw new AuthStoreError('Gagal memperbarui profil.', 500);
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
        regionHint: resolveRegionDisplayName(
          (row.regionHint as string | null | undefined) ?? region?.displayName,
          (row.regionSlug as string | null | undefined) ?? region?.slug,
        ),
        provider: 'google',
      };
    }
  }

  if (updatedLocal) {
    return updatedLocal;
  }

  throw new AuthStoreError('Profil akun tidak ditemukan.', 404, 'account_not_found');
}

/**
 * A username is only reserved once its owner verifies their email. Pending
 * (unverified) registrations must not squat a username: someone who typed a
 * wrong/nonexistent email would otherwise block the real owner forever.
 * When a new registration claims a username held by pending accounts of
 * other emails, rename those pendings to a unique placeholder and burn
 * their OTPs. Renaming (instead of deleting) matters because the Supabase
 * sync only upserts — a local deletion would never reach the database,
 * while the rename syncs through mutateUsersDb like any other change.
 */
function releasePendingUsernameHolders(
  db: UsersDbSchema,
  username: string,
  exceptEmail: string,
): void {
  const nowIso = new Date().toISOString();
  for (const holder of db.users) {
    if (holder.username !== username || holder.email === exceptEmail || holder.emailVerified) {
      continue;
    }
    const idPart =
      holder.id
        .replace(/[^a-z0-9]/gi, '')
        .toLowerCase()
        .slice(0, 12) || 'warga';
    let candidate = `pending-${idPart}`;
    let suffix = 2;
    while (
      db.users.some((u) => u !== holder && u.username === candidate) ||
      isReservedUsername(candidate)
    ) {
      candidate = `pending-${idPart.slice(0, 9)}-${suffix}`;
      suffix += 1;
    }
    holder.username = candidate;
    holder.otpHash = null;
    holder.otpSalt = null;
    holder.otpExpiresAt = null;
    holder.otpAttempts = 0;
    holder.otpLastSentAt = null;
    holder.otpPurpose = null;
    holder.updatedAt = nowIso;
  }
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
      'terms_required',
    );
  }

  const displayName = sanitizeDisplayName(input.displayName, 60);
  if ([...displayName].length < 3) {
    throw new AuthStoreError('Nama tampilan minimal 3 karakter.', 400, 'display_name_invalid');
  }

  const username = sanitizeUsernameInput(input.username).slice(0, 24);
  if (!isValidUsername(username)) {
    throw new AuthStoreError(
      'Username harus 3–24 karakter (huruf kecil, angka, titik, garis bawah, atau strip).',
      400,
      'username_invalid',
    );
  }

  if (isReservedUsername(username)) {
    throw new AuthStoreError(
      'Username tersebut tidak dapat digunakan. Pilih username lain.',
      409,
      'username_reserved',
    );
  }

  const email = normalizeEmail(input.email);
  if (!isValidEmail(email)) {
    throw new AuthStoreError(
      emailValidationError(email) ?? 'Format alamat email tidak valid.',
      400,
      'email_invalid',
    );
  }

  const passwordErr = validatePasswordStrength(input.password);
  if (passwordErr) {
    throw new AuthStoreError(passwordErr, 400, 'weak_password');
  }

  const region = input.regionSlug ? getRegionBySlug(input.regionSlug) : null;
  if (input.regionSlug && !region) {
    throw new AuthStoreError('Wilayah kabupaten/kota tidak valid.', 400, 'region_invalid');
  }
  const regionSlug = region?.slug ?? 'kota-bandung';
  // Hint must match the slug actually stored; the generic placeholder next
  // to a real slug is what made profiles display 'Jawa Barat'.
  const regionHint = resolveRegionDisplayName(region?.displayName, regionSlug);

  const passwordHash = await hashPassword(input.password);

  return mutateUsersDb((db) => {
    const existingByEmail = db.users.find((u) => u.email === email);
    // Only a verified account reserves its username; pending registrations
    // of other emails are released below instead of blocking this signup.
    const verifiedUsernameHolder = db.users.find(
      (u) => u.username === username && u.email !== email && u.emailVerified,
    );

    if (verifiedUsernameHolder) {
      throw new AuthStoreError(
        'Username sudah digunakan warga lain. Pilih username lain.',
        409,
        'username_taken',
      );
    }

    if (existingByEmail && existingByEmail.emailVerified) {
      // Route layer maps this code to a generic response (anti-enumeration).
      throw new AuthStoreError(
        'Pendaftaran belum dapat diproses.',
        409,
        'email_already_registered',
      );
    }

    releasePendingUsernameHolders(db, username, email);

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
    throw new AuthStoreError('Alamat email tidak valid.', 400, 'email_invalid');
  }
  if (!/^\d{6}$/.test(code)) {
    throw new AuthStoreError('Kode OTP harus berupa 6 digit angka.', 400, 'otp_invalid');
  }

  return mutateUsersDb((db) => {
    const user = db.users.find((u) => u.email === email);
    if (
      !user ||
      !user.otpHash ||
      !user.otpSalt ||
      !user.otpExpiresAt ||
      // A password-reset code proves mailbox ownership for resetting only;
      // it must never double as a login/registration code.
      user.otpPurpose === 'reset'
    ) {
      // Same response as a wrong code: no oracle for registered emails.
      throw new AuthStoreError('Kode OTP salah atau sudah kedaluwarsa.', 401, 'otp_invalid');
    }

    if (Date.parse(user.otpExpiresAt) < Date.now()) {
      user.otpHash = null;
      user.otpSalt = null;
      user.otpExpiresAt = null;
      throw new AuthStoreError('Kode OTP salah atau sudah kedaluwarsa.', 401, 'otp_invalid');
    }

    if (user.otpAttempts >= MAX_OTP_ATTEMPTS) {
      user.otpHash = null;
      user.otpSalt = null;
      user.otpExpiresAt = null;
      throw new AuthStoreError(
        'Terlalu banyak percobaan OTP salah. Silakan kirim ulang kode OTP baru.',
        429,
        'otp_attempts_exceeded',
      );
    }

    const ok = verifyOtpHash(email, code, user.otpSalt, user.otpHash);
    if (!ok) {
      user.otpAttempts += 1;
      if (user.otpAttempts >= MAX_OTP_ATTEMPTS) {
        // Burn the code immediately; a fresh one must be requested.
        user.otpHash = null;
        user.otpSalt = null;
        user.otpExpiresAt = null;
        throw new AuthStoreError(
          'Terlalu banyak percobaan OTP salah. Silakan kirim ulang kode OTP baru.',
          429,
        );
      }
      throw new AuthStoreError('Kode OTP salah atau sudah kedaluwarsa.', 401, 'otp_invalid');
    }

    if (!user.emailVerified) {
      // Anti-race: another account may have verified this username while
      // this registration was pending. Never create a second verified
      // owner of the same username.
      const verifiedHolder = db.users.find(
        (u) => u.id !== user.id && u.username === user.username && u.emailVerified,
      );
      if (verifiedHolder) {
        throw new AuthStoreError(
          'Username sudah digunakan warga lain yang terverifikasi. Daftar ulang dengan username lain.',
          409,
          'username_taken',
        );
      }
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
    throw new AuthStoreError(
      emailValidationError(email) ?? 'Format email tidak valid.',
      400,
      'email_invalid',
    );
  }

  return mutateUsersDb((db) => {
    const user = db.users.find((u) => u.email === email);
    if (!user) {
      // Route layer maps this code to a generic response (anti-enumeration).
      throw new AuthStoreError('Permintaan belum dapat diproses.', 404, 'account_not_found');
    }

    if (user.otpLastSentAt) {
      const elapsed = Date.now() - Date.parse(user.otpLastSentAt);
      if (elapsed < OTP_RESEND_COOLDOWN_MS) {
        const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000);
        throw new AuthStoreError(
          `Tunggu ${waitSec} detik sebelum mengirim ulang OTP.`,
          429,
          'otp_resend_cooldown',
          { seconds: waitSec },
        );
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
  | {
      status: 'otp_required';
      email: string;
      otpExpiresInSec: number;
      devOtpCode: string;
      emailVerified: boolean;
    }
> {
  const email = normalizeEmail(input.email);
  if (!isValidEmail(email) || !input.password) {
    throw new AuthStoreError(
      'Email dan kata sandi wajib diisi dengan benar.',
      400,
      'credentials_required',
    );
  }

  return mutateUsersDb(async (db) => {
    const user = db.users.find((u) => u.email === email);
    if (!user || !user.passwordHash) {
      // Spend comparable scrypt time so response timing does not reveal
      // whether the email is registered.
      await verifyPassword(input.password, DUMMY_PASSWORD_HASH);
      throw new AuthStoreError('Email atau kata sandi salah.', 401, 'invalid_credentials');
    }

    if (user.lockedUntil && Date.parse(user.lockedUntil) > Date.now()) {
      const waitMin = Math.max(1, Math.ceil((Date.parse(user.lockedUntil) - Date.now()) / 60000));
      throw new AuthStoreError(
        `Akun dikunci sementara demi keamanan karena terlalu banyak percobaan masuk yang gagal. Coba lagi dalam ${waitMin} menit, atau gunakan Lupa kata sandi.`,
        423,
        'account_locked',
        { minutes: waitMin },
      );
    }

    const validPassword = await verifyPassword(input.password, user.passwordHash);
    if (!validPassword) {
      user.failedLoginAttempts += 1;
      if (user.failedLoginAttempts >= MAX_FAILED_LOGINS) {
        user.lockedUntil = new Date(Date.now() + LOCKOUT_DURATION_MS).toISOString();
      }
      user.updatedAt = new Date().toISOString();
      throw new AuthStoreError('Email atau kata sandi salah.', 401, 'invalid_credentials');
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
        emailVerified: user.emailVerified,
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
      'terms_required',
    );
  }
  const email = normalizeEmail(input.email);
  if (!isValidEmail(email)) {
    throw new AuthStoreError(
      emailValidationError(email) ?? 'Alamat email Google tidak valid.',
      400,
      'email_invalid',
    );
  }
  const displayName = sanitizeDisplayName(input.displayName, 60) || 'Warga Google Jabar';
  const region = input.regionSlug ? getRegionBySlug(input.regionSlug) : null;
  if (input.regionSlug && !region) {
    throw new AuthStoreError('Wilayah kabupaten/kota tidak valid.', 400, 'region_invalid');
  }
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
      sanitizeUsernameInput(email.split('@')[0] ?? '')
        .replace(/[^a-z0-9._-]/g, '')
        .slice(0, 18) || 'warga';
    const uniqueUsername =
      db.users.some((u) => u.username === baseUsername) || isReservedUsername(baseUsername)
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

/**
 * Live password fingerprint for session-token validation. Returns null when
 * the account no longer exists. Comparing it with the token's `pwv` claim is
 * what invalidates every pre-reset session.
 */
export async function getWebsiteUserPasswordFingerprint(userId: string): Promise<string | null> {
  const db = await readUsersDb();
  const mappedId = toSupabaseUserUuid(userId);
  const found = db.users.find((u) => u.id === userId || u.id === mappedId);
  return found ? passwordFingerprint(found.passwordHash) : null;
}

export type PasswordResetRequestResult =
  | { sent: true; email: string; displayName: string; code: string; expiresInSec: number }
  | { sent: false; reason: 'not_eligible' | 'cooldown' };

/**
 * Issues a password-reset OTP for an eligible account. Eligibility is
 * deliberately narrow: a verified website account that actually has a
 * password. Unknown emails, unverified registrations, and Google-only
 * accounts all return `not_eligible` and the route layer answers with the
 * exact same generic response either way (anti-enumeration). A fresh code
 * replaces (invalidates) any previous OTP for the account, and requests
 * inside the resend cooldown send nothing.
 */
export async function requestPasswordReset(input: {
  email: string;
}): Promise<PasswordResetRequestResult> {
  const email = normalizeEmail(input.email);
  if (!isValidEmail(email)) {
    throw new AuthStoreError(
      emailValidationError(email) ?? 'Format alamat email tidak valid.',
      400,
      'email_invalid',
    );
  }

  return mutateUsersDb((db) => {
    const user = db.users.find((u) => u.email === email);
    if (!user || !user.emailVerified || !user.passwordHash || user.provider !== 'website') {
      return { sent: false, reason: 'not_eligible' } as const;
    }

    // Cooldown only counts a previous reset code; a just-finished
    // registration/login OTP must not block a first reset request.
    if (user.otpPurpose === 'reset' && user.otpLastSentAt) {
      const elapsed = Date.now() - Date.parse(user.otpLastSentAt);
      if (elapsed < RESET_RESEND_COOLDOWN_MS) {
        return { sent: false, reason: 'cooldown' } as const;
      }
    }

    const { code, fields } = issueOtpFields(email, 'reset', RESET_OTP_TTL_MS);
    Object.assign(user, fields);
    user.updatedAt = new Date().toISOString();

    return {
      sent: true,
      email,
      displayName: user.displayName,
      code,
      expiresInSec: Math.floor(RESET_OTP_TTL_MS / 1000),
    } as const;
  });
}

/**
 * Resets the password after proving mailbox ownership with the reset OTP.
 * Rules: the new password must pass the same strength policy as
 * registration (checked before the code is touched, so a weak password
 * never burns attempts); the code is single-use, expires in 15 minutes,
 * and burns after 5 wrong attempts; a successful reset clears the login
 * lockout and changes the password hash, which invalidates every session
 * token issued before the reset via the `pwv` fingerprint check.
 */
export async function resetPasswordWithOtp(input: {
  email: string;
  code: string;
  newPassword: string;
}): Promise<PublicAuthUser> {
  const email = normalizeEmail(input.email);
  const code = input.code.trim();

  if (!isValidEmail(email)) {
    throw new AuthStoreError('Alamat email tidak valid.', 400, 'email_invalid');
  }
  const passwordErr = validatePasswordStrength(input.newPassword);
  if (passwordErr) {
    throw new AuthStoreError(passwordErr, 400, 'weak_password');
  }
  if (!/^\d{6}$/.test(code)) {
    throw new AuthStoreError(
      'Kode reset salah atau sudah kedaluwarsa. Minta kode baru.',
      401,
      'reset_code_invalid',
    );
  }

  const newPasswordHash = await hashPassword(input.newPassword);

  return mutateUsersDb((db) => {
    const user = db.users.find((u) => u.email === email);
    const invalid = () =>
      new AuthStoreError(
        'Kode reset salah atau sudah kedaluwarsa. Minta kode baru.',
        401,
        'reset_code_invalid',
      );

    if (
      !user ||
      !user.emailVerified ||
      !user.passwordHash ||
      user.provider !== 'website' ||
      user.otpPurpose !== 'reset' ||
      !user.otpHash ||
      !user.otpSalt ||
      !user.otpExpiresAt
    ) {
      throw invalid();
    }

    if (Date.parse(user.otpExpiresAt) < Date.now() || user.otpAttempts >= MAX_OTP_ATTEMPTS) {
      user.otpHash = null;
      user.otpSalt = null;
      user.otpExpiresAt = null;
      user.otpPurpose = null;
      throw invalid();
    }

    if (!verifyOtpHash(email, code, user.otpSalt, user.otpHash)) {
      user.otpAttempts += 1;
      if (user.otpAttempts >= MAX_OTP_ATTEMPTS) {
        user.otpHash = null;
        user.otpSalt = null;
        user.otpExpiresAt = null;
        user.otpPurpose = null;
      }
      throw invalid();
    }

    user.passwordHash = newPasswordHash;
    user.otpHash = null;
    user.otpSalt = null;
    user.otpExpiresAt = null;
    user.otpAttempts = 0;
    user.otpPurpose = null;
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    user.updatedAt = new Date().toISOString();

    return toPublicAuthUser(user);
  });
}
