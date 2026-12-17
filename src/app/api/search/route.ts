import { NextResponse } from 'next/server';
import { searchPlatform } from '@/features/reports/repository';
import { sanitizePlainText } from '@/lib/security/input-sanitizer';
import { checkDistributedRateLimit } from '@/lib/security/request-guard';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const rateError = await checkDistributedRateLimit(request, 'search', 90, 60 * 1000);
  if (rateError) return rateError;

  const { searchParams } = new URL(request.url);
  const query = sanitizePlainText(searchParams.get('q') ?? '', 120);
  const region = searchParams.get('region');

  const payload = await searchPlatform(query, region);
  return NextResponse.json(payload);
}
