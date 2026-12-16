'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button, EmptyState } from '@/components/ui/Primitives';
import type { FeedQueryResult, FeedSortMode, ReportFeedItem } from '@/features/reports/types';
import { FACILITY_CATEGORIES, WEST_JAVA_REGIONS } from '@/lib/constants';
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
  const { t } = useI18n();

  const [extraItems, setExtraItems] = useState<ReportFeedItem[]>([]);
  const [hasMore, setHasMore] = useState(initialData.hasMore);
  const [loadingMore, setLoadingMore] = useState(false);

  const combinedItems = [...initialData.items, ...extraItems].filter(
    (item) => prefs.showSeedInFeed || !item.isSeed,
  );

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
    setExtraItems([]);
    router.push(qs ? `${basePath}?${qs}` : basePath);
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
        setExtraItems((prev) => [...prev, ...next.items]);
        setHasMore(next.hasMore);
      }
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div className={styles.stack}>
      <section className={styles.toolbar} aria-label="Filter dan sortir laporan">
        <div className={styles.topRow}>
          <div className={styles.sortTabs} role="tablist" aria-label="Urutkan">
            {(
              [
                ['trending', t.feed.sortTrending],
                ['terbaru', t.feed.sortNewest],
                ['didukung', t.feed.sortSupported],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={currentSort === mode}
                className={`${styles.sortBtn} ${currentSort === mode ? styles.sortBtnActive : ''}`}
                onClick={() => pushFilterUrl({ sort: mode })}
              >
                {label}
              </button>
            ))}
          </div>

          <div className={styles.rightTools}>
            <button
              type="button"
              className={styles.toolPill}
              onClick={() =>
                updatePreferences({
                  density: prefs.density === 'card' ? 'compact' : 'card',
                })
              }
            >
              {prefs.density === 'card' ? t.feed.densityCard : t.feed.densityCompact}
            </button>
            <button
              type="button"
              className={styles.toolPill}
              onClick={() => updatePreferences({ showSeedInFeed: !prefs.showSeedInFeed })}
            >
              {prefs.showSeedInFeed ? t.feed.hideSeed : t.feed.includeSeed}
            </button>
          </div>
        </div>

        <div className={styles.filterRow}>
          {!lockedRegionSlug ? (
            <select
              className={styles.select}
              value={currentRegion}
              onChange={(event) => pushFilterUrl({ daerah: event.target.value })}
              aria-label={t.reportForm.fieldRegion}
            >
              <option value="all">{t.scopeBadge}</option>
              {WEST_JAVA_REGIONS.map((region) => (
                <option key={region.slug} value={region.slug}>
                  {region.displayName}
                </option>
              ))}
            </select>
          ) : null}

          <select
            className={styles.select}
            value={currentCategory}
            onChange={(event) => pushFilterUrl({ kategori: event.target.value })}
            aria-label={t.reportForm.fieldCategory}
          >
            <option value="all">{t.nav.categories}</option>
            {FACILITY_CATEGORIES.map((cat) => (
              <option key={cat.slug} value={cat.slug}>
                {t.categories[cat.slug]}
              </option>
            ))}
          </select>

          <select
            className={styles.select}
            value={currentStatus}
            onChange={(event) => pushFilterUrl({ status: event.target.value })}
            aria-label="Filter status"
          >
            <option value="all">{t.feed.statusAll}</option>
            <option value="active">{t.feed.statusActive}</option>
            <option value="baru">{t.status.baru}</option>
            <option value="terverifikasi">{t.status.terverifikasi}</option>
            <option value="ditangani">{t.status.ditangani}</option>
            <option value="selesai">{t.status.selesai}</option>
          </select>

          <span className={`${styles.resultCount} mono`}>
            {t.feed.resultsCount(combinedItems.length)}
          </span>
        </div>

        {currentQuery ? (
          <div className={styles.queryChipRow}>
            <span className={styles.queryLabel}>
              Pencarian: <strong>&ldquo;{currentQuery}&rdquo;</strong>
            </span>
            <button
              type="button"
              className={styles.clearQuery}
              onClick={() => pushFilterUrl({ q: '' })}
            >
              ✕
            </button>
          </div>
        ) : null}
      </section>

      {combinedItems.length > 0 ? (
        <>
          <div className={styles.list}>
            {combinedItems.map((report) => (
              <ReportPostCard key={report.id} report={report} density={prefs.density} />
            ))}
          </div>

          {hasMore ? (
            <div className={styles.loadMoreRow}>
              <Button variant="secondary" onClick={handleLoadMore} disabled={loadingMore}>
                {loadingMore ? '...' : t.feed.loadMore}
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
