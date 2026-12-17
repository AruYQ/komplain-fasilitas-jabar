import { NextResponse } from 'next/server';
import { getStatistics } from '@/features/reports/repository';
import { checkDistributedRateLimit } from '@/lib/security/request-guard';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const rateError = await checkDistributedRateLimit(request, 'stats-read', 60, 60 * 1000);
  if (rateError) return rateError;

  const { searchParams } = new URL(request.url);
  // Default is strictly real-only. Seed is included ONLY on an explicit
  // opt-in from the official UI toggles (/statistik, /peta), which label the
  // result as example data. Any other value (absent, "false", junk) = real.
  const includeSeedRaw = (searchParams.get('includeSeed') ?? '').trim().toLowerCase();
  const seedRaw = (searchParams.get('seed') ?? '').trim().toLowerCase();
  const includeSeed =
    includeSeedRaw === 'true' || includeSeedRaw === '1' || seedRaw === '1' || seedRaw === 'true';

  try {
    const payload = await getStatistics({ includeSeed });
    // Label travels with the data so no client can present seed as real.
    return NextResponse.json({
      ...payload,
      includeSeed: payload.includeSeed,
      seedIncluded: payload.includeSeed,
      dataScope: payload.includeSeed ? 'real-plus-examples' : 'real-only',
    });
  } catch {
    return NextResponse.json(
      { error: 'Statistik gagal dimuat. Silakan coba lagi.', code: 'stats_failed' },
      { status: 500 },
    );
  }
}
