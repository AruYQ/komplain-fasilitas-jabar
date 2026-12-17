'use client';

import Link from 'next/link';
import { RegionRatingCard } from '@/features/regions/RegionRatingCard';
import type { RegionRatingSummary, RegionStatsItem } from '@/features/reports/types';
import { useDummyUser } from '@/lib/dummy-auth';
import { togglePinnedRegion, useI18n, usePreferences } from '@/lib/preferences-store';
import { pushToast } from '@/lib/toast-store';
import styles from './RegionalHeader.module.css';

interface RegionalHeaderProps {
  region: RegionStatsItem;
  initialRating: RegionRatingSummary;
}

function getRegionMonogram(name: string): string {
  const cleaned = name.replace(/^(kab\.|kota)\s+/i, '').trim();
  const [first, second] = cleaned.split(/\s+/).filter(Boolean);
  if (first && second) {
    return `${first.charAt(0)}${second.charAt(0)}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function RegionalHeader({ region, initialRating }: RegionalHeaderProps) {
  const user = useDummyUser();
  const prefs = usePreferences();
  const { locale, t } = useI18n();

  const isPinned = prefs.pinnedRegions.includes(region.regionSlug);
  const monogram = getRegionMonogram(region.regionName || region.regionDisplayName);
  const followLabel = isPinned ? t.feed.joinedRegion : t.feed.joinRegion;
  const createCtaLabel = locale === 'en' ? '+ Report' : '+ Lapor';
  const activeWord = locale === 'en' ? 'Active' : 'Aktif';
  const resolvedWord = locale === 'en' ? 'Resolved' : 'Selesai';
  const dominantLabel = region.dominantCategorySlug
    ? t.categories[region.dominantCategorySlug]
    : (region.dominantCategoryName ?? t.map.noDataLabel);

  return (
    <div className={styles.wrapper}>
      {/* Unified Symmetrical Regional Identity Card */}
      <header className={styles.communityCard}>
        <div className={styles.coverBand} aria-hidden="true" />

        <div className={styles.cardBody}>
          <div className={styles.topRow}>
            <span className={`${styles.emblem} mono`} aria-hidden="true">
              {monogram}
            </span>

            <div className={styles.actions}>
              <Link href={`/lapor?daerah=${region.regionSlug}`} className={styles.laporPill}>
                {createCtaLabel}
              </Link>

              <button
                type="button"
                className={`${styles.followPill} ${isPinned ? styles.followPillActive : ''}`}
                aria-pressed={isPinned}
                onClick={() => {
                  if (!user) {
                    pushToast(
                      locale === 'en'
                        ? 'Sign in first to follow this region.'
                        : 'Masuk terlebih dahulu untuk mengikuti wilayah ini.',
                      'accent',
                    );
                    window.dispatchEvent(new Event('kfj-open-auth'));
                    return;
                  }
                  const added = togglePinnedRegion(region.regionSlug);
                  pushToast(
                    added
                      ? locale === 'en'
                        ? `${region.regionDisplayName} added to your sidebar.`
                        : `${region.regionDisplayName} diikuti di sidebar.`
                      : locale === 'en'
                        ? `${region.regionDisplayName} removed from your sidebar.`
                        : `${region.regionDisplayName} berhenti diikuti.`,
                  );
                }}
              >
                {isPinned ? (
                  <svg
                    viewBox="0 0 24 24"
                    width="14"
                    height="14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                ) : null}
                <span>{followLabel}</span>
              </button>
            </div>
          </div>

          <div className={styles.titleBlock}>
            <h1 className={styles.title}>j/{region.regionDisplayName}</h1>
            <p className={styles.subtitle}>
              {locale === 'en'
                ? 'Public facility reports and citizen feedback for this region.'
                : 'Laporan fasilitas publik dan umpan balik warga di wilayah ini.'}
            </p>
          </div>
        </div>

        <div className={styles.metricsFooter}>
          <div className={styles.metricCell}>
            <strong className={`${styles.metricValue} mono`}>{region.activeReports}</strong>
            <span className={styles.metricLabel}>{activeWord}</span>
          </div>
          <div className={styles.metricCell}>
            <strong className={`${styles.metricValue} mono`}>{region.resolvedReports}</strong>
            <span className={styles.metricLabel}>{resolvedWord}</span>
          </div>
          <div className={styles.metricCell}>
            <strong className={styles.metricText}>
              {region.totalReports === 0 ? t.map.noDataLabel : dominantLabel}
            </strong>
            <span className={styles.metricLabel}>
              {locale === 'en' ? 'Top Issue' : 'Isu Utama'}
            </span>
          </div>
        </div>
      </header>

      <RegionRatingCard
        regionSlug={region.regionSlug}
        regionDisplayName={region.regionDisplayName}
        initialRating={initialRating}
      />
    </div>
  );
}
