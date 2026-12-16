'use client';

import Link from 'next/link';
import { FlairBadge, SeedBadge, StatusBadge } from '@/components/ui/Primitives';
import type { ReportFeedItem } from '@/features/reports/types';
import { formatRelativeTime } from '@/lib/format';
import { useI18n, type FeedDensity } from '@/lib/preferences-store';
import { pushToast } from '@/lib/toast-store';
import { VotePill } from './VotePill';
import styles from './ReportPostCard.module.css';

interface ReportPostCardProps {
  report: ReportFeedItem;
  density: FeedDensity;
}

export function ReportPostCard({ report, density }: ReportPostCardProps) {
  const { locale, t } = useI18n();
  const isCompact = density === 'compact';
  const relTime = formatRelativeTime(report.createdAt, locale);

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

  return (
    <article
      className={`${styles.card} ${isCompact ? styles.cardCompact : ''}`}
      aria-labelledby={`post-title-${report.id}`}
    >
      <div className={styles.metaRow}>
        <Link href={`/daerah/${report.regionSlug}`} className={styles.regionLink}>
          {report.regionDisplayName}
        </Link>
        <span className={styles.dot} aria-hidden="true">
          ·
        </span>
        <span className={`${styles.author} mono`}>@{report.authorUsername}</span>
        <span className={styles.dot} aria-hidden="true">
          ·
        </span>
        <time className={`${styles.time} mono`} dateTime={report.createdAt}>
          {relTime}
        </time>
        <StatusBadge status={report.status} label={t.status[report.status]} />
        {report.isSeed ? <SeedBadge label={t.feed.seedBadge} /> : null}
      </div>

      <div className={isCompact ? styles.compactBody : styles.cardBody}>
        <div className={styles.textCol}>
          <Link href={`/laporan/${report.id}`} className={styles.titleLink}>
            <h2 id={`post-title-${report.id}`} className={styles.title}>
              {report.title}
            </h2>
          </Link>

          <div className={styles.flairRow}>
            <FlairBadge label={t.categories[report.categorySlug]} />
            {report.districtName ? (
              <span className={styles.locationText}>Kec. {report.districtName}</span>
            ) : null}
            {report.locationLabel ? (
              <span className={styles.locationText}>· {report.locationLabel}</span>
            ) : null}
          </div>

          {!isCompact ? <p className={styles.excerpt}>{report.body}</p> : null}
        </div>

        {report.primaryPhoto ? (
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
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={isCompact ? report.primaryPhoto.thumbPath : report.primaryPhoto.storagePath}
              alt={report.title}
              className={styles.photo}
              loading="lazy"
            />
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

        <Link href={`/laporan/${report.id}#komentar`} className={styles.actionPill}>
          <svg
            viewBox="0 0 24 24"
            width="15"
            height="15"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M21 12a8 8 0 0 1-8 8H5l2.5-3.2A8 8 0 1 1 21 12Z" />
          </svg>
          <span className="mono">{report.commentCount}</span>
          {!isCompact ? <span>{t.feed.commentsUnit}</span> : null}
        </Link>

        <button type="button" className={styles.actionPill} onClick={handleShare}>
          <svg
            viewBox="0 0 24 24"
            width="15"
            height="15"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13" />
          </svg>
          {!isCompact ? <span>{t.feed.share}</span> : null}
        </button>

        {!isCompact && report.voteCount > 0 ? (
          <span className={styles.socialProof}>{t.feed.collectiveSupport(report.voteCount)}</span>
        ) : null}
      </div>
    </article>
  );
}
