'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Button, EmptyState } from '@/components/ui/Primitives';
import { FeedCardSkeleton, FeedListSkeleton } from '@/components/ui/Skeleton';
import type { FeedQueryResult, FeedSortMode, ReportFeedItem } from '@/features/reports/types';
import {
  FACILITY_CATEGORIES,
  WEST_JAVA_REGIONS,
  type CategorySlug,
  type ReportStatus,
} from '@/lib/constants';
import { updatePreferences, useI18n, usePreferences } from '@/lib/preferences-store';
import { ReportPostCard } from './ReportPostCard';
import styles from './FeedView.module.css';

interface FeedViewProps {
  initialData: FeedQueryResult;
  currentSort: FeedSortMode;
  currentCategory: string;
  currentRegion: string;
  currentStatus: string;
  currentQuery: string;
  lockedRegionSlug?: string;
  /** Server-side seed inclusion for this render (before limit). Default true. */
  includeSeed?: boolean;
  /** True when the URL already carries contoh/seed/includeSeed. */
  seedParamPresent?: boolean;
}

const SHORT_CATEGORY_LABELS: Record<CategorySlug, { id: string; en: string }> = {
  'jalan-trotoar': { id: 'Jalan', en: 'Roads' },
  'lampu-jalan': { id: 'Lampu', en: 'Lighting' },
  'drainase-banjir': { id: 'Drainase', en: 'Drainage' },
  sampah: { id: 'Sampah', en: 'Waste' },
  'air-bersih': { id: 'Air Bersih', en: 'Water' },
  transportasi: { id: 'Transportasi', en: 'Transit' },
  'ruang-publik': { id: 'Taman', en: 'Parks' },
  'layanan-publik': { id: 'Sekolah', en: 'Schools' },
  lainnya: { id: 'Lainnya', en: 'Other' },
};

const CATEGORY_DOT_CLASSES: Record<CategorySlug, string | undefined> = {
  'jalan-trotoar': styles.catJalan,
  'lampu-jalan': styles.catLampu,
  'drainase-banjir': styles.catDrainase,
  sampah: styles.catSampah,
  'air-bersih': styles.catAir,
  transportasi: styles.catTransportasi,
  'ruang-publik': styles.catRuangPublik,
  'layanan-publik': styles.catLayanan,
  lainnya: styles.catLainnya,
};

