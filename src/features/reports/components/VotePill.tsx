'use client';

import { useEffect, useRef, useState } from 'react';
import type { VoteValue } from '@/features/reports/types';
import { resolveApiErrorMessage } from '@/lib/api-error';
import { useDummyUser } from '@/lib/dummy-auth';
import { useI18n } from '@/lib/preferences-store';
import { pushToast } from '@/lib/toast-store';
import styles from './VotePill.module.css';

interface VotePillProps {
  reportId: string;
  initialCount: number;
  initialVote: VoteValue;
  compact?: boolean;
  /** Resolved/seed reports: voting locked with an explanation. */
  locked?: boolean;
  lockedReason?: string;
  /** Author id; the author cannot downvote their own report (server 403). */
  authorId?: string;
}

export function VotePill({
  reportId,
  initialCount,
  initialVote,
  compact = false,
  locked = false,
  lockedReason,
  authorId,
}: VotePillProps) {
  const user = useDummyUser();
  const isOwnReport = Boolean(user && authorId && user.id === authorId);
  const { locale, t } = useI18n();
  const [vote, setVote] = useState<VoteValue>(initialVote);
  const [count, setCount] = useState(initialCount);
  const [popDir, setPopDir] = useState<'up' | 'down' | null>(null);
  const inFlightRef = useRef(false);
  const ownerIdRef = useRef<string | null>(null);

  // Viewer changed (logout/account switch): reset to the new viewer's
  // server-provided vote instead of keeping the previous account's state.
  const viewerKey = `${user?.id ?? 'guest'}::${reportId}::${initialVote}::${initialCount}`;
  const [prevViewerKey, setPrevViewerKey] = useState(viewerKey);
  if (prevViewerKey !== viewerKey) {
    setPrevViewerKey(viewerKey);
    setVote(initialVote);
    setCount(initialCount);
    setPopDir(null);
  }

  useEffect(() => {
    ownerIdRef.current = user?.id ?? null;
  }, [user?.id]);

  const handleVote = async (direction: 1 | -1, event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();

    if (locked) {
      pushToast(lockedReason ?? t.feed.lockedResolved, 'accent');
      return;
    }

    if (direction === -1 && isOwnReport) {
      pushToast(t.feed.ownDownvoteBlocked, 'accent');
      return;
    }

    if (!user) {
      pushToast(t.auth.loginRequiredVote, 'accent');
      window.dispatchEvent(new Event('kfj-open-auth'));
      return;
    }

    if (inFlightRef.current) return;
    inFlightRef.current = true;
    const ownerAtClick = user.id;

    const prevVote = vote;
    const prevCount = count;
    const nextVote: VoteValue = prevVote === direction ? 0 : direction;
    const delta = nextVote - prevVote;
    const nextCount = prevCount + delta;

    // Optimistic 0ms update
    setVote(nextVote);
    setCount(nextCount);
    if (nextVote === 1) {
      setPopDir('up');
    } else if (nextVote === -1) {
      setPopDir('down');
    } else {
      setPopDir(null);
    }

    let failureMessage = t.errors.codes.vote_failed;
    try {
      const res = await fetch(`/api/reports/${encodeURIComponent(reportId)}/vote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ direction }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
        failureMessage = resolveApiErrorMessage(err, locale, t.errors.codes.vote_failed);
        throw new Error(failureMessage);
      }
      const data = (await res.json()) as {
        viewerVote: VoteValue;
        voteCount: number;
        autoVerified?: boolean;
      };
      if (ownerIdRef.current !== ownerAtClick) return;
      setVote(data.viewerVote);
      setCount(data.voteCount);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('kfj-notifications-refresh'));
      }
      if (data.autoVerified) {
        pushToast(
          t.status.terverifikasi === 'Reviewed'
            ? 'Your vote pushed this report to Verified!'
            : 'Dukungan Anda membuat laporan ini otomatis Terverifikasi!',
        );
      }
    } catch {
      if (ownerIdRef.current !== ownerAtClick) return;
      // Honest rollback on network or server failure
      setVote(prevVote);
      setCount(prevCount);
      setPopDir(null);
      pushToast(failureMessage, 'accent');
    } finally {
      inFlightRef.current = false;
    }
  };

  const iconSize = compact ? 14 : 15;
  const pillStateClass = vote === 1 ? styles.pillUpvoted : vote === -1 ? styles.pillDownvoted : '';

  return (
    <div
      className={`${styles.pill} ${pillStateClass} ${compact ? styles.pillCompact : ''}`}
      role="group"
      aria-label={
        locked ? (lockedReason ?? t.feed.lockedResolved) : t.feed.collectiveSupport(count)
      }
      title={locked ? (lockedReason ?? t.feed.lockedResolved) : t.feed.collectiveSupport(count)}
      aria-disabled={locked || undefined}
    >
      <button
        type="button"
        className={`${styles.voteBtn} ${styles.upBtn}`}
        onClick={(event) => handleVote(1, event)}
        aria-pressed={vote === 1}
        aria-disabled={locked || undefined}
        aria-label={`${vote === 1 ? t.feed.upvotedLabel : t.feed.upvoteLabel} (${count})`}
        title={vote === 1 ? t.feed.upvotedLabel : t.feed.upvoteLabel}
      >
        <svg
          className={`${styles.arrow} ${popDir === 'up' ? styles.arrowPopUp : ''}`}
          onAnimationEnd={() => setPopDir(null)}
          viewBox="0 0 24 24"
          width={iconSize}
          height={iconSize}
          fill={vote === 1 ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 4l7.5 8.5h-4.8V20H9.3v-7.5H4.5L12 4Z" />
        </svg>
      </button>

      <span className={`${styles.count} mono`} aria-live="polite">
        {count}
      </span>

      <button
        type="button"
        className={`${styles.voteBtn} ${styles.downBtn}`}
        onClick={(event) => handleVote(-1, event)}
        aria-pressed={vote === -1}
        aria-disabled={locked || isOwnReport || undefined}
        aria-label={`${vote === -1 ? t.feed.downvotedLabel : t.feed.downvoteLabel} (${count})`}
        title={
          isOwnReport
            ? t.feed.ownDownvoteBlocked
            : vote === -1
              ? t.feed.downvotedLabel
              : t.feed.downvoteLabel
        }
      >
        <svg
          className={`${styles.arrow} ${popDir === 'down' ? styles.arrowPopDown : ''}`}
          onAnimationEnd={() => setPopDir(null)}
          viewBox="0 0 24 24"
          width={iconSize}
          height={iconSize}
          fill={vote === -1 ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 20l-7.5-8.5h4.8V4h5.4v7.5h4.8L12 20Z" />
        </svg>
      </button>
    </div>
  );
}
