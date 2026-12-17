import type { Metadata } from 'next';
import { SearchResultsView } from '@/features/search/SearchResultsView';
import { searchPlatform } from '@/features/reports/repository';
import { parseSearchScope } from '@/features/reports/shared';
import { sanitizePlainText } from '@/lib/security/input-sanitizer';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Hasil pencarian — Komplain Jabar',
};

interface SearchPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const sp = await searchParams;
  const query = sanitizePlainText(firstParam(sp.q), 120);
  const scope = parseSearchScope(firstParam(sp.jenis) || firstParam(sp.scope));
  const region = firstParam(sp.daerah) || firstParam(sp.region) || null;

  const payload = await searchPlatform(query, region, scope, 24);

  return <SearchResultsView payload={payload} />;
}
