'use client';

import Link from 'next/link';
import { useState } from 'react';
import { StatusBadge } from '@/components/ui/Primitives';
import { RegionRatingCard } from '@/features/regions/RegionRatingCard';
import type {
  RegionRatingSummary,
  RegionStatsItem,
  ReportFeedItem,
} from '@/features/reports/types';
import { useDummyUser } from '@/lib/dummy-auth';
import { togglePinnedRegion, useI18n, usePreferences } from '@/lib/preferences-store';
import { pushToast } from '@/lib/toast-store';
import styles from './RegionalHeader.module.css';

interface RegionalHeaderProps {
  region: RegionStatsItem;
  initialRating: RegionRatingSummary;
  highlightReport: ReportFeedItem | null;
}

function getRegionMonogram(name: string): string {
  const cleaned = name.replace(/^(kab\.|kota)\s+/i, '').trim();
  const [first, second] = cleaned.split(/\s+/).filter(Boolean);
  if (first && second) {
    return `${first.charAt(0)}${second.charAt(0)}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

const REGION_RULES_ID = [
  {
    id: 'privacy',
    title: '1. Jaga privasi wajah & plat nomor',
    body: 'Sensor wajah warga, plat nomor kendaraan, dan hindari menulis nomor HP atau alamat rumah persis.',
  },
  {
    id: 'location',
    title: '2. Sebutkan lokasi & kecamatan jelas',
    body: 'Cantumkan nama kecamatan dan patokan fasilitas umum agar warga dan petugas mudah memverifikasi.',
  },
  {
    id: 'photo',
    title: '3. Unggah foto kondisi nyata',
    body: 'Gunakan foto langsung dari lapangan tanpa rekayasa. Metadata GPS (EXIF) dihapus otomatis.',
  },
  {
    id: 'duplicate',
    title: '4. Tidak spam / laporan duplikat',
    body: 'Periksa laporan serupa terlebih dahulu dan gunakan tombol Kuatkan jika masalahnya sama.',
  },
] as const;

const REGION_RULES_EN = [
  {
    id: 'privacy',
    title: '1. Protect faces & license plates',
    body: 'Avoid exposing bystanders’ faces, license plates, phone numbers, or exact private home addresses.',
  },
  {
    id: 'location',
    title: '2. Specify district & clear landmark',
    body: 'Include the district name and a public landmark so residents and responders can locate the issue.',
  },
  {
    id: 'photo',
    title: '3. Upload real on-site photos',
    body: 'Attach genuine photos of the facility condition. Photo GPS/EXIF metadata is stripped automatically.',
  },
  {
    id: 'duplicate',
    title: '4. No spam or duplicate reports',
    body: 'Check existing reports first and endorse an existing thread if the same issue is already listed.',
  },
] as const;

export function RegionalHeader({ region, initialRating, highlightReport }: RegionalHeaderProps) {
  const user = useDummyUser();
  const prefs = usePreferences();
  const { locale, t } = useI18n();
  const [highlightsOpen, setHighlightsOpen] = useState(true);
  const [openRuleId, setOpenRuleId] = useState<string | null>('privacy');

  const isPinned = prefs.pinnedRegions.includes(region.regionSlug);
  const monogram = getRegionMonogram(region.regionName || region.regionDisplayName);
  const followLabel = isPinned ? t.feed.joinedRegion : t.feed.joinRegion;
  const createCtaLabel = locale === 'en' ? '+ Create Report' : '+ Buat Laporan';
  const activeWord = locale === 'en' ? 'active' : 'aktif';
  const resolvedWord = locale === 'en' ? 'resolved' : 'selesai';
  const dominantLabel = region.dominantCategorySlug
    ? t.categories[region.dominantCategorySlug]
    : (region.dominantCategoryName ?? t.map.noDataLabel);

  const rules = locale === 'en' ? REGION_RULES_EN : REGION_RULES_ID;
  const rulesHeading = locale === 'en' ? 'Regional Reporting Rules' : 'Aturan Laporan Daerah';

  return (
    <div className={styles.wrapper}>
      {/* Reddit-style Community Header */}
      <header className={styles.communityHeader}>
        <div className={styles.banner} aria-hidden="true">
          <svg
            className={styles.bannerPattern}
            viewBox="0 0 800 140"
            preserveAspectRatio="none"
            focusable="false"
          >
            <path
              d="M0 105 Q140 55 280 95 T560 75 T800 105 L800 140 L0 140 Z"
              fill="currentColor"
              fillOpacity="0.12"
            />
            <path
              d="M0 120 Q200 75 400 112 T800 92 L800 140 L0 140 Z"
              fill="currentColor"
              fillOpacity="0.09"
            />
            <circle cx="690" cy="36" r="56" fill="currentColor" fillOpacity="0.08" />
            <circle cx="110" cy="24" r="38" fill="currentColor" fillOpacity="0.07" />
          </svg>
        </div>

        <div className={styles.identityBar}>
          <div className={styles.identityLeft}>
            <span className={`${styles.emblem} mono`} aria-hidden="true">
              {monogram}
            </span>
            <div className={styles.titleBlock}>
              <h1 className={styles.title}>j/{region.regionDisplayName}</h1>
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
            </div>
          </div>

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
      </header>

      {/* Collapsible Community Highlights Strip */}
      {highlightReport ? (
        <section className={styles.highlightsBox} aria-label={t.feed.communityHighlights}>
          <button
            type="button"
            className={styles.highlightsToggle}
            aria-expanded={highlightsOpen}
            onClick={() => setHighlightsOpen((prev) => !prev)}
          >
            <span className={styles.highlightsTitleGroup}>
              <svg
                viewBox="0 0 24 24"
                width="15"
                height="15"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={styles.pinIcon}
                aria-hidden="true"
              >
                <path d="M12 17v5" />
                <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 1 1 0 0 0 1-1V4H7v1a1 1 0 0 0 1 1 1 1 0 0 1 1 1Z" />
              </svg>
              <span>{t.feed.communityHighlights}</span>
            </span>
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`${styles.chevron} ${highlightsOpen ? styles.chevronOpen : ''}`}
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>

          {highlightsOpen ? (
            <Link href={`/laporan/${highlightReport.id}`} className={styles.highlightCard}>
              {highlightReport.primaryPhoto?.thumbPath ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={highlightReport.primaryPhoto.thumbPath}
                  alt={highlightReport.title}
                  className={styles.highlightThumb}
                  loading="lazy"
                  decoding="async"
                />
              ) : null}
              <div className={styles.highlightBody}>
                <div className={styles.highlightTop}>
                  <StatusBadge
                    status={highlightReport.status}
                    label={t.status[highlightReport.status]}
                  />
                  {highlightReport.districtName ? (
                    <span className={styles.highlightDistrict}>
                      Kec. {highlightReport.districtName}
                    </span>
                  ) : null}
                </div>
                <p className={styles.highlightTitle}>{highlightReport.title}</p>
                <span className={`${styles.highlightMeta} mono`}>
                  <span>▲ {highlightReport.voteCount}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {highlightReport.commentCount} {t.feed.commentsUnit}
                  </span>
                </span>
              </div>
            </Link>
          ) : null}
        </section>
      ) : null}

      {/* 2-Column Region Overview Strip: Rating Card + Compact Rules Accordion */}
      <div className={styles.overviewGrid}>
        <RegionRatingCard
          regionSlug={region.regionSlug}
          regionDisplayName={region.regionDisplayName}
          initialRating={initialRating}
        />

        <section className={styles.rulesCard} aria-label={rulesHeading}>
          <div className={styles.rulesHead}>
            <h2 className={styles.rulesTitle}>{rulesHeading}</h2>
            <Link href="/aturan" className={styles.rulesAllLink}>
              {t.nav.rules} →
            </Link>
          </div>

          <div className={styles.accordionList}>
            {rules.map((rule) => {
              const isOpen = openRuleId === rule.id;
              return (
                <div key={rule.id} className={styles.accordionItem}>
                  <button
                    type="button"
                    className={styles.accordionTrigger}
                    aria-expanded={isOpen}
                    onClick={() => setOpenRuleId((prev) => (prev === rule.id ? null : rule.id))}
                  >
                    <span className={styles.accordionTitle}>{rule.title}</span>
                    <svg
                      viewBox="0 0 24 24"
                      width="15"
                      height="15"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className={`${styles.chevron} ${isOpen ? styles.chevronOpen : ''}`}
                      aria-hidden="true"
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>
                  {isOpen ? <p className={styles.accordionBody}>{rule.body}</p> : null}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
