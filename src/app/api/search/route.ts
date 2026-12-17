import { NextResponse } from 'next/server';
import { searchPlatform } from '@/features/reports/repository';
import { parseSearchScope } from '@/features/reports/shared';
import type { SearchResultsPayload, SearchScope } from '@/features/reports/types';
import { WEST_JAVA_REGIONS } from '@/lib/constants';
import { sanitizePlainText } from '@/lib/security/input-sanitizer';
import { checkDistributedRateLimit } from '@/lib/security/request-guard';

export const runtime = 'nodejs';

const MAX_QUERY_LENGTH = 120;
const MAX_PAGE = 100;
const MAX_PAGE_SIZE = 30;

/** Collapse tabs / double spaces so phrase search is whitespace-tolerant. */
function normalizeQuery(raw: string): string {
  return sanitizePlainText(raw, MAX_QUERY_LENGTH * 2)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_QUERY_LENGTH);
}

/** First non-empty alias wins, so `?jenis=&scope=profil` still scopes. */
function firstNonEmpty(params: URLSearchParams, names: string[]): string {
  for (const name of names) {
    const value = (params.get(name) ?? '').trim();
    if (value) return value;
  }
  return '';
}

function parseBoundedInt(raw: string, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

type SearchPlatformFn = (
  query: string,
  regionSlug: string | null,
  scope: SearchScope,
  options: { page: number; pageSize: number },
) => Promise<SearchResultsPayload>;

export async function GET(request: Request) {
  const rateError = await checkDistributedRateLimit(request, 'search', 90, 60 * 1000);
  if (rateError) return rateError;

  const { searchParams } = new URL(request.url);
  const query = normalizeQuery(searchParams.get('q') ?? '');
  const scope = parseSearchScope(firstNonEmpty(searchParams, ['jenis', 'scope']));

  // Region slug is normalized (trim + lowercase). An unknown slug is an
  // explicit 400 — never silently downgraded to an unscoped search.
  const rawRegion = firstNonEmpty(searchParams, ['daerah', 'region']).toLowerCase();
  let regionSlug: string | null = null;
  if (rawRegion && rawRegion !== 'all' && rawRegion !== 'semua') {
    if (!WEST_JAVA_REGIONS.some((region) => region.slug === rawRegion)) {
      return NextResponse.json(
        {
          error: 'Daerah pencarian tidak dikenal.',
          code: 'invalid_region',
          invalidRegion: rawRegion,
        },
        { status: 400 },
      );
    }
    regionSlug = rawRegion;
  }

  const page = parseBoundedInt(searchParams.get('page') ?? '', 1, 1, MAX_PAGE);
  const pageSize = parseBoundedInt(
    firstNonEmpty(searchParams, ['limit', 'pageSize']),
    6,
    1,
    MAX_PAGE_SIZE,
  );

  try {
    // Backend contract: searchPlatform(query, regionSlug, scope, { page, pageSize }).
    // Cast keeps this route compiling while the backend signature lands.
    const payload = await (searchPlatform as unknown as SearchPlatformFn)(
      query,
      regionSlug,
      scope,
      { page, pageSize },
    );
    return NextResponse.json(payload);
  } catch {
    // Distinct from an empty result set: clients must show error + retry.
    return NextResponse.json(
      { error: 'Pencarian gagal dimuat. Silakan coba lagi.', code: 'search_failed' },
      { status: 500 },
    );
  }
}
