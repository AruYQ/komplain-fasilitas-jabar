import { NextResponse } from 'next/server';
import { getStatistics } from '@/features/reports/repository';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  // Public stats strictly exclude seed data by default; preview/demo can pass ?includeSeed=true or ?seed=1
  const includeSeed =
    searchParams.get('includeSeed') === 'true' || searchParams.get('seed') === '1';
  const payload = await getStatistics({ includeSeed });
  return NextResponse.json(payload);
}
