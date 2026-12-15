'use client';

import { useRef, useState } from 'react';
import styles from './VoteDisc.module.css';

interface VoteDiscProps {
  initialVotes: number;
  initialVoted?: boolean;
  reportTitle: string;
  onToggle?: (nextVoted: boolean, nextCount: number) => void;
}

export function VoteDisc({
  initialVotes,
  initialVoted = false,
  reportTitle,
  onToggle,
}: VoteDiscProps) {
  const [voted, setVoted] = useState(initialVoted);
  const [count, setCount] = useState(initialVotes);
  const lockRef = useRef(false);

  const handleClick = () => {
    if (lockRef.current) return;
    lockRef.current = true;

    const nextVoted = !voted;
    const nextCount = Math.max(0, count + (nextVoted ? 1 : -1));
    setVoted(nextVoted);
    setCount(nextCount);
    onToggle?.(nextVoted, nextCount);

    window.setTimeout(() => {
      lockRef.current = false;
    }, 120);
  };

  return (
    <div className={styles.voteColumn}>
      <div className={`${styles.socket} ${voted ? styles.socketActive : ''}`}>
        <button
          type="button"
          className={`${styles.disc} ${voted ? styles.discActive : ''}`}
          onClick={handleClick}
          aria-pressed={voted}
          aria-label={
            voted
              ? `Batalkan dukungan untuk ${reportTitle} (${count} dukungan)`
              : `Kuatkan laporan ${reportTitle} (${count} dukungan)`
          }
          title={voted ? 'Saya sudah menguatkan' : 'Saya juga mengalami ini'}
        >
          <svg
            className={styles.chevron}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M18 15l-6-6-6 6" />
          </svg>
        </button>
      </div>
      <span className={`${styles.count} mono ${voted ? styles.countActive : ''}`}>{count}</span>
    </div>
  );
}
