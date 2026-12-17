'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { RegionRatingCard } from '@/features/regions/RegionRatingCard';
import type { RegionRatingSummary, RegionStatsItem } from '@/features/reports/types';
import { WEST_JAVA_REGIONS } from '@/lib/constants';
import { getCurrentAuthUserId, useDummyUser } from '@/lib/dummy-auth';
import { toggleFollowedRegion, useFollowedRegions } from '@/lib/followed-regions-store';
import { updatePreferences, useI18n, usePreferences } from '@/lib/preferences-store';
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
  const followed = useFollowedRegions(user?.id);
  const { locale, t } = useI18n();

  // "Mengikuti" reflects the server notification subscription for this
  // account, not the local sidebar pin (Bandung/Bekasi are pinned by
  // default without any subscription).
  const isPinned = followed.isFollowing(region.regionSlug);
  const followBusy = Boolean(user) && followed.status === 'loading';
  // Spam-click guard: one toggle in flight at a time, so rapid clicks
  // cannot queue follow/unfollow flips with an arbitrary end state.
  const [togglePending, setTogglePending] = useState(false);
  const togglePendingRef = useRef(false);
  const monogram = getRegionMonogram(region.regionName || region.regionDisplayName);
  const followLabel = isPinned ? t.feed.joinedRegion : t.feed.joinRegion;
  // This header is the unfollow path (feed cards hide the button once
  // followed), so name the click action explicitly, not just the state.
  const followActionLabel = isPinned
    ? locale === 'en'
      ? `Stop following ${region.regionDisplayName}`
      : `Berhenti mengikuti ${region.regionDisplayName}`
    : `${t.feed.joinRegion} ${region.regionDisplayName}`;
  const isKnownRegion = WEST_JAVA_REGIONS.some((r) => r.slug === region.regionSlug);
  const createCtaLabel = locale === 'en' ? '+ Report' : '+ Lapor';
  const activeWord = locale === 'en' ? 'Active' : 'Aktif';
  const resolvedWord = locale === 'en' ? 'Resolved' : 'Selesai';
  const dominantLabel = region.dominantCategorySlug
    ? t.categories[region.dominantCategorySlug]
    : (region.dominantCategoryName ?? t.map.noDataLabel);

  if (!isKnownRegion) {
    return (
      <div className={styles.wrapper}>
        <header className={styles.communityCard}>
          <div className={styles.cardBody}>
            <div className={styles.titleBlock}>
              <h1 className={styles.title}>{t.search.invalidRegion}</h1>
              <p className={styles.subtitle} style={{ overflowWrap: 'anywhere' }}>
                j/{region.regionSlug}
              </p>
            </div>
          </div>
        </header>
      </div>
    );
  }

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

              {followBusy ? (
                // Geometry-matched placeholder while the follow state is
                // unknown: never flash "Ikuti Wilayah" for a region the
                // account may already follow.
                <span className={styles.followPillPlaceholder} aria-hidden="true" />
              ) : (
                <button
                  type="button"
                  className={`${styles.followPill} ${isPinned ? styles.followPillActive : ''}`}
                  aria-pressed={isPinned}
                  aria-label={followActionLabel}
                  title={followActionLabel}
                  aria-busy={togglePending}
                  disabled={togglePending}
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
                    if (togglePendingRef.current) return;
                    togglePendingRef.current = true;
                    setTogglePending(true);
                    const ownerAtClick = user.id;
                    void toggleFollowedRegion(user.id, region.regionSlug)
                      .then((added) => {
                        if (getCurrentAuthUserId() !== ownerAtClick) return;
                        if (added && !prefs.pinnedRegions.includes(region.regionSlug)) {
                          updatePreferences({
                            pinnedRegions: [...prefs.pinnedRegions, region.regionSlug],
                          });
                        }
                        pushToast(
                          added
                            ? locale === 'en'
                              ? `Following ${region.regionDisplayName}. New reports there will notify you.`
                              : `Mengikuti ${region.regionDisplayName}. Laporan baru di sana akan memberi notifikasi.`
                            : locale === 'en'
                              ? `Stopped following ${region.regionDisplayName}.`
                              : `Berhenti mengikuti ${region.regionDisplayName}.`,
                        );
                      })
                      .catch(() => {
                        if (getCurrentAuthUserId() !== ownerAtClick) return;
                        pushToast(
                          locale === 'en'
                            ? 'Could not save your follow. Please try again.'
                            : 'Gagal menyimpan ikuti wilayah. Coba lagi.',
                          'accent',
                        );
                      })
                      .finally(() => {
                        togglePendingRef.current = false;
                        setTogglePending(false);
                      });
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
              )}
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
