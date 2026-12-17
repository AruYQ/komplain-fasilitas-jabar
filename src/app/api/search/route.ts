import { NextResponse } from 'next/server';
import { searchPlatform } from '@/features/reports/repository';
import { parseSearchScope } from '@/features/reports/shared';
import { sanitizePlainText } from '@/lib/security/input-sanitizer';
import { checkDistributedRateLimit } from '@/lib/security/request-guard';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const rateError = await checkDistributedRateLimit(request, 'search', 90, 60 * 1000);
  if (rateError) return rateError;

  const { searchParams } = new URL(request.url);
  const query = sanitizePlainText(searchParams.get('q') ?? '', 120);
  const region = searchParams.get('region') ?? searchParams.get('daerah');
  const scope = parseSearchScope(searchParams.get('jenis') ?? searchParams.get('scope'));
  const rawLimit = Number.parseInt(searchParams.get('limit') ?? '', 10);
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(30, rawLimit)) : 6;

  const payload = await searchPlatform(query, region, scope, limit);
  return NextResponse.json(payload);
}
