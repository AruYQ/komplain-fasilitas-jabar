import { NextResponse } from 'next/server';
import { getSupabaseWriteContext } from '@/lib/supabase/bridge';

interface RateBucket {
  timestamps: number[];
}

const rateBuckets = new Map<string, RateBucket>();
const MAX_TRACKED_KEYS = 8000;

function cleanupBucketsIfNeeded(now: number, maxWindowMs: number) {
  if (rateBuckets.size <= MAX_TRACKED_KEYS) return;
  for (const [key, bucket] of rateBuckets.entries()) {
    bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < maxWindowMs);
    if (bucket.timestamps.length === 0) {
      rateBuckets.delete(key);
    }
  }
}

function sanitizeClientToken(raw: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .split(',')[0]
    ?.trim()
    .replace(/[^a-zA-Z0-9.:_-]/g, '')
    .slice(0, 64);
  return cleaned && cleaned.length > 0 ? cleaned : null;
}

/**
 * Extracts caller IP. Raw forwarding headers are attacker-controlled, so
 * they are only trusted when the platform edge is provably in front of us
 * (Vercel sets VERCEL=1 and stamps x-vercel-id; Cloudflare stamps cf-ray
 * and we opt in via KFJ_TRUST_CLOUDFLARE=1). Everywhere else all callers
 * share the safe 'local-client' bucket instead of a spoofable identity:
 * rotating X-Forwarded-For can never mint a fresh rate-limit bucket.
 */
export function getClientIp(request: Request): string {
  const onVercel = process.env.VERCEL === '1' || Boolean(request.headers.get('x-vercel-id'));
  if (onVercel) {
    const vercelIp = sanitizeClientToken(request.headers.get('x-vercel-forwarded-for'));
    if (vercelIp) return vercelIp;
    // Vercel also rewrites x-forwarded-for/x-real-ip at its edge.
    const realIp = sanitizeClientToken(request.headers.get('x-real-ip'));
    if (realIp) return realIp;
    const xff = sanitizeClientToken(request.headers.get('x-forwarded-for'));
    if (xff) return xff;
    return 'vercel-unknown-client';
  }
  if (process.env.KFJ_TRUST_CLOUDFLARE === '1' && request.headers.get('cf-ray')) {
    const cfIp = sanitizeClientToken(request.headers.get('cf-connecting-ip'));
    if (cfIp) return cfIp;
  }
  return 'local-client';
}

function buildRateLimitedResponse(
  limit: number,
  retryAfterSec: number,
  policy: 'memory' | 'distributed',
): NextResponse {
  return NextResponse.json(
    {
      error: 'Terlalu banyak permintaan dalam waktu singkat. Coba lagi sebentar lagi.',
      code: 'rate_limited',
    },
    {
      status: 429,
      headers: {
        'Retry-After': String(Math.max(1, retryAfterSec)),
        'X-RateLimit-Limit': String(limit),
        'X-RateLimit-Remaining': '0',
        'X-RateLimit-Policy': policy,
        'Cache-Control': 'no-store',
      },
    },
  );
}

function consumeMemoryBucket(
  key: string,
  limit: number,
  windowMs: number,
  now: number,
): number | null {
  const bucket = rateBuckets.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < windowMs);
  if (bucket.timestamps.length >= limit) {
    rateBuckets.set(key, bucket);
    const oldest = bucket.timestamps[0] ?? now;
    return Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
  }
  bucket.timestamps.push(now);
  rateBuckets.set(key, bucket);
  return null;
}

/**
 * Fast L1 sliding-window in-memory rate limit. When a subject (account) is
 * known it gets its own bucket keyed ONLY by subject, so rotating IPs does
 * not reset an account's budget; the IP bucket still applies separately.
 */
export function checkIpRateLimit(
  request: Request,
  bucketName: string,
  limit: number,
  windowMs: number,
  subjectKey?: string,
): NextResponse | null {
  const now = Date.now();
  cleanupBucketsIfNeeded(now, windowMs);
  const ip = getClientIp(request);
  const ipRetry = consumeMemoryBucket(`${bucketName}::ip:${ip}`, limit, windowMs, now);
  if (ipRetry !== null) return buildRateLimitedResponse(limit, ipRetry, 'memory');
  if (subjectKey) {
    const subjectRetry = consumeMemoryBucket(
      `${bucketName}::uid:${subjectKey}`,
      limit,
      windowMs,
      now,
    );
    if (subjectRetry !== null) return buildRateLimitedResponse(limit, subjectRetry, 'memory');
  }
  return null;
}

export interface DistributedRateLimitOptions {
  /**
   * Sensitive buckets (admin/moderation, auth-adjacent writes) fail closed
   * with 503 when the distributed store is unreachable instead of silently
   * degrading to per-instance memory limits.
   */
  sensitive?: boolean;
}

function rateLimitUnavailableResponse(): NextResponse {
  return NextResponse.json(
    {
      error: 'Layanan pembatas permintaan sedang tidak tersedia. Coba lagi sebentar lagi.',
      code: 'rate_limit_unavailable',
    },
    { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '30' } },
  );
}

/**
 * Two-layer shield: L1 in-memory + distributed atomic Postgres counter
 * (`kfj_consume_rate_limit`) shared across lambdas, for both the IP bucket
 * and the subject bucket. Non-sensitive buckets degrade to L1 on store
 * errors (logged, structured, no secrets); sensitive buckets fail closed.
 */
