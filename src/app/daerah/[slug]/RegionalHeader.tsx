'use client';

import Link from 'next/link';
import type { RegionStatsItem } from '@/features/reports/types';
import { togglePinnedRegion, useI18n, usePreferences } from '@/lib/preferences-store';
import { pushToast } from '@/lib/toast-store';
import styles from './RegionalHeader.module.css';

function getRegionMonogram(name: string): string {
  const cleaned = name.replace(/^(kab\.|kota)\s+/i, '').trim();
  const [first, second] = cleaned.split(/\s+/).filter(Boolean);
  if (first && second) {
    return `${first.charAt(0)}${second.charAt(0)}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function RegionalHeader({ region }: { region: RegionStatsItem }) {
  const prefs = usePreferences();
  const { locale, t } = useI18n();
  const isPinned = prefs.pinnedRegions.includes(region.regionSlug);
  const monogram = getRegionMonogram(region.regionName || region.regionDisplayName);

  const followLabel = isPinned
    ? locale === 'en'
      ? 'Following'
      : 'Diikuti'
    : locale === 'en'
      ? 'Follow'
      : 'Ikuti';

  const activeWord = locale === 'en' ? 'active' : 'aktif';
  const resolvedWord = locale === 'en' ? 'resolved' : 'selesai';
  const dominantLabel = region.dominantCategorySlug
    ? t.categories[region.dominantCategorySlug]
    : (region.dominantCategoryName ?? t.map.noDataLabel);

  return (
    <header className={styles.header}>
      <div className={styles.topRow}>
        <div className={styles.identity}>
          <span className={styles.emblem} aria-hidden="true">
            {monogram}
          </span>
          <h1 className={styles.title}>{region.regionDisplayName}</h1>
        </div>

        <div className={styles.actions}>
          <button
            type="button"
            className={`${styles.followPill} ${isPinned ? styles.followPillActive : ''}`}
            aria-pressed={isPinned}
            onClick={() => {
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

          <Link href={`/lapor?daerah=${region.regionSlug}`} className={styles.laporPill}>
            + {t.nav.report}
          </Link>
        </div>
      </div>

      <p className={styles.metricLine}>
        <span>
          <strong className={`${styles.metricNum} mono`}>{region.activeReports}</strong>{' '}
          {activeWord}
        </span>
        <span className={styles.dot} aria-hidden="true">
          ·
        </span>
        <span>
          <strong className={`${styles.metricNum} mono`}>{region.resolvedReports}</strong>{' '}
          {resolvedWord}
        </span>
        <span className={styles.dot} aria-hidden="true">
          ·
        </span>
        <span className={region.totalReports === 0 ? styles.noData : styles.category}>
          {region.totalReports === 0 ? t.map.noDataLabel : dominantLabel}
        </span>
      </p>
    </header>
  );
}
