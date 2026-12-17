'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { SeedBadge, StatusBadge } from '@/components/ui/Primitives';
import type { SearchResultsPayload, SearchScope } from '@/features/reports/types';
import { WEST_JAVA_REGIONS } from '@/lib/constants';
import { useI18n } from '@/lib/preferences-store';
import styles from './SearchResultsView.module.css';

/** Backend contract extensions, read defensively until types land. */
export interface SearchTotals {
  reports: number;
  profiles: number;
  regions: number;
  categories: number;
}

type ExtendedPayload = SearchResultsPayload & {
  totals?: Partial<SearchTotals> | null;
  page?: number;
  pageSize?: number;
  invalidRegion?: string | boolean | null;
  reports: Array<SearchResultsPayload['reports'][number] & { isSeed?: boolean }>;
  profiles: Array<
    SearchResultsPayload['profiles'][number] & {
      isSeed?: boolean;
      commentCount?: number;
      totalComments?: number;
    }
  >;
};

export const SEARCH_QUERY_MAX_LENGTH = 120;

/** Whitespace-tolerant phrase: tabs / double spaces collapse before sending. */
export function normalizeSearchQuery(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, SEARCH_QUERY_MAX_LENGTH);
}

/** Totals from backend when present; otherwise fall back to array lengths. */
export function resolveSearchTotals(payload: ExtendedPayload): SearchTotals {
  const totals = payload.totals ?? {};
  const pick = (value: unknown, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0
      ? Math.max(Math.floor(value), fallback)
      : fallback;
  return {
    reports: pick(totals.reports, payload.reports.length),
    profiles: pick(totals.profiles, payload.profiles.length),
    regions: pick(totals.regions, payload.regions.length),
    categories: pick(totals.categories, payload.categories.length),
  };
}

export function hasMoreSearchResults(
  totals: SearchTotals,
  loaded: SearchTotals,
  scope: SearchScope,
): boolean {
  if (scope === 'reports') return loaded.reports < totals.reports;
  if (scope === 'profiles') return loaded.profiles < totals.profiles;
  if (scope === 'regions') return loaded.regions < totals.regions;
  return (
    loaded.reports < totals.reports ||
    loaded.profiles < totals.profiles ||
    loaded.regions < totals.regions ||
    loaded.categories < totals.categories
  );
}

function buildUrl(
  query: string,
  scope: SearchScope,
  regionSlug: string | null,
  page?: number,
): string {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  params.set('jenis', scope);
  if (regionSlug) params.set('daerah', regionSlug);
  if (page && page > 1) params.set('page', String(page));
  return `/cari?${params.toString()}`;
}

function dedupeBy<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const k = key(item);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export interface SearchResultsViewProps {
  payload: SearchResultsPayload | null;
  /** 'failed' = load error (retry); 'invalid-region' = unknown daerah slug. */
  errorKind?: 'failed' | 'invalid-region' | null;
  query?: string;
  scope?: SearchScope;
  regionSlug?: string | null;
  page?: number;
  pageSize?: number;
}

export function SearchResultsView({
  payload: initialPayload,
  errorKind = null,
  query: queryProp,
  scope: scopeProp,
  regionSlug: regionProp,
  page: pageProp = 1,
  pageSize: pageSizeProp,
}: SearchResultsViewProps) {
  const { locale, t } = useI18n();
  const isEn = locale === 'en';
  const initial = initialPayload as ExtendedPayload | null;

  const [extra, setExtra] = useState<ExtendedPayload | null>(null);
  const [loadedPage, setLoadedPage] = useState<number>(initial?.page ?? pageProp);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const loadingRef = useRef(false);

  const query = initial?.query ?? queryProp ?? '';
  const scope = initial?.scope ?? scopeProp ?? 'all';
  const regionSlug = initial ? initial.regionSlug : (regionProp ?? null);
  const pageSize = initial?.pageSize ?? pageSizeProp ?? 24;
  const invalidRegion = errorKind === 'invalid-region' || Boolean(initial?.invalidRegion);

  const scopedRegion = regionSlug
    ? (WEST_JAVA_REGIONS.find((region) => region.slug === regionSlug) ?? null)
    : null;

  const scopeOptions: Array<{ value: SearchScope; label: string }> = [
    { value: 'all', label: t.search.scopeAll },
    { value: 'reports', label: t.search.scopeReports },
    { value: 'profiles', label: t.search.scopeProfiles },
    { value: 'regions', label: t.search.scopeRegions },
  ];

  const reports = dedupeBy([...(initial?.reports ?? []), ...(extra?.reports ?? [])], (r) => r.id);
  const profiles = dedupeBy(
    [...(initial?.profiles ?? []), ...(extra?.profiles ?? [])],
    (p) => p.authorId || p.username.toLowerCase(),
  );
  const regions = dedupeBy([...(initial?.regions ?? []), ...(extra?.regions ?? [])], (r) => r.slug);
  const categories = dedupeBy(
    [...(initial?.categories ?? []), ...(extra?.categories ?? [])],
    (c) => c.slug,
  );

  const totals: SearchTotals = initial
    ? resolveSearchTotals({
        ...initial,
        reports,
        profiles,
        regions,
        categories,
        totals: extra?.totals ?? initial.totals,
      })
    : { reports: 0, profiles: 0, regions: 0, categories: 0 };
  const totalResults = totals.reports + totals.profiles + totals.regions + totals.categories;
  const loadedCounts: SearchTotals = {
    reports: reports.length,
    profiles: profiles.length,
    regions: regions.length,
    categories: categories.length,
  };
  const canLoadMore =
    Boolean(initial) && !invalidRegion && hasMoreSearchResults(totals, loadedCounts, scope);

  async function handleLoadMore() {
    if (loadingRef.current || !canLoadMore) return;
    loadingRef.current = true;
    setLoadingMore(true);
    setLoadMoreError(false);
    const nextPage = loadedPage + 1;
    try {
      const params = new URLSearchParams({
        q: query,
        jenis: scope,
        page: String(nextPage),
        limit: String(pageSize),
      });
      if (regionSlug) params.set('daerah', regionSlug);
      const res = await fetch(`/api/search?${params.toString()}`, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const next = (await res.json()) as ExtendedPayload;
      setExtra((prev) =>
        prev
          ? {
              ...next,
              reports: [...prev.reports, ...next.reports],
              profiles: [...prev.profiles, ...next.profiles],
              regions: [...prev.regions, ...next.regions],
              categories: [...prev.categories, ...next.categories],
            }
          : next,
      );
      setLoadedPage(next.page ?? nextPage);
    } catch {
      // Keep already-loaded results; only the next page failed.
      setLoadMoreError(true);
    } finally {
      loadingRef.current = false;
      setLoadingMore(false);
    }
  }

  const groupCount = (shown: number, total: number): string =>
    total > shown ? `${shown}/${total}` : String(total);

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>
        {t.search.resultsTitle}
        {query ? (
          <>
            {' '}
            <span className={styles.queryText}>&ldquo;{query}&rdquo;</span>
          </>
        ) : null}
      </h1>

      <form
        className={styles.searchForm}
        action="/cari"
        method="get"
        role="search"
        onSubmit={(event) => {
          const input = event.currentTarget.elements.namedItem('q');
          if (input instanceof HTMLInputElement) {
            input.value = normalizeSearchQuery(input.value);
          }
        }}
      >
        <input
          type="search"
          name="q"
          defaultValue={query}
          maxLength={SEARCH_QUERY_MAX_LENGTH}
          className={styles.searchInput}
          placeholder={t.nav.searchPlaceholder}
          aria-label={t.nav.searchPlaceholder}
          autoComplete="off"
        />
        <input type="hidden" name="jenis" value={scope} />
        {regionSlug && scopedRegion ? (
          <input type="hidden" name="daerah" value={regionSlug} />
        ) : null}
        <button type="submit" className={styles.searchSubmit}>
          {isEn ? 'Search' : 'Cari'}
        </button>
      </form>

      <nav className={styles.scopeTabs} aria-label={t.search.scopeLabel}>
        {scopeOptions.map((option) => (
          <Link
            key={option.value}
            href={buildUrl(query, option.value, scopedRegion ? regionSlug : null)}
            aria-current={scope === option.value ? 'page' : undefined}
            className={`${styles.scopeTab} ${scope === option.value ? styles.scopeTabActive : ''}`}
          >
            {option.label}
          </Link>
        ))}
        {scopedRegion ? (
          <span className={styles.regionChip}>
            <span>{scopedRegion.displayName}</span>
            <Link
              href={buildUrl(query, scope, null)}
              className={styles.regionChipRemove}
              aria-label={`${t.search.clearRegionFilter} ${scopedRegion.displayName}`}
            >
              ×
            </Link>
          </span>
        ) : null}
      </nav>

      {errorKind === 'failed' ? (
        <div className={styles.errorState} role="alert">
          <p className={styles.emptyTitle}>{t.search.errorTitle}</p>
          <p className={styles.emptyHint}>{t.search.errorBody}</p>
          <Link
            href={buildUrl(query, scope, scopedRegion ? regionSlug : null, pageProp)}
            className={styles.retryLink}
          >
            {t.errors.retry}
          </Link>
        </div>
      ) : invalidRegion ? (
        <div className={styles.errorState} role="alert">
          <p className={styles.emptyTitle}>{t.search.invalidRegionTitle}</p>
          <p className={styles.emptyHint}>{t.search.invalidRegionBody}</p>
          <Link href={buildUrl(query, scope, null)} className={styles.retryLink}>
            {t.search.searchAllRegions}
          </Link>
        </div>
      ) : (
        <>
          <p className={styles.totalLine} role="status">
            {t.search.totalResults(totalResults)}
            {scopedRegion ? ` · ${scopedRegion.displayName}` : ''}
          </p>

          {totalResults === 0 ? (
            <div className={styles.emptyState}>
              <p className={styles.emptyTitle}>{t.search.noResults}</p>
              <p className={styles.emptyHint}>{t.search.resultsEmptyHint}</p>
            </div>
          ) : null}

          {reports.length > 0 ? (
            <section className={styles.group} aria-label={t.search.reportsGroup}>
              <h2 className={styles.groupTitle}>
                {t.search.reportsGroup}{' '}
                <span className="mono">({groupCount(reports.length, totals.reports)})</span>
              </h2>
              <ul className={styles.resultList}>
                {reports.map((report) => (
                  <li key={report.id}>
                    <Link href={`/laporan/${report.id}`} className={styles.resultCard}>
                      {report.thumbPath ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={report.thumbPath}
                          alt=""
                          className={styles.reportThumb}
                          loading="lazy"
                          decoding="async"
                        />
                      ) : (
                        <span className={styles.reportThumbFallback} aria-hidden="true">
                          <svg
                            viewBox="0 0 24 24"
                            width="16"
                            height="16"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                          >
                            <path d="M5 7h14M5 12h14M5 17h9" />
                          </svg>
                        </span>
                      )}
                      <span className={styles.resultBody}>
                        <span className={styles.resultTitle}>{report.title}</span>
                        <span className={styles.resultMeta}>
                          <span>{report.regionDisplayName}</span>
                          <span aria-hidden="true">·</span>
                          <StatusBadge status={report.status} label={t.status[report.status]} />
                          <span aria-hidden="true">·</span>
                          <span className="mono">▲ {report.voteCount}</span>
                          {report.isSeed ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <SeedBadge label={t.feed.seedBadge} />
                            </>
                          ) : null}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {profiles.length > 0 ? (
            <section className={styles.group} aria-label={t.search.profilesGroup}>
              <h2 className={styles.groupTitle}>
                {t.search.profilesGroup}{' '}
                <span className="mono">({groupCount(profiles.length, totals.profiles)})</span>
              </h2>
              <ul className={styles.resultList}>
                {profiles.map((profile) => {
                  const commentCount =
                    typeof profile.commentCount === 'number'
                      ? profile.commentCount
                      : typeof profile.totalComments === 'number'
                        ? profile.totalComments
                        : null;
                  return (
                    <li key={profile.authorId || profile.username}>
                      <Link
                        href={`/u/${encodeURIComponent(profile.username)}`}
                        className={styles.resultCard}
                      >
                        {profile.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={profile.avatarUrl}
                            alt=""
                            className={styles.profileAvatarImg}
                            loading="lazy"
                            decoding="async"
                          />
                        ) : (
                          <span className={`${styles.profileAvatar} mono`} aria-hidden="true">
                            {profile.initials}
                          </span>
                        )}
                        <span className={styles.resultBody}>
                          <span className={styles.resultTitle}>{profile.displayName}</span>
                          <span className={styles.resultMeta}>
                            <span>u/{profile.username}</span>
                            {profile.regionHint ? (
                              <>
                                <span aria-hidden="true">·</span>
                                {/* Backend-normalized hint, shown as-is. */}
                                <span>{profile.regionHint}</span>
                              </>
                            ) : null}
                            <span aria-hidden="true">·</span>
                            <span className="mono">
                              {profile.reportCount} {t.search.profileReports}
                            </span>
                            {commentCount !== null ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="mono">
                                  {commentCount} {t.feed.commentsUnit}
                                </span>
                              </>
                            ) : null}
                            {profile.isSeed ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <SeedBadge label={t.feed.seedBadge} />
                              </>
                            ) : null}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          {regions.length > 0 ? (
            <section className={styles.group} aria-label={t.search.regionsGroup}>
              <h2 className={styles.groupTitle}>
                {t.search.regionsGroup}{' '}
                <span className="mono">({groupCount(regions.length, totals.regions)})</span>
              </h2>
              <ul className={styles.resultList}>
                {regions.map((region) => (
                  <li key={region.slug}>
                    <Link href={`/daerah/${region.slug}`} className={styles.resultCard}>
                      <span className={styles.resultBody}>
                        <span className={styles.resultTitle}>{region.displayName}</span>
                        <span className={styles.resultMeta}>
                          <span className="mono">
                            {region.activeReports} {t.search.activeReports}
                          </span>
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {categories.length > 0 ? (
            <section className={styles.group} aria-label={t.search.categoriesGroup}>
              <h2 className={styles.groupTitle}>
                {t.search.categoriesGroup}{' '}
                <span className="mono">({groupCount(categories.length, totals.categories)})</span>
              </h2>
              <ul className={styles.resultList}>
                {categories.map((category) => (
                  <li key={category.slug}>
                    <Link href={`/?kategori=${category.slug}`} className={styles.resultCard}>
                      <span className={styles.catBadge} aria-hidden="true">
                        #
                      </span>
                      <span className={styles.resultBody}>
                        <span className={styles.resultTitle}>
                          {t.categories[category.slug] ?? category.name}
                        </span>
                        <span className={styles.resultMeta}>
                          <span className="mono">{t.feed.resultsCount(category.count)}</span>
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {loadMoreError ? (
            <div className={styles.loadMoreError} role="alert">
              <span>{t.search.loadMoreError}</span>
              <button
                type="button"
                className={styles.retryButton}
                onClick={() => void handleLoadMore()}
                disabled={loadingMore}
              >
                {t.errors.retry}
              </button>
            </div>
          ) : null}

          {canLoadMore ? (
            <div className={styles.loadMoreRow}>
              <button
                type="button"
                className={styles.loadMoreButton}
                onClick={() => void handleLoadMore()}
                disabled={loadingMore}
                aria-busy={loadingMore}
              >
                {loadingMore ? t.common.loading : t.feed.loadMore}
              </button>
            </div>
          ) : null}
        </>
      )}
    </main>
  );
}
