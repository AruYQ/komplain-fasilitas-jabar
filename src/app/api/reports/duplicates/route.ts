import { NextResponse } from 'next/server';
import { findDuplicateCandidates } from '@/features/reports/repository';
import { checkDistributedRateLimit } from '@/lib/security/request-guard';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const rateError = await checkDistributedRateLimit(request, 'duplicates-read', 60, 60 * 1000);
  if (rateError) return rateError;

  const { searchParams } = new URL(request.url);
  const regionSlug = searchParams.get('daerah') ?? '';
  const categorySlug = searchParams.get('kategori') ?? '';
  const title = searchParams.get('q') ?? '';

  if (!regionSlug || !categorySlug) {
    return NextResponse.json({ items: [] });
  }

  const items = await findDuplicateCandidates({ regionSlug, categorySlug, title });
  return NextResponse.json({ items });
}