export function FeedView({
  initialData,
  currentSort,
  currentCategory,
  currentRegion,
  currentStatus,
  currentQuery,
  lockedRegionSlug,
  includeSeed = true,
  seedParamPresent = false,
}: FeedViewProps) {
  const router = useRouter();
  const prefs = usePreferences();
  const { locale, t } = useI18n();
  const isEn = locale === 'en';
  const [isPending, startTransition] = useTransition();

  const feedKey = `${currentSort}|${currentCategory}|${currentRegion}|${currentStatus}|${currentQuery}|${lockedRegionSlug ?? ''}|${includeSeed ? 'seed' : 'real'}`;
  const [pagination, setPagination] = useState<{
    key: string;
    items: ReportFeedItem[];
    hasMore: boolean;
  }>({
    key: feedKey,
    items: [],
    hasMore: initialData.hasMore,
  });
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const loadingMoreRef = useRef(false);

  // Hide-seed preference must reach the server BEFORE limit: mirror it into
  // the URL (`contoh=0`), then the server re-queries without seed. Runs only
  // on mismatch, so it cannot loop (after navigation both sides agree).
  // seedParamPresent is accepted for callers/diagnostics; preference wins.
  void seedParamPresent;
  useEffect(() => {
    if (prefs.showSeedInFeed === includeSeed) return;
    const params = new URLSearchParams(window.location.search);
    params.set('contoh', prefs.showSeedInFeed ? '1' : '0');
    startTransition(() => {
      router.replace(`${window.location.pathname}?${params.toString()}`, { scroll: false });
    });
  }, [includeSeed, prefs.showSeedInFeed, router]);

  const [filterOpen, setFilterOpen] = useState(false);
  const filterAnchorRef = useRef<HTMLDivElement>(null);
  const trendingRailRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!filterOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (filterAnchorRef.current && !filterAnchorRef.current.contains(event.target as Node)) {
        setFilterOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setFilterOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [filterOpen]);

  const extraItems = pagination.key === feedKey ? pagination.items : [];
  const hasMore = pagination.key === feedKey ? pagination.hasMore : initialData.hasMore;

  // Server already excluded seed before limit when includeSeed=false; this
  // filter is only a transition guard until the contoh=0 navigation lands.
  const combinedItems = [...initialData.items, ...extraItems].filter(
    (item) => prefs.showSeedInFeed || !item.isSeed,
  );

  const photoPosts = combinedItems.filter((item) => Boolean(item.primaryPhoto));
  const showTrendingCarousel =
    !lockedRegionSlug && !currentQuery && currentCategory === 'all' && photoPosts.length >= 3;
  const trendingItems = showTrendingCarousel ? photoPosts.slice(0, 4) : [];

  const pushFilterUrl = (overrides: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    const nextSort = overrides.sort ?? currentSort;
    const nextCat = overrides.kategori ?? currentCategory;
    const nextReg = lockedRegionSlug ? undefined : (overrides.daerah ?? currentRegion);
    const nextStatus = overrides.status ?? currentStatus;
    const nextQuery = overrides.q ?? currentQuery;

    if (nextSort && nextSort !== 'trending') params.set('sort', nextSort);
    if (nextCat && nextCat !== 'all') params.set('kategori', nextCat);
    if (nextReg && nextReg !== 'all') params.set('daerah', nextReg);
    if (nextStatus && nextStatus !== 'all') params.set('status', nextStatus);
    if (nextQuery) params.set('q', nextQuery);
    // Preserve server-side seed exclusion across every filter change.
    if (!includeSeed) params.set('contoh', '0');

    const basePath = lockedRegionSlug ? `/daerah/${lockedRegionSlug}` : '/';
    const qs = params.toString();
    const targetUrl = qs ? `${basePath}?${qs}` : basePath;
    startTransition(() => {
      router.push(targetUrl);
    });
  };

  const handleLoadMore = async () => {
    if (loadingMoreRef.current || !hasMore) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setLoadMoreError(false);
    try {
      // Offset counts raw server items (seed already excluded server-side),
      // never the client-filtered list, so pages cannot skip or repeat.
      const offset = Math.max(0, initialData.items.length + extraItems.length);
      const params = new URLSearchParams({
        sort: currentSort,
        kategori: currentCategory,
        daerah: lockedRegionSlug ?? currentRegion,
        status: currentStatus,
        q: currentQuery,
        offset: String(offset),
        limit: '15',
        // /api/reports honours contoh/seed/includeSeed aliases; send all three consistently.
        seed: includeSeed ? '1' : '0',
        includeSeed: includeSeed ? 'true' : 'false',
        contoh: includeSeed ? '1' : '0',
      });
      const res = await fetch(`/api/reports?${params.toString()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const next = (await res.json()) as FeedQueryResult;
      setPagination((prev) => {
        const base = prev.key === feedKey ? prev.items : [];
        const seen = new Set([...initialData.items, ...base].map((item) => item.id));
        const fresh = next.items.filter((item) => !seen.has(item.id));
        return { key: feedKey, items: [...base, ...fresh], hasMore: next.hasMore };
      });
    } catch {
      setLoadMoreError(true);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  };

  const getStatusLabel = (status: string): string => {
    if (status === 'all') return isEn ? 'All' : 'Semua';
    if (status === 'active') return isEn ? 'Active' : 'Aktif';
    if (status in t.status) return t.status[status as ReportStatus];
    return isEn ? 'All' : 'Semua';
  };

  const activeFilterCount =
    (currentCategory !== 'all' ? 1 : 0) +
    (currentStatus !== 'all' ? 1 : 0) +
    (!lockedRegionSlug && currentRegion !== 'all' ? 1 : 0);

  const selectedRegionOption = WEST_JAVA_REGIONS.find((region) => region.slug === currentRegion);
  const selectedCategoryLabel =
    currentCategory !== 'all' && currentCategory in SHORT_CATEGORY_LABELS
      ? SHORT_CATEGORY_LABELS[currentCategory as CategorySlug][locale]
      : null;

  const isCardDensity = prefs.density === 'card';
  const densityToggleLabel = isCardDensity
    ? `${t.settings.densityLabel}: ${t.feed.densityCard}`
    : `${t.settings.densityLabel}: ${t.feed.densityCompact}`;

  const sortOptions: readonly [FeedSortMode, string, string][] = [
    ['trending', t.feed.sortTrending, t.feed.sortTrending],
    ['terbaru', t.feed.sortNewest, t.feed.sortNewest],
    ['didukung', isEn ? 'Top' : 'Terbanyak', t.feed.sortSupported],
  ];

  const trendingHeadingLabel = isEn ? 'Trending in West Java' : 'Trending di Jawa Barat';

  return (
    <div className={styles.stack} aria-busy={isPending}>
      {showTrendingCarousel ? (
        <section className={styles.trendingSection} aria-label={trendingHeadingLabel}>
          <div className={styles.trendingHeader}>
            <h2 className={styles.trendingHeading}>
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={styles.trendingIcon}
                aria-hidden="true"
              >
                <path d="M12 2c.5 3.5-1.5 5.5-3 7.5C7.6 11.4 7 13 7 15a5 5 0 0 0 10 0c0-2.7-1.4-4.8-2.5-6.2-.4 1.6-1.4 2.5-2.5 2.7.8-2.6.8-5.9 0-9.5Z" />
              </svg>
              <span>{trendingHeadingLabel}</span>
            </h2>
            <div className={styles.trendingNavBtns}>
              <button
                type="button"
                className={styles.trendingNavBtn}
                aria-label={isEn ? 'Scroll left' : 'Geser ke kiri'}
                onClick={() =>
                  trendingRailRef.current?.scrollBy({ left: -240, behavior: 'smooth' })
                }
              >
                ‹
              </button>
              <button
                type="button"
                className={styles.trendingNavBtn}
                aria-label={isEn ? 'Scroll right' : 'Geser ke kanan'}
                onClick={() => trendingRailRef.current?.scrollBy({ left: 240, behavior: 'smooth' })}
              >
                ›
              </button>
            </div>
          </div>

          <div className={styles.trendingRail} ref={trendingRailRef}>
            {trendingItems.map((item) => {
              const photo = item.primaryPhoto;
              if (!photo) return null;
              return (
                <Link
                  key={item.id}
                  href={`/laporan/${item.id}`}
                  className={styles.trendingCard}
                  style={
                    photo.blurDataUrl
                      ? {
                          backgroundImage: `url(${photo.blurDataUrl})`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                        }
                      : undefined
                  }
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.thumbPath}
                    alt={item.title}
                    className={styles.trendingImg}
                    loading="eager"
                    decoding="async"
                  />
                  <span className={styles.trendingOverlay} aria-hidden="true" />
                  <div className={styles.trendingTopRow}>
                    <span className={styles.trendingRegionPill}>{item.regionDisplayName}</span>
                    <span className={`${styles.trendingVotePill} mono`}>
                      <span aria-hidden="true">▲</span>
                      <span>{item.voteCount}</span>
                    </span>
                  </div>
                  <p className={styles.trendingTitle}>{item.title}</p>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

      <div className={styles.chrome}>
        {/* Single Crisp Control Row: Sort Tabs + Unified Filter Dropdown + View Density */}
        <div
          className={styles.sortStrip}
          aria-label={isEn ? 'Sort and filter reports' : 'Urutkan dan saring laporan'}
        >
          <div className={styles.sortLeft}>
            <div className={styles.sortGroup} role="tablist" aria-label={isEn ? 'Sort' : 'Urutkan'}>
              {sortOptions.map(([mode, label, ariaLabel]) => (
                <button
                  key={mode}
                  type="button"
                  role="tab"
                  aria-selected={currentSort === mode}
                  aria-label={ariaLabel}
                  className={`${styles.sortPill} ${currentSort === mode ? styles.sortPillActive : ''}`}
                  onClick={() => pushFilterUrl({ sort: mode })}
                >
                  {label}
                </button>
              ))}
            </div>

            <span className={styles.stripDivider} aria-hidden="true" />

            <div className={styles.filterAnchor} ref={filterAnchorRef}>
              <button
                type="button"
                className={`${styles.filterTrigger} ${
                  activeFilterCount > 0 ? styles.filterTriggerActive : ''
                }`}
                aria-expanded={filterOpen}
                aria-haspopup="dialog"
                onClick={() => setFilterOpen((prev) => !prev)}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="14"
                  height="14"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M3 6h18M7 12h10M10 18h4" />
                </svg>
                <span>{isEn ? 'Filter' : 'Filter'}</span>
                {activeFilterCount > 0 ? (
                  <span className={`${styles.filterCountBadge} mono`}>{activeFilterCount}</span>
                ) : null}
                <svg
                  viewBox="0 0 24 24"
                  width="13"
                  height="13"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={`${styles.filterChevron} ${filterOpen ? styles.filterChevronOpen : ''}`}
                  aria-hidden="true"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>

              {filterOpen ? (
                <div
                  className={styles.filterPopover}
                  role="dialog"
                  aria-label={isEn ? 'Filter reports' : 'Saring laporan'}
                >
                  <div className={styles.filterSection}>
                    <span className={styles.filterSectionTitle}>Status</span>
                    <div className={styles.filterSegmented}>
                      {(['all', 'active', 'selesai'] as const).map((statusOption) => (
                        <button
                          key={statusOption}
                          type="button"
                          className={`${styles.filterSegBtn} ${
                            currentStatus === statusOption ? styles.filterSegBtnActive : ''
                          }`}
                          onClick={() => {
                            pushFilterUrl({ status: statusOption });
                          }}
                        >
                          {getStatusLabel(statusOption)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className={styles.filterSection}>
                    <span className={styles.filterSectionTitle}>{t.nav.categories}</span>
                    <div className={styles.filterCatGrid}>
                      <button
                        type="button"
                        className={`${styles.filterCatBtn} ${
                          currentCategory === 'all' ? styles.filterCatBtnActive : ''
                        }`}
                        onClick={() => {
                          pushFilterUrl({ kategori: 'all' });
                          setFilterOpen(false);
                        }}
                      >
                        {isEn ? 'All' : 'Semua'}
                      </button>
                      {FACILITY_CATEGORIES.map((cat) => {
                        const active = currentCategory === cat.slug;
                        return (
                          <button
                            key={cat.slug}
                            type="button"
                            className={`${styles.filterCatBtn} ${
                              active ? styles.filterCatBtnActive : ''
                            }`}
                            onClick={() => {
                              pushFilterUrl({ kategori: active ? 'all' : cat.slug });
                              setFilterOpen(false);
                            }}
                          >
                            <span
                              className={`${styles.chipDot} ${CATEGORY_DOT_CLASSES[cat.slug] ?? styles.catLainnya}`}
                              aria-hidden="true"
                            />
                            <span>{SHORT_CATEGORY_LABELS[cat.slug][locale]}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {!lockedRegionSlug ? (
                    <div className={styles.filterSection}>
                      <label htmlFor="feed-filter-region" className={styles.filterSectionTitle}>
                        {t.reportForm.fieldRegion}
                      </label>
                      <select
                        id="feed-filter-region"
                        className={styles.filterSelect}
                        value={currentRegion}
                        onChange={(event) => {
                          pushFilterUrl({ daerah: event.target.value });
                          setFilterOpen(false);
                        }}
                      >
                        <option value="all">{t.scopeBadge}</option>
                        {WEST_JAVA_REGIONS.map((reg) => (
                          <option key={reg.slug} value={reg.slug}>
                            {reg.displayName}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}

                  <div className={styles.filterFooter}>
                    <button
                      type="button"
                      className={styles.filterResetBtn}
                      disabled={activeFilterCount === 0}
                      onClick={() => {
                        pushFilterUrl({
                          kategori: 'all',
                          status: 'all',
                          ...(lockedRegionSlug ? {} : { daerah: 'all' }),
                        });
                        setFilterOpen(false);
                      }}
                    >
                      {t.feed.resetFilters}
                    </button>
                    <button
                      type="button"
                      className={styles.filterDoneBtn}
                      onClick={() => setFilterOpen(false)}
                    >
                      {isEn ? 'Done' : 'Selesai'}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          <div className={styles.sortRight}>
            <button
              type="button"
              className={styles.densityBtn}
              onClick={() =>
                updatePreferences({
                  density: isCardDensity ? 'compact' : 'card',
                })
              }
              aria-label={densityToggleLabel}
              title={densityToggleLabel}
              aria-pressed={!isCardDensity}
            >
              {isCardDensity ? (
                <svg
                  viewBox="0 0 24 24"
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="3" y="4" width="18" height="7" rx="2" />
                  <rect x="3" y="14" width="18" height="6" rx="2" />
                </svg>
              ) : (
                <svg
                  viewBox="0 0 24 24"
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              )}
            </button>
          </div>
        </div>

        {currentQuery || activeFilterCount > 0 ? (
          <div className={styles.queryChipRow}>
            {selectedCategoryLabel ? (
              <span className={styles.queryChip}>
                <span>{selectedCategoryLabel}</span>
                <button
                  type="button"
                  className={styles.clearQuery}
                  onClick={() => pushFilterUrl({ kategori: 'all' })}
                  aria-label={t.feed.resetFilters}
                >
                  ✕
                </button>
              </span>
            ) : null}
            {currentStatus !== 'all' ? (
              <span className={styles.queryChip}>
                <span>{getStatusLabel(currentStatus)}</span>
                <button
                  type="button"
                  className={styles.clearQuery}
                  onClick={() => pushFilterUrl({ status: 'all' })}
                  aria-label={t.feed.resetFilters}
                >
                  ✕
                </button>
              </span>
            ) : null}
            {!lockedRegionSlug && selectedRegionOption ? (
              <span className={styles.queryChip}>
                <span>{selectedRegionOption.displayName}</span>
                <button
                  type="button"
                  className={styles.clearQuery}
                  onClick={() => pushFilterUrl({ daerah: 'all' })}
                  aria-label={t.feed.resetFilters}
                >
                  ✕
                </button>
              </span>
            ) : null}
            {currentQuery ? (
              <span className={styles.queryChip}>
                <span>&ldquo;{currentQuery}&rdquo;</span>
                <button
                  type="button"
                  className={styles.clearQuery}
                  onClick={() => pushFilterUrl({ q: '' })}
                  aria-label={t.feed.resetFilters}
                >
                  ✕
                </button>
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      {isPending && combinedItems.length === 0 ? (
        <FeedListSkeleton count={4} />
      ) : combinedItems.length > 0 ? (
        <>
          <div className={`${styles.list} ${isPending ? styles.listPending : ''}`}>
            {combinedItems.map((report) => (
              <ReportPostCard
                key={report.id}
                report={report}
                density={prefs.density}
                hideRegionContext={Boolean(lockedRegionSlug)}
              />
            ))}
            {loadingMore ? (
              <div
                role="status"
                aria-label={isEn ? 'Loading more reports' : 'Memuat laporan lainnya'}
              >
                <FeedCardSkeleton />
                <FeedCardSkeleton />
              </div>
            ) : null}
          </div>

          {loadMoreError ? (
            <div className={styles.loadMoreError} role="alert">
              <span>{t.feed.loadMoreError}</span>
              <Button variant="secondary" onClick={handleLoadMore} disabled={loadingMore}>
                {t.errors.retry}
              </Button>
            </div>
          ) : null}

          {hasMore ? (
            <div className={styles.loadMoreRow}>
              <Button variant="secondary" onClick={handleLoadMore} disabled={loadingMore}>
                {loadingMore ? (isEn ? 'Loading...' : 'Memuat...') : t.feed.loadMore}
              </Button>
            </div>
          ) : null}
        </>
      ) : (
        <EmptyState
          title={t.feed.emptyTitle}
          description={
            currentQuery || activeFilterCount > 0
              ? t.feed.emptyComboDescription
              : t.feed.emptyDescription
          }
          action={
            <div className={styles.emptyActions}>
              <Button
                variant="secondary"
                onClick={() =>
                  pushFilterUrl({
                    sort: 'trending',
                    kategori: 'all',
                    daerah: lockedRegionSlug ?? 'all',
                    status: 'all',
                    q: '',
                  })
                }
              >
                {t.feed.resetFilters}
              </Button>
              <Link href="/lapor" className={styles.ctaLink}>
                {t.nav.createReportCta}
              </Link>
            </div>
          }
        />
      )}
    </div>
  );
}
