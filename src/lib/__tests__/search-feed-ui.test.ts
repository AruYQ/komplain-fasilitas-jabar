import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  hasMoreSearchResults,
  normalizeSearchQuery,
  resolveSearchTotals,
} from '@/features/search/SearchResultsView';
import type { SearchResultsPayload } from '@/features/reports/types';

const ROOT = path.resolve(__dirname, '../../..');

async function readSource(relative: string): Promise<string> {
  return fs.readFile(path.join(ROOT, relative), 'utf8');
}

function payload(partial: Partial<SearchResultsPayload>): SearchResultsPayload {
  return {
    query: 'jalan',
    scope: 'all',
    regionSlug: null,
    invalidRegion: false,
    totals: { reports: 0, profiles: 0, regions: 0, categories: 0 },
    page: 1,
    pageSize: 6,
    profiles: [],
    regions: [],
    categories: [],
    reports: [],
    ...partial,
  };
}

describe('search query normalization (23/24)', () => {
  it('collapses double spaces and tabs, trims, caps at 120 chars', () => {
    expect(normalizeSearchQuery('  jalan   berlubang\t\tbandung  ')).toBe(
      'jalan berlubang bandung',
    );
    expect(normalizeSearchQuery('a'.repeat(200))).toHaveLength(120);
    expect(normalizeSearchQuery(' \t ')).toBe('');
  });
});

describe('search totals + pagination (24, defensive backend contract)', () => {
  it('falls back to array lengths when totals are absent', () => {
    const totals = resolveSearchTotals(
      payload({
        reports: [
          {
            id: 'r1',
            title: 'Jalan rusak',
            regionSlug: 'kota-bandung',
            regionDisplayName: 'Kota Bandung',
            categorySlug: 'jalan-trotoar',
            status: 'baru',
            voteCount: 1,
            thumbPath: null,
            isSeed: false,
            editedAt: null,
          },
        ],
      }) as never,
    );
    expect(totals).toEqual({ reports: 1, profiles: 0, regions: 0, categories: 0 });
  });

  it('prefers backend totals and never reports less than loaded', () => {
    const totals = resolveSearchTotals({
      ...payload({}),
      totals: { reports: 57, profiles: 3, regions: 2, categories: 1 },
    } as never);
    expect(totals.reports).toBe(57);
    expect(
      hasMoreSearchResults(totals, { reports: 24, profiles: 3, regions: 2, categories: 1 }, 'all'),
    ).toBe(true);
    expect(
      hasMoreSearchResults(
        totals,
        { reports: 57, profiles: 0, regions: 0, categories: 0 },
        'reports',
      ),
    ).toBe(false);
    // Scope isolation: profiles scope ignores report totals.
    expect(
      hasMoreSearchResults(
        totals,
        { reports: 0, profiles: 3, regions: 0, categories: 0 },
        'profiles',
      ),
    ).toBe(false);
  });
});

describe('search API + /cari contract guards (22/23/24)', () => {
  it('API: alias first-non-empty, slug normalized, invalid region 400, page/limit bounded', async () => {
    const src = await readSource('src/app/api/search/route.ts');
    expect(src).toContain("firstNonEmpty(searchParams, ['jenis', 'scope'])");
    expect(src).toContain("firstNonEmpty(searchParams, ['daerah', 'region'])");
    expect(src).toContain('toLowerCase()');
    expect(src).toContain('invalid_region');
    expect(src).toContain('status: 400');
    expect(src).toContain('search_failed');
    expect(src).toContain('{ page, pageSize }');
    expect(src).toContain('MAX_QUERY_LENGTH = 120');
  });

  it('/cari: same aliases, invalid region is error state not unscoped, failure distinct', async () => {
    const src = await readSource('src/app/cari/page.tsx');
    expect(src).toContain("firstAlias(sp, ['jenis', 'scope'])");
    expect(src).toContain("firstAlias(sp, ['daerah', 'region'])");
    expect(src).toContain('errorKind="invalid-region"');
    expect(src).toContain('errorKind="failed"');
    expect(src).toContain('pageSize: PAGE_SIZE');
  });

  it('view: error vs empty, load-more appends next page, seed + comment labels', async () => {
    const src = await readSource('src/features/search/SearchResultsView.tsx');
    expect(src).toContain('role="alert"');
    expect(src).toContain('t.search.noResults');
    expect(src).toContain('loadedPage + 1');
    expect(src).toContain('t.feed.seedBadge');
    expect(src).toContain('commentCount');
    expect(src).toContain('maxLength={SEARCH_QUERY_MAX_LENGTH}');
    // All four scopes stay available (regression E).
    for (const scope of ["'all'", "'reports'", "'profiles'", "'regions'"]) {
      expect(src).toContain(scope);
    }
  });
});

describe('feed seed + normalization guards (21, feed filters)', () => {
  it('home/region pages pass includeSeed to server query and normalize params', async () => {
    for (const file of ['src/app/page.tsx', 'src/app/daerah/[slug]/page.tsx']) {
      const src = await readSource(file);
      expect(src).toContain('parseIncludeSeed');
      expect(src).toContain('includeSeed,');
      // The feed query itself must not hardcode seed inclusion.
      expect(src).not.toMatch(/queryFeedReports\(\{[^}]*includeSeed: true/s);
      expect(src).toContain('VALID_STATUSES');
    }
  });

  it('FeedView mirrors hide-seed to URL and API before limit, dedupes load-more', async () => {
    const src = await readSource('src/features/reports/components/FeedView.tsx');
    expect(src).toContain("params.set('contoh', prefs.showSeedInFeed ? '1' : '0')");
    expect(src).toContain("seed: includeSeed ? '1' : '0'");
    expect(src).toContain("includeSeed: includeSeed ? 'true' : 'false'");
    expect(src).toContain('loadMoreError');
    expect(src).toContain('t.feed.resetFilters');
  });
});

describe('statistics / map / layout query-count guards (20/25)', () => {
  it('layout runs one real-only statistics query via the shared cache', async () => {
    const src = await readSource('src/app/layout.tsx');
    expect(src.match(/getStatisticsCached\(false\)/g)).toHaveLength(1);
    expect(src).not.toContain('getStatistics({');
    const repo = await readSource('src/features/reports/repository.ts');
    expect(repo).toContain('export const getStatisticsCached = cache(');
  });

  it('statistik + peta initial render: shared real-only query, seed lazy via toggle', async () => {
    for (const file of ['src/app/statistik/page.tsx', 'src/app/peta/page.tsx']) {
      const src = await readSource(file);
      expect(src.match(/getStatisticsCached\(false\)/g)).toHaveLength(1);
      expect(src).not.toContain('getStatistics({');
    }
    const map = await readSource('src/features/map3d/MapPageView.tsx');
    expect(map).toContain('useState(false)');
    expect(map).toContain('/api/stats?includeSeed=true');
    expect(map).not.toContain('realTotal === 0)');
  });

  it('stats API defaults real-only and labels seed scope', async () => {
    const src = await readSource('src/app/api/stats/route.ts');
    expect(src).toContain('seedIncluded');
    expect(src).toContain("'real-only'");
    expect(src).toContain("'real-plus-examples'");
  });
});
