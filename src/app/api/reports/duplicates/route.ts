import { NextResponse } from 'next/server';
import { findDuplicateCandidates } from '@/features/reports/repository';

export const runtime = 'nodejs';

export async function GET(request: Request) {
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