export async function checkDistributedRateLimit(
  request: Request,
  bucketName: string,
  limit: number,
  windowMs: number,
  subjectKey?: string,
  options: DistributedRateLimitOptions = {},
): Promise<NextResponse | null> {
  const l1Blocked = checkIpRateLimit(request, bucketName, limit, windowMs, subjectKey);
  if (l1Blocked) return l1Blocked;

  // Isolated file-backed unit tests stay offline and deterministic; the L1
  // subject+IP buckets above still enforce the limit there.
  if (process.env.KFJ_LOCAL_STORE_PATH?.trim()) {
    return null;
  }

  const writeCtx = getSupabaseWriteContext();
  if (!writeCtx) {
    if (options.sensitive) {
      console.error(JSON.stringify({ event: 'rate_limit_store_unavailable', bucket: bucketName }));
      return rateLimitUnavailableResponse();
    }
    return null;
  }

  const ip = getClientIp(request);
  const windowSeconds = Math.max(1, Math.ceil(windowMs / 1000));
  const keys = [`${bucketName}::ip:${ip}`];
  if (subjectKey) keys.push(`${bucketName}::uid:${subjectKey}`);

  for (const key of keys) {
    try {
      const { data, error } = await writeCtx.client.rpc('kfj_consume_rate_limit', {
        p_secret: writeCtx.secret,
        p_key: key,
        p_limit: limit,
        p_window_seconds: windowSeconds,
      });
      if (error || !data || typeof data.allowed !== 'boolean') {
        console.error(
          JSON.stringify({
            event: 'rate_limit_rpc_failed',
            bucket: bucketName,
            code: error?.code ?? 'empty_response',
          }),
        );
        if (options.sensitive) return rateLimitUnavailableResponse();
        continue;
      }
      if (data.allowed === false) {
        return buildRateLimitedResponse(
          limit,
          Number(data.retryAfterSeconds ?? windowSeconds),
          'distributed',
        );
      }
    } catch {
      console.error(JSON.stringify({ event: 'rate_limit_rpc_threw', bucket: bucketName }));
      if (options.sensitive) return rateLimitUnavailableResponse();
    }
  }
  return null;
}

/**
 * Guards state-changing routes against Cross-Site Request Forgery (CSRF) by verifying browser Origin/Sec-Fetch-Site.
 */
export function assertSameOriginRequest(request: Request): NextResponse | null {
  const secFetchSite = request.headers.get('sec-fetch-site')?.toLowerCase();
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return NextResponse.json(
      { error: 'Permintaan lintas domain (CSRF guard) ditolak.', code: 'csrf_rejected' },
      { status: 403 },
    );
  }

  const origin = request.headers.get('origin');
  if (!origin) {
    return null;
  }

  const expectedHost = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? '';
  if (!expectedHost) return null;

  try {
    const originHost = new URL(origin).host.toLowerCase();
    const normalizedExpected = expectedHost.split(',')[0]?.trim().toLowerCase() ?? '';
    if (originHost && normalizedExpected && originHost !== normalizedExpected) {
      return NextResponse.json(
        { error: 'Origin permintaan tidak cocok dengan host server.', code: 'csrf_rejected' },
        { status: 403 },
      );
    }
  } catch {
    return NextResponse.json(
      { error: 'Header Origin tidak valid.', code: 'csrf_rejected' },
      { status: 403 },
    );
  }

  return null;
}

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function hasDangerousKey(value: unknown, depth = 0): boolean {
  if (depth > 8 || value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some((item) => hasDangerousKey(item, depth + 1));
  return Object.entries(value as Record<string, unknown>).some(
    ([key, child]) => DANGEROUS_KEYS.has(key) || hasDangerousKey(child, depth + 1),
  );
}

export type JsonBodyResult =
  { ok: true; body: Record<string, unknown> } | { ok: false; response: NextResponse };

/**
 * Reads a JSON object body with an ACTUAL streamed byte cap (Content-Length
 * is advisory only), rejecting arrays/scalars/null and prototype-polluting
 * keys with 400 instead of letting them explode downstream as 500s.
 */
export async function readJsonObjectBody(
  request: Request,
  maxBytes = 32 * 1024,
): Promise<JsonBodyResult> {
  const bad = (message: string, status = 400): JsonBodyResult => ({
    ok: false,
    response: NextResponse.json(
      { error: message, code: status === 413 ? 'payload_too_large' : 'invalid_payload' },
      { status },
    ),
  });
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > maxBytes) {
    return bad('Ukuran payload melebihi batas aman.', 413);
  }
  let raw: Uint8Array;
  try {
    raw = await readBodyWithCap(request, maxBytes);
  } catch (error) {
    if (error instanceof BodyTooLargeError) return bad('Ukuran payload melebihi batas aman.', 413);
    return bad('Payload tidak valid.');
  }
  if (raw.byteLength === 0) return bad('Payload tidak valid.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return bad('Payload tidak valid.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return bad('Payload harus berupa objek JSON.');
  }
  if (hasDangerousKey(parsed)) {
    return bad('Payload mengandung field yang tidak diizinkan.');
  }
  return { ok: true, body: parsed as Record<string, unknown> };
}

export class BodyTooLargeError extends Error {
  constructor() {
    super('body_too_large');
    this.name = 'BodyTooLargeError';
  }
}

/** Streams the request body counting actual bytes; aborts past the cap. */
export async function readBodyWithCap(request: Request, maxBytes: number): Promise<Uint8Array> {
  if (!request.body) {
    const buf = new Uint8Array(await request.arrayBuffer());
    if (buf.byteLength > maxBytes) throw new BodyTooLargeError();
    return buf;
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new BodyTooLargeError();
      }
      chunks.push(value);
    }
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}
