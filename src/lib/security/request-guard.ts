import { NextResponse } from 'next/server';

interface RateBucket {
  timestamps: number[];
}

const rateBuckets = new Map<string, RateBucket>();
const MAX_TRACKED_KEYS = 5000;

function cleanupBucketsIfNeeded(now: number, maxWindowMs: number) {
  if (rateBuckets.size <= MAX_TRACKED_KEYS) return;
  for (const [key, bucket] of rateBuckets.entries()) {
    bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < maxWindowMs);
    if (bucket.timestamps.length === 0) {
      rateBuckets.delete(key);
    }
  }
}

export function getClientIp(request: Request): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);
  return 'local-client';
}

/**
 * Sliding-window in-memory rate limit to defend mutating/expensive endpoints against brute-force & spam bursts.
 */
export function checkIpRateLimit(
  request: Request,
  bucketName: string,
  limit: number,
  windowMs: number,
): NextResponse | null {
  const now = Date.now();
  cleanupBucketsIfNeeded(now, windowMs);

  const ip = getClientIp(request);
  const key = `${bucketName}::${ip}`;
  const bucket = rateBuckets.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < windowMs);

  if (bucket.timestamps.length >= limit) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    return NextResponse.json(
      { error: 'Terlalu banyak permintaan dalam waktu singkat. Coba lagi sebentar lagi.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(retryAfterSec),
          'X-RateLimit-Limit': String(limit),
          'X-RateLimit-Remaining': '0',
        },
      },
    );
  }

  bucket.timestamps.push(now);
  rateBuckets.set(key, bucket);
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
