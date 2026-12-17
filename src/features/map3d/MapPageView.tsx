'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { SeedBadge } from '@/components/ui/Primitives';
import { SectionErrorBoundary } from '@/components/ui/SectionErrorBoundary';
import type { RegionStatsItem } from '@/features/reports/types';
import { formatHonestResolution } from '@/lib/format';
import { useI18n } from '@/lib/preferences-store';
import { WestJavaTileMap3D } from './WestJavaTileMap3D';
import styles from './MapPageView.module.css';

export interface MapPageViewProps {
  realRegions: RegionStatsItem[];
  withSeedRegions: RegionStatsItem[];
  realTotal: number;
}

export function MapPageView({ realRegions, withSeedRegions, realTotal }: MapPageViewProps) {
  const { locale, t } = useI18n();
  // Default to seed preview when no real reports exist yet so the 3D relief map is immediately vivid
  const [includeSeed, setIncludeSeed] = useState(realTotal === 0);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);

  const activeRegions = includeSeed ? withSeedRegions : realRegions;

  const rankedRegions = useMemo(
    () =>
      [...activeRegions].sort((a, b) => {
        if (b.activeReports !== a.activeReports) return b.activeReports - a.activeReports;
        if (b.totalReports !== a.totalReports) return b.totalReports - a.totalReports;
        return a.regionDisplayName.localeCompare(b.regionDisplayName);
      }),
    [activeRegions],
  );

  const maxActive = useMemo(
    () => Math.max(1, ...activeRegions.map((r) => r.activeReports)),
    [activeRegions],
  );

  const regionsWithDataCount = useMemo(
    () => activeRegions.filter((r) => r.totalReports > 0).length,
    [activeRegions],
  );

  return (
    <div className={styles.stack}>
      <header className={styles.headerRow}>
        <div className={styles.titleBlock}>
          <div className={styles.titleGroup}>
            <h1 className={styles.title}>{t.map.pageTitle}</h1>
            {includeSeed ? <SeedBadge label={t.feed.seedBadge} /> : null}
          </div>
          <p className={styles.subtitle}>{t.map.pageSubtitle}</p>
        </div>

        <div className={styles.segmented} role="group" aria-label={t.map.includeSeedToggle}>
          <button
            type="button"
            className={`${styles.segBtn} ${!includeSeed ? styles.segBtnActive : ''}`}
            aria-pressed={!includeSeed}
            onClick={() => setIncludeSeed(false)}
          >
            {locale === 'en' ? 'Real data' : 'Data nyata'}
          </button>
          <button
            type="button"
            className={`${styles.segBtn} ${includeSeed ? styles.segBtnActive : ''}`}
            aria-pressed={includeSeed}
            onClick={() => setIncludeSeed(true)}
          >
            {locale === 'en' ? '+ Examples' : '+ Contoh'}
          </button>
        </div>
      </header>

      <SectionErrorBoundary
        title={t.errors.genericTitle}
        description={t.errors.genericBody}
        retryLabel={t.errors.retry}
      >
        <WestJavaTileMap3D regions={activeRegions} variant="full" activeRegionSlug={selectedSlug} />
      </SectionErrorBoundary>

      <section className={styles.rankSection} aria-label={t.nav.allRegions}>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionHeading}>
            {locale === 'en' ? '27 West Java Regions' : '27 Kabupaten & Kota'}
          </h2>
          <span className={`${styles.coverageMeta} mono`}>
            {regionsWithDataCount}/27 {locale === 'en' ? 'with reports' : 'berlaporan'}
          </span>
        </div>

        <ol className={styles.rankList}>
          {rankedRegions.map((reg, idx) => {
            const isEmpty = reg.totalReports === 0;
            const isResolvedOnly = !isEmpty && reg.activeReports === 0;
            const isSelected = selectedSlug === reg.regionSlug;
            const barWidth = isEmpty
              ? 0
              : isResolvedOnly
                ? 100
                : Math.max(10, Math.round((reg.activeReports / maxActive) * 100));

            return (
              <li key={reg.regionSlug} className={styles.rankItem}>
                <Link
                  href={`/daerah/${reg.regionSlug}`}
                  className={`${styles.rankRow} ${isEmpty ? styles.rankRowEmpty : ''} ${
                    isSelected ? styles.rankRowSelected : ''
                  }`}
                  onMouseEnter={() => setSelectedSlug(reg.regionSlug)}
                  onMouseLeave={() => setSelectedSlug(null)}
                  onFocus={() => setSelectedSlug(reg.regionSlug)}
                  onBlur={() => setSelectedSlug(null)}
                >
                  <span className={`${styles.rankIndex} mono`}>
                    {String(idx + 1).padStart(2, '0')}
                  </span>

                  <div className={styles.rankInfo}>
                    <span className={styles.rankName}>{reg.regionDisplayName}</span>
                    {!isEmpty && reg.dominantCategoryName ? (
                      <span className={styles.rankCat}>{reg.dominantCategoryName}</span>
                    ) : null}
                  </div>

                  <div className={styles.barTrack} aria-hidden="true">
                    {!isEmpty ? (
                      <div
                        className={`${styles.barFill} ${
                          isResolvedOnly
                            ? styles.barResolved
                            : reg.normalizedUrgency >= 0.65
                              ? styles.barHigh
                              : reg.normalizedUrgency >= 0.3
                                ? styles.barCoral
                                : styles.barMedium
                        }`}
                        style={{ width: `${barWidth}%` }}
                      />
                    ) : null}
                  </div>

                  <div className={styles.rankNumbers}>
                    {isEmpty ? (
                      <span className={`${styles.numMuted} mono`}>{t.map.noDataLabel}</span>
                    ) : (
                      <>
                        <span
                          className={`${isResolvedOnly ? styles.numResolved : styles.numActive} mono`}
                        >
                          {reg.activeReports} {locale === 'en' ? 'active' : 'aktif'}
                        </span>
                        <span className={`${styles.numSub} mono`}>
                          {formatHonestResolution(reg.resolvedReports, reg.totalReports, locale)}
                        </span>
                      </>
                    )}
                  </div>
                </Link>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
