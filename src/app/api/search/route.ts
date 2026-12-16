import { NextResponse } from 'next/server';
import { searchPlatform } from '@/features/reports/repository';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get('q') ?? '';
  const region = searchParams.get('region');

  const payload = await searchPlatform(query, region);
  return NextResponse.json(payload);
}
