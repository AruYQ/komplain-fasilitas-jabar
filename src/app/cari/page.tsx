import type { Metadata } from 'next';
import { SearchResultsView } from '@/features/search/SearchResultsView';
import { searchPlatform } from '@/features/reports/repository';
import { parseSearchScope } from '@/features/reports/shared';
import type { SearchResultsPayload, SearchScope } from '@/features/reports/types';
import { WEST_JAVA_REGIONS } from '@/lib/constants';
import { sanitizePlainText } from '@/lib/security/input-sanitizer';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Hasil pencarian — Komplain Jabar',
};

interface SearchPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const PAGE_SIZE = 24;
const MAX_PAGE = 100;

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

/** First non-empty alias wins, mirroring /api/search (`jenis|scope`, `daerah|region`). */
function firstAlias(sp: Record<string, string | string[] | undefined>, names: string[]): string {
  for (const name of names) {
    const value = firstParam(sp[name]).trim();
    if (value) return value;
  }
  return '';
}

function normalizeQuery(raw: string): string {
  return sanitizePlainText(raw, 240).replace(/\s+/g, ' ').trim().slice(0, 120);
}

type SearchPlatformFn = (
  query: string,
  regionSlug: string | null,
  scope: SearchScope,
  options: { page: number; pageSize: number },
) => Promise<SearchResultsPayload>;

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const sp = await searchParams;
  const query = normalizeQuery(firstParam(sp.q));
  const scope = parseSearchScope(firstAlias(sp, ['jenis', 'scope']));
  const rawRegion = firstAlias(sp, ['daerah', 'region']).toLowerCase();
  const rawPage = Number.parseInt(firstParam(sp.page), 10);
  const page = Number.isFinite(rawPage) ? Math.max(1, Math.min(MAX_PAGE, rawPage)) : 1;

  // Unknown region slug: explicit error state, never an unscoped search.
  if (
    rawRegion &&
    rawRegion !== 'all' &&
    rawRegion !== 'semua' &&
    !WEST_JAVA_REGIONS.some((region) => region.slug === rawRegion)
  ) {
    return (
      <SearchResultsView
        payload={null}
        errorKind="invalid-region"
        query={query}
        scope={scope}
        regionSlug={rawRegion}
        page={page}
      />
    );
  }
  const regionSlug = rawRegion && rawRegion !== 'all' && rawRegion !== 'semua' ? rawRegion : null;

  // One search query per /cari request (layout stats are separate; see layout.tsx).
  let payload: SearchResultsPayload;
  try {
    payload = await (searchPlatform as unknown as SearchPlatformFn)(query, regionSlug, scope, {
      page,
      pageSize: PAGE_SIZE,
    });
  } catch {
    return (
      <SearchResultsView
        payload={null}
        errorKind="failed"
        query={query}
        scope={scope}
        regionSlug={regionSlug}
        page={page}
      />
    );
  }

  // Key resets client load-more accumulation when query/scope/region/page change.
  return (
    <SearchResultsView
      key={`${query}|${scope}|${regionSlug ?? ''}|${page}`}
      payload={payload}
      page={page}
      pageSize={PAGE_SIZE}
    />
  );
}
