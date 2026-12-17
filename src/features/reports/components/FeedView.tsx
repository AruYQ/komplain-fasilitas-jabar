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

const STATUS_CYCLE = ['all', 'active', 'selesai'] as const;

function getNextStatus(current: string): string {
  const index = STATUS_CYCLE.indexOf(current as (typeof STATUS_CYCLE)[number]);
  if (index === -1) return 'all';
  return STATUS_CYCLE[(index + 1) % STATUS_CYCLE.length] ?? 'all';
}

export function FeedView({
  initialData,
  currentSort,
  currentCategory,
  currentRegion,
  currentStatus,
  currentQuery,
  lockedRegionSlug,
}: FeedViewProps) {
  const router = useRouter();
  const prefs = usePreferences();
  const { locale, t } = useI18n();
  const [isPending, startTransition] = useTransition();

  const feedKey = `${currentSort}|${currentCategory}|${currentRegion}|${currentStatus}|${currentQuery}|${lockedRegionSlug ?? ''}`;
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

  const [regionMenuOpen, setRegionMenuOpen] = useState(false);
  const [regionSearch, setRegionSearch] = useState('');
  const regionMenuRef = useRef<HTMLDivElement>(null);
  const trendingRailRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!regionMenuOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (regionMenuRef.current && !regionMenuRef.current.contains(event.target as Node)) {
        setRegionMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setRegionMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [regionMenuOpen]);

  const extraItems = pagination.key === feedKey ? pagination.items : [];
  const hasMore = pagination.key === feedKey ? pagination.hasMore : initialData.hasMore;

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

    const basePath = lockedRegionSlug ? `/daerah/${lockedRegionSlug}` : '/';
    const qs = params.toString();
    const targetUrl = qs ? `${basePath}?${qs}` : basePath;
    startTransition(() => {
      router.push(targetUrl);
    });
  };

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams({
        sort: currentSort,
        kategori: currentCategory,
        daerah: lockedRegionSlug ?? currentRegion,
        status: currentStatus,
        q: currentQuery,
        offset: String(initialData.items.length + extraItems.length),
        limit: '15',
      });
      const res = await fetch(`/api/reports?${params.toString()}`);
      if (res.ok) {
        const next = (await res.json()) as FeedQueryResult;
        setPagination((prev) => ({
          key: feedKey,
          items: prev.key === feedKey ? [...prev.items, ...next.items] : next.items,
          hasMore: next.hasMore,
        }));
      }
    } finally {
      setLoadingMore(false);
    }
  };

  const getStatusLabel = (status: string): string => {
    if (status === 'all') return locale === 'en' ? 'All' : 'Semua';
    if (status === 'active') return locale === 'en' ? 'Active' : 'Aktif';
    if (status in t.status) return t.status[status as ReportStatus];
    return locale === 'en' ? 'All' : 'Semua';
  };

  const selectedRegionOption = WEST_JAVA_REGIONS.find((region) => region.slug === currentRegion);
  const filteredRegions = regionSearch.trim()
    ? WEST_JAVA_REGIONS.filter((region) =>
        region.displayName.toLowerCase().includes(regionSearch.trim().toLowerCase()),
      )
    : WEST_JAVA_REGIONS;

  const isCardDensity = prefs.density === 'card';
  const densityToggleLabel = isCardDensity
    ? `${t.settings.densityLabel}: ${t.feed.densityCard}`
    : `${t.settings.densityLabel}: ${t.feed.densityCompact}`;

  const sortOptions: readonly [FeedSortMode, string, string][] = [
    ['trending', t.feed.sortTrending, t.feed.sortTrending],
    ['terbaru', t.feed.sortNewest, t.feed.sortNewest],
    ['didukung', locale === 'en' ? 'Top' : 'Terbanyak', t.feed.sortSupported],
  ];

  const statusDotClass =
    currentStatus === 'selesai'
      ? styles.statusDotResolved
      : currentStatus === 'all'
        ? styles.statusDotAll
        : styles.statusDotActive;

  const trendingHeadingLabel = locale === 'en' ? 'Trending in West Java' : 'Trending di Jawa Barat';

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
                aria-label={locale === 'en' ? 'Scroll left' : 'Geser ke kiri'}
                onClick={() =>
                  trendingRailRef.current?.scrollBy({ left: -240, behavior: 'smooth' })
                }
              >
                ‹
              </button>
              <button
                type="button"
                className={styles.trendingNavBtn}
                aria-label={locale === 'en' ? 'Scroll right' : 'Geser ke kanan'}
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
        {/* YouTube-style horizontal scrollable Category Chip Rail */}
        <div className={styles.chipRail} role="group" aria-label={t.nav.categories}>
          <button
            type="button"
            className={`${styles.chip} ${currentCategory === 'all' ? styles.chipActive : ''}`}
            aria-pressed={currentCategory === 'all'}
            onClick={() => pushFilterUrl({ kategori: 'all' })}
          >
            {locale === 'en' ? 'All' : 'Semua'}
          </button>
          {FACILITY_CATEGORIES.map((cat) => {
            const active = currentCategory === cat.slug;
            return (
              <button
                key={cat.slug}
                type="button"
                className={`${styles.chip} ${active ? styles.chipActive : ''}`}
                aria-pressed={active}
                title={t.categories[cat.slug]}
                onClick={() => pushFilterUrl({ kategori: active ? 'all' : cat.slug })}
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

        {/* Clean borderless Shreddit inline sort & quick controls strip */}
        <div className={styles.sortStrip} aria-label="Urutkan dan saring laporan">
          <div className={styles.sortLeft}>
            <div className={styles.sortGroup} role="tablist" aria-label="Urutkan">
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

            <button
              type="button"
              className={`${styles.statusPill} ${currentStatus !== 'all' ? styles.statusPillFiltered : ''}`}
              onClick={() => pushFilterUrl({ status: getNextStatus(currentStatus) })}
              aria-label={`Status: ${getStatusLabel(currentStatus)}`}
              title={
                locale === 'en'
                  ? 'Click to cycle status: All / Active / Resolved'
                  : 'Klik untuk ganti status: Semua / Aktif / Selesai'
              }
            >
              <span className={`${styles.statusDot} ${statusDotClass}`} aria-hidden="true" />
              <span>{getStatusLabel(currentStatus)}</span>
            </button>
          </div>

          <div className={styles.sortRight}>
            {!lockedRegionSlug ? (
              <div className={`${styles.regionPicker} ${styles.mobileOnly}`} ref={regionMenuRef}>
                <button
                  type="button"
                  className={`${styles.regionChip} ${currentRegion !== 'all' ? styles.regionChipActive : ''}`}
                  aria-expanded={regionMenuOpen}
                  aria-haspopup="listbox"
                  onClick={() => setRegionMenuOpen((prev) => !prev)}
                >
                  <span className={styles.regionChipText}>
                    {selectedRegionOption
                      ? selectedRegionOption.displayName
                      : locale === 'en'
                        ? 'Region'
                        : 'Daerah'}
                  </span>
                  <svg
                    viewBox="0 0 24 24"
                    width="13"
                    height="13"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>

                {regionMenuOpen ? (
                  <div
                    className={styles.regionPopover}
                    role="dialog"
                    aria-label={t.reportForm.fieldRegion}
                  >
                    <input
                      type="search"
                      value={regionSearch}
                      onChange={(event) => setRegionSearch(event.target.value)}
                      placeholder={t.nav.filterRegionsPlaceholder}
                      className={styles.regionSearchInput}
                      aria-label={t.nav.filterRegionsPlaceholder}
                    />
                    <div className={styles.regionOptionList} role="listbox">
                      <button
                        type="button"
                        role="option"
                        aria-selected={currentRegion === 'all'}
                        className={`${styles.regionOption} ${currentRegion === 'all' ? styles.regionOptionActive : ''}`}
                        onClick={() => {
                          setRegionMenuOpen(false);
                          setRegionSearch('');
                          pushFilterUrl({ daerah: 'all' });
                        }}
                      >
                        {t.scopeBadge}
                      </button>
                      {filteredRegions.map((region) => {
                        const isSelected = currentRegion === region.slug;
                        return (
                          <button
                            key={region.slug}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            className={`${styles.regionOption} ${isSelected ? styles.regionOptionActive : ''}`}
                            onClick={() => {
                              setRegionMenuOpen(false);
                              setRegionSearch('');
                              pushFilterUrl({ daerah: region.slug });
                            }}
                          >
                            {region.displayName}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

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

        {currentQuery ? (
          <div className={styles.queryChipRow}>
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
          </div>
        ) : null}
      </div>

      {isPending ? (
        <FeedListSkeleton count={4} />
      ) : combinedItems.length > 0 ? (
        <>
          <div className={styles.list}>
            {combinedItems.map((report) => (
              <ReportPostCard key={report.id} report={report} density={prefs.density} />
            ))}
            {loadingMore ? (
              <div
                role="status"
                aria-label={locale === 'en' ? 'Loading more reports' : 'Memuat laporan lainnya'}
              >
                <FeedCardSkeleton />
                <FeedCardSkeleton />
              </div>
            ) : null}
          </div>

          {hasMore ? (
            <div className={styles.loadMoreRow}>
              <Button variant="secondary" onClick={handleLoadMore} disabled={loadingMore}>
                {loadingMore ? (locale === 'en' ? 'Loading...' : 'Memuat...') : t.feed.loadMore}
              </Button>
            </div>
          ) : null}
        </>
      ) : (
        <EmptyState
          title={t.feed.emptyTitle}
          description={t.feed.emptyDescription}
          action={
            <div className={styles.emptyActions}>
              <Button
                variant="secondary"
                onClick={() =>
                  pushFilterUrl({
                    sort: 'trending',
                    kategori: 'all',
                    daerah: 'all',
                    status: 'all',
                    q: '',
                  })
                }
              >
                {t.feed.resetFilters}
              </Button>
              <Link
                href={lockedRegionSlug ? `/lapor?daerah=${lockedRegionSlug}` : '/lapor'}
                className={styles.ctaLink}
              >
                + {t.nav.createReportCta}
              </Link>
            </div>
          }
        />
      )}
    </div>
  );
}
