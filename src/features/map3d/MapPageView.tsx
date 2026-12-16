'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Card, SeedBadge } from '@/components/ui/Primitives';
import { SectionErrorBoundary } from '@/components/ui/SectionErrorBoundary';
import type { RegionStatsItem } from '@/features/reports/types';
import { formatHonestResolution } from '@/lib/format';
import { useI18n } from '@/lib/preferences-store';
import { WestJavaTileMap3D } from './WestJavaTileMap3D';
import styles from './MapPageView.module.css';

interface MapPageViewProps {
  realRegions: RegionStatsItem[];
  withSeedRegions: RegionStatsItem[];
  realTotal: number;
}

export function MapPageView({ realRegions, withSeedRegions, realTotal }: MapPageViewProps) {
  const { locale, t } = useI18n();
  // Default to real data when real reports exist; allow explicit toggle for demo preview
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

  return (
    <div className={styles.stack}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>{t.map.pageTitle}</h1>
          {includeSeed ? <SeedBadge label={t.feed.seedBadge} /> : null}
        </div>
        <p className={styles.subtitle}>{t.map.pageSubtitle}</p>

        <label className={styles.seedToggle}>
          <input
            type="checkbox"
            checked={includeSeed}
            onChange={(event) => setIncludeSeed(event.target.checked)}
          />
          <span>{t.map.includeSeedToggle}</span>
        </label>
      </header>

      <SectionErrorBoundary
        title={t.errors.genericTitle}
        description={t.errors.genericBody}
        retryLabel={t.errors.retry}
      >
        <Card className={styles.mapCard}>
          <WestJavaTileMap3D
            regions={activeRegions}
            variant="full"
            activeRegionSlug={selectedSlug}
          />
        </Card>
      </SectionErrorBoundary>

      <Card className={styles.rankCard}>
        <div className={styles.rankHeader}>
          <div>
            <h2 className={styles.sectionTitle}>{t.map.rankingTitle}</h2>
            <p className={styles.rankHint}>{t.map.rankingHint}</p>
          </div>
          <span className={`${styles.countBadge} mono`}>27 / 27</span>
        </div>

        <div className={styles.rankGrid}>
          {rankedRegions.map((reg) => {
            const isEmpty = reg.totalReports === 0;
            return (
              <Link
                key={reg.regionSlug}
                href={`/daerah/${reg.regionSlug}`}
                className={`${styles.rankRow} ${isEmpty ? styles.rankRowEmpty : ''}`}
                onMouseEnter={() => setSelectedSlug(reg.regionSlug)}
                onMouseLeave={() => setSelectedSlug(null)}
                onFocus={() => setSelectedSlug(reg.regionSlug)}
                onBlur={() => setSelectedSlug(null)}
              >
                <div className={styles.rankMain}>
                  <span className={styles.rankName}>{reg.regionDisplayName}</span>
                  <span className={`${styles.rankCat} mono`}>
                    {isEmpty ? t.map.noDataLabel : (reg.dominantCategoryName ?? t.map.noDataLabel)}
                  </span>
                </div>
                <div className={styles.rankNumbers}>
                  <span className={`${isEmpty ? styles.numMuted : styles.numActive} mono`}>
                    {isEmpty ? t.map.noDataLabel : `${reg.activeReports} aktif`}
                  </span>
                  {!isEmpty ? (
                    <span className={`${styles.numSub} mono`}>
                      {formatHonestResolution(reg.resolvedReports, reg.totalReports, locale)}
                    </span>
                  ) : null}
                </div>
              </Link>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
