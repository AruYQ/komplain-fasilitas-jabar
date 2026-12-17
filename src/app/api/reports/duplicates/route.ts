import { NextResponse } from 'next/server';
import { RepositoryError, findDuplicateCandidates } from '@/features/reports/repository';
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

  try {
    const items = await findDuplicateCandidates({ regionSlug, categorySlug, title });
    return NextResponse.json({ items });
  } catch (error) {
    if (error instanceof RepositoryError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Gagal memeriksa laporan serupa.' }, { status: 500 });
  }
}
