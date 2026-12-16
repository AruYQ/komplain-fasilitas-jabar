'use client';

import { useRef, useState } from 'react';
import { useDummyUser } from '@/lib/dummy-auth';
import { useI18n } from '@/lib/preferences-store';
import { pushToast } from '@/lib/toast-store';
import styles from './VotePill.module.css';

interface VotePillProps {
  reportId: string;
  initialCount: number;
  initialVoted: boolean;
  compact?: boolean;
}

export function VotePill({ reportId, initialCount, initialVoted, compact = false }: VotePillProps) {
  const user = useDummyUser();
  const { t } = useI18n();
  const [voted, setVoted] = useState(initialVoted);
  const [count, setCount] = useState(initialCount);
  const [popping, setPopping] = useState(false);
  const inFlightRef = useRef(false);

  const handleToggle = async (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();

    if (!user) {
      pushToast(t.auth.loginRequiredVote, 'accent');
      window.dispatchEvent(new Event('kfj-open-auth'));
      return;
    }

    if (inFlightRef.current) return;
    inFlightRef.current = true;

    const prevVoted = voted;
    const prevCount = count;
    const nextVoted = !prevVoted;
    const nextCount = Math.max(0, prevCount + (nextVoted ? 1 : -1));

    // Optimistic 0ms update
    setVoted(nextVoted);
    setCount(nextCount);
    if (nextVoted) {
      setPopping(true);
    }

    try {
      const res = await fetch(`/api/reports/${encodeURIComponent(reportId)}/vote`, {
        method: 'POST',
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error ?? 'Gagal menyimpan dukungan.');
      }
      const data = (await res.json()) as { voted: boolean; voteCount: number };
      setVoted(data.voted);
      setCount(data.voteCount);
    } catch (error) {
      // Honest rollback on network or server failure
      setVoted(prevVoted);
      setCount(prevCount);
      setPopping(false);
      pushToast(error instanceof Error ? error.message : 'Gagal memperbarui dukungan.', 'accent');
    } finally {
      inFlightRef.current = false;
    }
  };

  return (
    <button
      type="button"
      className={`${styles.pill} ${voted ? styles.pillActive : ''} ${compact ? styles.pillCompact : ''}`}
      onClick={handleToggle}
      aria-pressed={voted}
      aria-label={`${voted ? t.feed.upvotedLabel : t.feed.upvoteLabel} (${count})`}
      title={t.feed.collectiveSupport(count)}
    >
      <svg
        className={`${styles.arrow} ${popping ? styles.arrowPop : ''}`}
        onAnimationEnd={() => setPopping(false)}
        viewBox="0 0 24 24"
        width={compact ? 14 : 15}
        height={compact ? 14 : 15}
        fill={voted ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 4l7.5 8.5h-4.8V20H9.3v-7.5H4.5L12 4Z" />
      </svg>
      <span className={`${styles.count} mono`}>{count}</span>
    </button>
  );
}
