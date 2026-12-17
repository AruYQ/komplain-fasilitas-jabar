import { createHash } from 'node:crypto';
import type { NextResponse } from 'next/server';
import { checkDistributedRateLimit, checkIpRateLimit } from '@/lib/security/request-guard';
import { getSupabaseWriteContext } from '@/lib/supabase/bridge';
import { isSupabaseConfigured } from '@/lib/supabase/config';

/**
 * Shared request-payload validation for API routes.
 *
 * Every failure is a PayloadValidationError with status 400 and a safe
 * Indonesian message that names the field but never echoes the value, so
 * routes can hand it straight to safeErrorResponse().
 */
export class PayloadValidationError extends Error {
  readonly statusCode = 400;
  readonly code = 'invalid_payload';

  constructor(
    message: string,
    public readonly field?: string,
  ) {
    super(message);
    this.name = 'PayloadValidationError';
  }
}

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function assertNoDangerousKeys(value: unknown, depth: number): void {
  if (depth > 6 || value === null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const item of value) assertNoDangerousKeys(item, depth + 1);
    return;
  }
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (DANGEROUS_KEYS.has(key)) {
      throw new PayloadValidationError('Payload mengandung field yang tidak diizinkan.', key);
    }
    assertNoDangerousKeys((value as Record<string, unknown>)[key], depth + 1);
  }
}

/** Asserts a parsed JSON value is a plain object (not null/array/scalar). */
export function assertPlainObject(
  value: unknown,
  message = 'Payload harus berupa objek JSON.',
): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new PayloadValidationError(message);
  }
  const proto = Object.getPrototypeOf(value) as unknown;
  if (proto !== Object.prototype && proto !== null) {
    throw new PayloadValidationError(message);
  }
  assertNoDangerousKeys(value, 0);
  return value as Record<string, unknown>;
}

export interface ReadJsonBodyOptions {
  /** Hard cap on actual streamed bytes (not the Content-Length header). */
  maxBytes?: number;
  /** Treat a completely empty body as {} instead of a 400. */
  allowEmpty?: boolean;
}

/**
 * Reads a JSON request body with an actual streamed byte cap.
 *
 * Content-Length is never trusted: bytes are counted as they arrive and the
 * stream is cancelled as soon as the cap is exceeded, so chunked or lying
 * headers cannot smuggle an oversized payload. Non-JSON content types,
 * invalid UTF-8, malformed JSON, and non-object roots all fail with 400.
 */
