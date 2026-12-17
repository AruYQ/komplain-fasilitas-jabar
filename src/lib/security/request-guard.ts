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
 * Extracts caller IP using Vercel/edge trusted forwarding headers first,
 * falling back cleanly for local development and tests.
 */
export function getClientIp(request: Request): string {
  const vercelIp = sanitizeClientToken(request.headers.get('x-vercel-forwarded-for'));
  if (vercelIp) return vercelIp;

  const cfIp = sanitizeClientToken(request.headers.get('cf-connecting-ip'));
  if (cfIp) return cfIp;

  const realIp = sanitizeClientToken(request.headers.get('x-real-ip'));
  if (realIp) return realIp;

  const xff = sanitizeClientToken(request.headers.get('x-forwarded-for'));
  if (xff) return xff;

  return 'local-client';
}

function buildRateLimitedResponse(
  limit: number,
  retryAfterSec: number,
  policy: 'memory' | 'distributed',
): NextResponse {
  return NextResponse.json(
    { error: 'Terlalu banyak permintaan dalam waktu singkat. Coba lagi sebentar lagi.' },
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

/**
 * Fast L1 sliding-window in-memory rate limit to block burst/DDoS floods before touching DB/auth.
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
  const key = subjectKey ? `${bucketName}::${ip}::${subjectKey}` : `${bucketName}::${ip}`;
  const bucket = rateBuckets.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < windowMs);

  if (bucket.timestamps.length >= limit) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    return buildRateLimitedResponse(limit, retryAfterSec, 'memory');
  }

  bucket.timestamps.push(now);
  rateBuckets.set(key, bucket);
  return null;
}

/**
 * Two-layer DDoS & spam shield:
 * 1. Instant L1 in-memory burst shield (zero DB cost when under attack).
 * 2. Distributed atomic Postgres counter (`kfj_consume_rate_limit`) shared across all Vercel lambdas.
 */
export async function checkDistributedRateLimit(
  request: Request,
  bucketName: string,
  limit: number,
  windowMs: number,
  subjectKey?: string,
): Promise<NextResponse | null> {
  const l1Blocked = checkIpRateLimit(request, bucketName, limit, windowMs, subjectKey);
  if (l1Blocked) return l1Blocked;

  // Keep isolated file-backed unit tests offline and deterministic
  if (process.env.KFJ_LOCAL_STORE_PATH?.trim()) {
    return null;
  }

  const writeCtx = getSupabaseWriteContext();
  if (!writeCtx) {
    return null;
  }

  const ip = getClientIp(request);
  const ipKey = `${bucketName}::ip:${ip}`;
  const windowSeconds = Math.max(1, Math.ceil(windowMs / 1000));

  try {
    const { data, error } = await writeCtx.client.rpc('kfj_consume_rate_limit', {
      p_secret: writeCtx.secret,
      p_key: ipKey,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });

    if (!error && data && data.allowed === false) {
      return buildRateLimitedResponse(
        limit,
        Number(data.retryAfterSeconds ?? windowSeconds),
        'distributed',
      );
    }

    if (subjectKey) {
      const actorBucketKey = `${bucketName}::uid:${subjectKey}`;
      const { data: actorData, error: actorError } = await writeCtx.client.rpc(
        'kfj_consume_rate_limit',
        {
          p_secret: writeCtx.secret,
          p_key: actorBucketKey,
          p_limit: limit,
          p_window_seconds: windowSeconds,
        },
      );
      if (!actorError && actorData && actorData.allowed === false) {
        return buildRateLimitedResponse(
          limit,
          Number(actorData.retryAfterSeconds ?? windowSeconds),
          'distributed',
        );
      }
    }
  } catch {
    // Graceful fallback: L1 in-memory guard already evaluated above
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
      { error: 'Permintaan lintas domain (CSRF guard) ditolak.' },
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
        { error: 'Origin permintaan tidak cocok dengan host server.' },
        { status: 403 },
      );
    }
  } catch {
    return NextResponse.json({ error: 'Header Origin tidak valid.' }, { status: 403 });
  }

  return null;
}
