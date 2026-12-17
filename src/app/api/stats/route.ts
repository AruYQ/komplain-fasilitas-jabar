import { NextResponse } from 'next/server';
import { getStatistics } from '@/features/reports/repository';
import { checkDistributedRateLimit } from '@/lib/security/request-guard';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const rateError = await checkDistributedRateLimit(request, 'stats-read', 60, 60 * 1000);
  if (rateError) return rateError;

  const { searchParams } = new URL(request.url);
  // Public stats strictly exclude seed data by default; preview/demo can pass ?includeSeed=true or ?seed=1
  const includeSeed =
    searchParams.get('includeSeed') === 'true' || searchParams.get('seed') === '1';
  const payload = await getStatistics({ includeSeed });
  return NextResponse.json(payload);
}