export async function readJsonBodyLimited(
  request: Request,
  options: ReadJsonBodyOptions = {},
): Promise<Record<string, unknown>> {
  const maxBytes = options.maxBytes ?? 16 * 1024;

  const contentType = request.headers.get('content-type');
  if (contentType) {
    const mediaType = contentType.split(';')[0]?.trim().toLowerCase();
    if (mediaType !== 'application/json') {
      throw new PayloadValidationError('Content-Type harus application/json.');
    }
  }

  if (!request.body) {
    if (options.allowEmpty) return {};
    throw new PayloadValidationError('Payload JSON wajib diisi.');
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new PayloadValidationError('Ukuran payload melebihi batas yang diizinkan.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  if (total === 0) {
    if (options.allowEmpty) return {};
    throw new PayloadValidationError('Payload JSON wajib diisi.');
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new PayloadValidationError('Payload bukan teks UTF-8 yang valid.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    throw new PayloadValidationError('Payload bukan JSON yang valid.');
  }
  return assertPlainObject(parsed);
}

/** Rejects any field outside the route's allowlist (mass-assignment guard). */
export function rejectUnknownFields(
  body: Record<string, unknown>,
  allowed: readonly string[],
): void {
  const allowedSet = new Set(allowed);
  for (const key of Object.keys(body)) {
    if (!allowedSet.has(key)) {
      throw new PayloadValidationError('Payload mengandung field yang tidak dikenal.', key);
    }
  }
}

export interface StringFieldOptions {
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  /** Trim before length checks and return the trimmed value. Default true. */
  trim?: boolean;
  label?: string;
}

/**
 * Reads a string field strictly: wrong JSON types (number/object/array/
 * boolean/null) are a 400 instead of being coerced with String(...).
 */
export function stringField(
  body: Record<string, unknown>,
  field: string,
  options: StringFieldOptions = {},
): string | undefined {
  const label = options.label ?? field;
  const raw = body[field];
  if (raw === undefined) {
    if (options.required) {
      throw new PayloadValidationError(`Field ${label} wajib diisi.`, field);
    }
    return undefined;
  }
  if (typeof raw !== 'string') {
    throw new PayloadValidationError(`Field ${label} harus berupa teks.`, field);
  }
  const value = options.trim === false ? raw : raw.trim();
  const minLength = options.minLength ?? (options.required ? 1 : 0);
  if (value.length < minLength) {
    throw new PayloadValidationError(`Field ${label} terlalu pendek.`, field);
  }
  if (options.maxLength !== undefined && value.length > options.maxLength) {
    throw new PayloadValidationError(`Field ${label} terlalu panjang.`, field);
  }
  return value;
}

export function booleanField(
  body: Record<string, unknown>,
  field: string,
  options: { required?: boolean; label?: string } = {},
): boolean | undefined {
  const raw = body[field];
  if (raw === undefined) {
    if (options.required) {
      throw new PayloadValidationError(`Field ${options.label ?? field} wajib diisi.`, field);
    }
    return undefined;
  }
  if (typeof raw !== 'boolean') {
    throw new PayloadValidationError(
      `Field ${options.label ?? field} harus berupa boolean.`,
      field,
    );
  }
  return raw;
}

export function enumField<T extends string>(
  body: Record<string, unknown>,
  field: string,
  values: readonly T[],
  options: { required?: boolean; defaultValue?: T; label?: string } = {},
): T | undefined {
  const raw = body[field];
  if (raw === undefined) {
    if (options.required) {
      throw new PayloadValidationError(`Field ${options.label ?? field} wajib diisi.`, field);
    }
    return options.defaultValue;
  }
  if (typeof raw !== 'string' || !(values as readonly string[]).includes(raw)) {
    throw new PayloadValidationError(`Field ${options.label ?? field} tidak valid.`, field);
  }
  return raw as T;
}

export interface StringArrayFieldOptions {
  required?: boolean;
  maxItems?: number;
  maxItemLength?: number;
  rejectDuplicates?: boolean;
  label?: string;
}

export function stringArrayField(
  body: Record<string, unknown>,
  field: string,
  options: StringArrayFieldOptions = {},
): string[] | undefined {
  const label = options.label ?? field;
  const raw = body[field];
  if (raw === undefined) {
    if (options.required) {
      throw new PayloadValidationError(`Field ${label} wajib diisi.`, field);
    }
    return undefined;
  }
  if (!Array.isArray(raw)) {
    throw new PayloadValidationError(`Field ${label} harus berupa daftar.`, field);
  }
  if (options.maxItems !== undefined && raw.length > options.maxItems) {
    throw new PayloadValidationError(`Field ${label} melebihi jumlah maksimum.`, field);
  }
  const maxItemLength = options.maxItemLength ?? 128;
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || item.length === 0 || item.length > maxItemLength) {
      throw new PayloadValidationError(`Field ${label} mengandung item tidak valid.`, field);
    }
    if (options.rejectDuplicates && seen.has(item)) {
      throw new PayloadValidationError(`Field ${label} mengandung item duplikat.`, field);
    }
    seen.add(item);
    result.push(item);
  }
  return result;
}

// --- Invisible / bidi character sanitisation for identity fields ---------

// Bidi overrides/isolates, directional marks, zero-width and other default
// ignorables that let a name visually impersonate someone else. ZWJ/ZWNJ are
// handled separately below because emoji sequences and some scripts need them.
const INVISIBLE_RE =
  /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF\uFFF0-\uFFF8]/g;

const PICTOGRAPHIC_RE = /\p{Extended_Pictographic}/u;
const JOINER_SCRIPT_LETTER_RE = /[\u0600-\u06FF\u0750-\u077F\u0900-\u097F\u200C]/u;

