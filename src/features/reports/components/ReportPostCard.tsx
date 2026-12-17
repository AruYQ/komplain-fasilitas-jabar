'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { SeedBadge, StatusBadge } from '@/components/ui/Primitives';
import type { ReportFeedItem } from '@/features/reports/types';
import { getCurrentAuthUserId, useDummyUser } from '@/lib/dummy-auth';
import { formatRelativeTime } from '@/lib/format';
import type { Locale } from '@/lib/i18n';
import {
  shouldShowCardFollowButton,
  toggleFollowedRegion,
  useFollowedRegions,
} from '@/lib/followed-regions-store';
import {
  editedAtOf,
  hasEditedMarker,
  initialsForName,
  isReportInteractionLocked,
  updatePreferences,
  useI18n,
  usePreferences,
  type FeedDensity,
} from '@/lib/preferences-store';
import { recordRecentPost } from '@/lib/recent-posts-store';
import { pushToast } from '@/lib/toast-store';
import { ShareMenu } from './ShareMenu';
import { VotePill } from './VotePill';
import styles from './ReportPostCard.module.css';

interface ReportPostCardProps {
  report: ReportFeedItem;
  density: FeedDensity;
  hideRegionContext?: boolean;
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
  if (diffMin < 60) return locale === 'en' ? `${diffMin}m` : `${diffMin} mnt`;

  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return locale === 'en' ? `${diffHours}h` : `${diffHours} jam`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return locale === 'en' ? `${diffDays}d` : `${diffDays} hari`;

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

export function ReportPostCard({
  report,
  density,
  hideRegionContext = false,
}: ReportPostCardProps) {
  const user = useDummyUser();
  const { locale, t } = useI18n();
  const prefs = usePreferences();
  const followed = useFollowedRegions(user?.id);
  const isJoined = followed.isFollowing(report.regionSlug);
  const isCompact = density === 'compact';
  const shortTime = formatShortRelativeTime(report.createdAt, locale);
  const fullTime = formatRelativeTime(report.createdAt, locale);
  const monogram = getRegionMonogram(report.regionDisplayName);
  const toneClass = AVATAR_TONES[getAvatarToneIndex(report.regionSlug)];

  const imgSrc = report.primaryPhoto
    ? isCompact
      ? report.primaryPhoto.thumbPath
      : report.primaryPhoto.storagePath
    : null;
  const regionLinkRef = useRef<HTMLAnchorElement>(null);
  // Spam-click guard: the card button is follow-only now, so a second
  // click queued before the optimistic state unmounts it must not toggle
  // the region back off.
  const joinPendingRef = useRef(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [brokenAuthorAvatar, setBrokenAuthorAvatar] = useState<string | null>(null);
  const imgLoaded = imgSrc !== null && loadedSrc === imgSrc;

  useEffect(() => {
    const img = imgRef.current;
    if (!img || !imgSrc) return;
    if (img.complete && img.naturalWidth > 0) {
      const frame = window.requestAnimationFrame(() => setLoadedSrc(imgSrc));
      return () => window.cancelAnimationFrame(frame);
    }
  }, [imgSrc]);

  const handleJoin = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (!user) {
      pushToast(
        locale === 'en'
          ? 'Sign in first to follow a region.'
          : 'Masuk terlebih dahulu untuk mengikuti wilayah.',
        'accent',
      );
      window.dispatchEvent(new Event('kfj-open-auth'));
      return;
    }
    if (isJoined || joinPendingRef.current) return;
    joinPendingRef.current = true;
    if (document.activeElement === event.currentTarget) regionLinkRef.current?.focus();
    const ownerAtClick = user.id;
    void toggleFollowedRegion(user.id, report.regionSlug)
      .then((added) => {
        if (getCurrentAuthUserId() !== ownerAtClick) return;
        if (added && !prefs.pinnedRegions.includes(report.regionSlug)) {
          updatePreferences({ pinnedRegions: [...prefs.pinnedRegions, report.regionSlug] });
        }
        pushToast(
          added
            ? locale === 'en'
              ? `Following ${report.regionDisplayName}. New reports there will notify you.`
              : `Mengikuti ${report.regionDisplayName}. Laporan baru di sana akan memberi notifikasi.`
            : locale === 'en'
              ? `Stopped following ${report.regionDisplayName}.`
              : `Berhenti mengikuti ${report.regionDisplayName}.`,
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
        joinPendingRef.current = false;
      });
  };

  const handleRecordRecent = () => {
    recordRecentPost({
      id: report.id,
      title: report.title,
      regionSlug: report.regionSlug,
      regionDisplayName: report.regionDisplayName,
      voteCount: report.voteCount,
      commentCount: report.commentCount,
      thumbPath: report.primaryPhoto?.thumbPath ?? null,
      isSeed: report.isSeed,
    });
  };

  const isResolved = report.status === 'selesai';
  const lockKind = isReportInteractionLocked({ status: report.status, isSeed: report.isSeed });
  const edited = hasEditedMarker(report);
  const editedAt = editedAtOf(report);

  return (
    <article className={styles.row} aria-labelledby={`post-title-${report.id}`}>
      <div className={`${styles.card} ${isCompact ? styles.cardCompact : ''}`}>
        <header className={styles.metaRow}>
          <div className={styles.metaMain}>
            <div className={styles.metaLine}>
              {!hideRegionContext ? (
                <Link
                  ref={regionLinkRef}
                  href={`/daerah/${report.regionSlug}`}
                  className={styles.regionLink}
                >
                  <span className={`${styles.avatar} ${toneClass}`} aria-hidden="true">
                    {monogram}
                  </span>
                  <span className={styles.regionName}>{report.regionDisplayName}</span>
                </Link>
              ) : (
                <Link
                  href={`/u/${encodeURIComponent(report.authorUsername)}`}
                  className={styles.authorLink}
                  data-author-id={report.authorId}
                >
                  {report.authorAvatarUrl && brokenAuthorAvatar !== report.authorAvatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={report.authorAvatarUrl}
                      alt=""
                      aria-hidden="true"
                      className={styles.authorAvatarImg}
                      onError={() => setBrokenAuthorAvatar(report.authorAvatarUrl ?? null)}
                    />
                  ) : (
                    <span
                      className={`${styles.authorAvatarImg} mono`}
                      aria-hidden="true"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.55rem',
                        fontWeight: 700,
                      }}
                    >
                      {initialsForName(report.authorDisplayName)}
                    </span>
                  )}
                  <span className={styles.authorLinkText}>u/{report.authorUsername}</span>
                </Link>
              )}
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
                <SeedBadge label={t.feed.seedExample} className={styles.seedBadge} />
              ) : null}
              {edited ? (
                <span
                  className={styles.time}
                  title={editedAt ? formatRelativeTime(editedAt, locale) : undefined}
                >
                  · {t.feed.edited}
                </span>
              ) : null}
            </div>
            <div className={styles.metaLine}>
              {!hideRegionContext ? (
                <>
                  <Link
                    href={`/u/${encodeURIComponent(report.authorUsername)}`}
                    className={styles.authorLink}
                    data-author-id={report.authorId}
                  >
                    {report.authorAvatarUrl && brokenAuthorAvatar !== report.authorAvatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={report.authorAvatarUrl}
                        alt=""
                        aria-hidden="true"
                        className={styles.authorAvatarImg}
                        onError={() => setBrokenAuthorAvatar(report.authorAvatarUrl ?? null)}
                      />
                    ) : (
                      <span
                        className={`${styles.authorAvatarImg} mono`}
                        aria-hidden="true"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '0.55rem',
                          fontWeight: 700,
                        }}
                      >
                        {initialsForName(report.authorDisplayName)}
                      </span>
                    )}
                    <span className={styles.authorLinkText}>u/{report.authorUsername}</span>
                  </Link>
                  <span className={styles.dot} aria-hidden="true">
                    ·
                  </span>
                </>
              ) : null}
              <span className={styles.categoryPlain}>{t.categories[report.categorySlug]}</span>
              {report.districtName ? (
                <>
                  <span className={styles.dot} aria-hidden="true">
                    ·
                  </span>
                  <span className={styles.locationSegment}>Kec. {report.districtName}</span>
                </>
              ) : null}
            </div>
          </div>

          {/* Follow-only on the card: once followed, no "✓ Mengikuti"
              status/button here — unfollow lives on /daerah/[slug]. The
              gate waits for a known state, so loading never flickers
              "Ikuti" for an already-followed region. */}
          {!hideRegionContext && shouldShowCardFollowButton(followed.status, isJoined) ? (
            <button
              type="button"
              className={styles.joinBtn}
              onClick={handleJoin}
              aria-label={`${t.feed.joinRegion} ${report.regionDisplayName}`}
            >
              <svg
                viewBox="0 0 24 24"
                width="13"
                height="13"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
              {t.feed.joinRegionShort}
            </button>
          ) : null}
        </header>

        <div className={isCompact ? styles.compactBody : styles.cardBody}>
          <div className={styles.textCol}>
            <Link
              href={`/laporan/${report.id}`}
              className={styles.titleLink}
              onClick={handleRecordRecent}
            >
              <h2
                id={`post-title-${report.id}`}
                className={styles.title}
                style={{ overflowWrap: 'anywhere' }}
              >
                {report.title}
              </h2>
            </Link>
          </div>

          {report.primaryPhoto && imgSrc ? (
            <Link
              href={`/laporan/${report.id}`}
              className={isCompact ? styles.compactThumbWrap : styles.mediaWrap}
              onClick={handleRecordRecent}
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

              {!isCompact && isResolved ? (
                <span className={`${styles.photoBadge} ${styles.photoBadgeResolved}`}>
                  <span className={styles.photoBadgeDot} aria-hidden="true" />
                  <span className={styles.photoBadgeText}>Before &amp; After</span>
                </span>
              ) : null}
            </Link>
          ) : null}
        </div>

        <div className={styles.actionRow}>
          <VotePill
            reportId={report.id}
            initialCount={report.voteCount}
            initialVote={report.viewerVote}
            compact={isCompact}
            locked={lockKind !== null}
            lockedReason={lockKind === 'seed' ? t.feed.lockedSeed : t.feed.lockedResolved}
            authorId={report.authorId}
          />

          <Link
            href={`/laporan/${report.id}#komentar`}
            className={styles.actionPill}
            onClick={handleRecordRecent}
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

          <ShareMenu
            reportId={report.id}
            title={report.title}
            regionDisplayName={report.regionDisplayName}
            categoryName={t.categories[report.categorySlug]}
            voteCount={report.voteCount}
            photoUrl={report.primaryPhoto?.storagePath ?? null}
            compact={isCompact}
          />
        </div>
      </div>
    </article>
  );
}
