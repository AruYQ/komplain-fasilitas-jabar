'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { SeedBadge, StatusBadge } from '@/components/ui/Primitives';
import type { ReportFeedItem } from '@/features/reports/types';
import type { CategorySlug } from '@/lib/constants';
import { formatRelativeTime } from '@/lib/format';
import type { Locale } from '@/lib/i18n';
import { useI18n, type FeedDensity } from '@/lib/preferences-store';
import { pushToast } from '@/lib/toast-store';
import { VotePill } from './VotePill';
import styles from './ReportPostCard.module.css';

interface ReportPostCardProps {
  report: ReportFeedItem;
  density: FeedDensity;
}

function getRegionMonogram(displayName: string): string {
  const cleaned = displayName.replace(/^(kab\.|kota)\s+/i, '').trim();
  const [first, second] = cleaned.split(/\s+/).filter(Boolean);
  if (first && second) {
    return `${first.charAt(0)}${second.charAt(0)}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function getAvatarToneIndex(slug: string): 0 | 1 | 2 | 3 {
  let hash = 0;
  for (let i = 0; i < slug.length; i += 1) {
    hash = (hash * 31 + slug.charCodeAt(i)) % 4;
  }
  return (Math.abs(hash) % 4) as 0 | 1 | 2 | 3;
}

function formatShortRelativeTime(isoDate: string, locale: Locale): string {
  const timestamp = Date.parse(isoDate);
  if (Number.isNaN(timestamp)) return locale === 'en' ? 'now' : 'baru';

  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return locale === 'en' ? 'now' : 'baru';

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;

  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return locale === 'en' ? `${diffHours}h` : `${diffHours}j`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return locale === 'en' ? `${diffDays}d` : `${diffDays}h`;

  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'id-ID', {
    day: 'numeric',
    month: 'short',
  }).format(new Date(timestamp));
}

const AVATAR_TONES = [
  styles.avatarTone0,
  styles.avatarTone1,
  styles.avatarTone2,
  styles.avatarTone3,
] as const;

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

export function ReportPostCard({ report, density }: ReportPostCardProps) {
  const { locale, t } = useI18n();
  const isCompact = density === 'compact';
  const shortTime = formatShortRelativeTime(report.createdAt, locale);
  const fullTime = formatRelativeTime(report.createdAt, locale);
  const monogram = getRegionMonogram(report.regionDisplayName);
  const toneClass = AVATAR_TONES[getAvatarToneIndex(report.regionSlug)];
  const categoryDotClass = CATEGORY_DOT_CLASSES[report.categorySlug] ?? styles.catLainnya;
  const locationContext = report.districtName
    ? `Kec. ${report.districtName}`
    : report.locationLabel;

  const imgSrc = report.primaryPhoto
    ? isCompact
      ? report.primaryPhoto.thumbPath
      : report.primaryPhoto.storagePath
    : null;
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const imgLoaded = imgSrc !== null && loadedSrc === imgSrc;

  useEffect(() => {
    const img = imgRef.current;
    if (!img || !imgSrc) return;
    if (img.complete && img.naturalWidth > 0) {
      const frame = window.requestAnimationFrame(() => setLoadedSrc(imgSrc));
      return () => window.cancelAnimationFrame(frame);
    }
  }, [imgSrc]);

  const handleShare = async (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const url = `${window.location.origin}/laporan/${report.id}`;
    try {
      await navigator.clipboard.writeText(url);
      pushToast(t.feed.shareCopied);
    } catch {
      pushToast(url);
    }
  };

  const isResolved = report.status === 'selesai';

  return (
    <article className={styles.row} aria-labelledby={`post-title-${report.id}`}>
      <div className={`${styles.card} ${isCompact ? styles.cardCompact : ''}`}>
        <header className={styles.metaRow}>
          <Link href={`/daerah/${report.regionSlug}`} className={styles.regionLink}>
            <span className={`${styles.avatar} ${toneClass}`} aria-hidden="true">
              {monogram}
            </span>
            <span className={styles.regionName}>{report.regionDisplayName}</span>
          </Link>
          <span className={styles.dot} aria-hidden="true">
            ·
          </span>
          <time className={styles.time} dateTime={report.createdAt} title={fullTime}>
            {shortTime}
          </time>
          <StatusBadge
            status={report.status}
            label={t.status[report.status]}
            className={styles.statusBadge}
          />
          {report.isSeed ? (
            <SeedBadge label={t.feed.seedBadge} className={styles.seedBadge} />
          ) : null}
        </header>

        <div className={isCompact ? styles.compactBody : styles.cardBody}>
          <div className={styles.textCol}>
            <Link href={`/laporan/${report.id}`} className={styles.titleLink}>
              <h2 id={`post-title-${report.id}`} className={styles.title}>
                {report.title}
              </h2>
            </Link>

            <div className={styles.contextLine}>
              <span className={styles.categoryPill}>
                <span className={`${styles.categoryDot} ${categoryDotClass}`} aria-hidden="true" />
                <span>{t.categories[report.categorySlug]}</span>
              </span>
              {locationContext ? (
                <>
                  <span className={styles.dot} aria-hidden="true">
                    ·
                  </span>
                  <span className={styles.locationSegment}>{locationContext}</span>
                </>
              ) : null}
            </div>

            {!isCompact && !report.primaryPhoto ? (
              <p className={styles.excerpt}>{report.body}</p>
            ) : null}
          </div>

          {report.primaryPhoto && imgSrc ? (
            <Link
              href={`/laporan/${report.id}`}
              className={isCompact ? styles.compactThumbWrap : styles.mediaWrap}
              style={
                report.primaryPhoto.blurDataUrl
                  ? {
                      backgroundImage: `url(${report.primaryPhoto.blurDataUrl})`,
                      backgroundSize: 'cover',
                      backgroundPosition: 'center',
                    }
                  : undefined
              }
            >
              <span
                className={`${styles.mediaShimmer} ${imgLoaded ? styles.mediaShimmerHidden : ''}`}
                aria-hidden="true"
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                ref={imgRef}
                src={imgSrc}
                alt={report.title}
                className={`${styles.photo} ${imgLoaded ? styles.photoLoaded : ''}`}
                loading="lazy"
                decoding="async"
                onLoad={() => setLoadedSrc(imgSrc)}
                onError={() => setLoadedSrc(imgSrc)}
              />

              {!isCompact && (isResolved || locationContext) ? (
                <span
                  className={`${styles.photoBadge} ${isResolved ? styles.photoBadgeResolved : ''}`}
                >
                  {isResolved ? (
                    <>
                      <span className={styles.photoBadgeDot} aria-hidden="true" />
                      <span className={styles.photoBadgeText}>Before &amp; After</span>
                    </>
                  ) : (
                    <>
                      <svg
                        viewBox="0 0 24 24"
                        width="12"
                        height="12"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10Z" />
                        <circle cx="12" cy="11" r="2.2" />
                      </svg>
                      <span className={styles.photoBadgeText}>{locationContext}</span>
                    </>
                  )}
                </span>
              ) : null}
            </Link>
          ) : null}
        </div>

        <div className={styles.actionRow}>
          <VotePill
            reportId={report.id}
            initialCount={report.voteCount}
            initialVoted={report.viewerHasVoted}
            compact={isCompact}
          />

          <Link
            href={`/laporan/${report.id}#komentar`}
            className={styles.actionPill}
            aria-label={`${report.commentCount} ${t.feed.commentsUnit}`}
            title={`${report.commentCount} ${t.feed.commentsUnit}`}
          >
            <svg
              viewBox="0 0 24 24"
              width={isCompact ? 14 : 15}
              height={isCompact ? 14 : 15}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21 12a8 8 0 0 1-8 8H5l2.5-3.2A8 8 0 1 1 21 12Z" />
            </svg>
            <span className={`${styles.actionCount} mono`}>{report.commentCount}</span>
          </Link>

          <button
            type="button"
            className={`${styles.actionPill} ${styles.iconOnlyPill}`}
            onClick={handleShare}
            aria-label={t.feed.share}
            title={t.feed.share}
          >
            <svg
              viewBox="0 0 24 24"
              width={isCompact ? 14 : 15}
              height={isCompact ? 14 : 15}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13" />
            </svg>
          </button>
        </div>
      </div>
    </article>
  );
}