function stripRiskyJoiners(value: string): string {
  const chars = [...value];
  return chars
    .filter((char, index) => {
      if (char !== '\u200C' && char !== '\u200D') return true;
      const prev = chars[index - 1] ?? '';
      const next = chars[index + 1] ?? '';
      if (!prev || !next || /\s/.test(prev) || /\s/.test(next)) return false;
      if (char === '\u200D') {
        // Keep ZWJ only inside emoji sequences (e.g. family/profession emoji).
        return PICTOGRAPHIC_RE.test(prev) || PICTOGRAPHIC_RE.test(next);
      }
      // Keep ZWNJ only between letters of scripts that use it orthographically.
      return JOINER_SCRIPT_LETTER_RE.test(prev) && JOINER_SCRIPT_LETTER_RE.test(next);
    })
    .join('');
}

/**
 * Sanitises a display name: NFC-normalises, strips bidi/zero-width/control
 * characters, collapses whitespace, and caps length by code point so emoji
 * are never split. Legitimate Indonesian names and emoji survive untouched.
 */
export function sanitizeDisplayName(value: string, maxLength = 60): string {
  const cleaned = stripRiskyJoiners(value.normalize('NFC').replace(INVISIBLE_RE, ''))
    .replace(/\s+/g, ' ')
    .trim();
  const chars = [...cleaned];
  return chars.length > maxLength ? chars.slice(0, maxLength).join('').trim() : cleaned;
}

/** Strips invisible/bidi characters from a username before validation. */
export function sanitizeUsernameInput(value: string): string {
  return stripRiskyJoiners(value.normalize('NFC').replace(INVISIBLE_RE, ''))
    .replace(/\s+/g, '')
    .trim()
    .toLowerCase();
}

export function hasInvisibleOrBidiChars(value: string): boolean {
  return sanitizeDisplayName(value, Number.MAX_SAFE_INTEGER) !== value.replace(/\s+/g, ' ').trim();
}

// --- Rate limiting by subject + IP ----------------------------------------

/** One-way subject key so emails never land in rate-limit buckets/logs. */
export function hashRateLimitSubject(subject: string): string {
  return createHash('sha256').update(subject.trim().toLowerCase()).digest('hex').slice(0, 32);
}

export interface SubjectIpRateLimitOptions {
  bucket: string;
  /** Per-IP limit for the window (L1 memory shield). */
  ipLimit: number;
  /** Per-subject limit; also the distributed IP+subject ceiling. */
  subjectLimit: number;
  windowMs: number;
  /** Raw subject (email/user id); hashed before use. Omit for IP-only. */
  subject?: string;
  /**
   * When Supabase is configured but the distributed limiter cannot run
   * (no write context), refuse instead of silently degrading to L1 only.
   * The existing request-guard helper cannot report RPC failures, so this
   * covers the detectable misconfiguration case.
   */
  failClosedWhenDistributedUnavailable?: boolean;
}

/**
 * Two-dimensional rate limit on top of the existing request-guard:
 * a pure per-IP L1 bucket plus the distributed limiter keyed by
 * IP and hashed subject, so credential stuffing is capped per account
 * even when it rotates IPs, and per IP even when it rotates accounts.
 */
export async function checkSubjectAndIpRateLimit(
  request: Request,
  options: SubjectIpRateLimitOptions,
): Promise<NextResponse | null> {
  const ipBlocked = checkIpRateLimit(request, options.bucket, options.ipLimit, options.windowMs);
  if (ipBlocked) return ipBlocked;

  if (
    options.failClosedWhenDistributedUnavailable &&
    isSupabaseConfigured() &&
    !process.env.KFJ_LOCAL_STORE_PATH?.trim() &&
    !getSupabaseWriteContext()
  ) {
    const { NextResponse: NR } = await import('next/server');
    return NR.json(
      { error: 'Layanan autentikasi sedang tidak tersedia. Coba lagi sebentar lagi.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  return checkDistributedRateLimit(
    request,
    options.bucket,
    options.subjectLimit,
    options.windowMs,
    options.subject ? hashRateLimitSubject(options.subject) : undefined,
  );
}
