'use client';

import { useState } from 'react';
import type { RegionRatingSummary } from '@/features/reports/types';
import { useDummyUser } from '@/lib/dummy-auth';
import { useI18n } from '@/lib/preferences-store';
import { pushToast } from '@/lib/toast-store';
import styles from './RegionRatingCard.module.css';

interface RegionRatingCardProps {
  regionSlug: string;
  regionDisplayName: string;
  initialRating: RegionRatingSummary;
}

const STARS_ASC = [1, 2, 3, 4, 5] as const;
const STARS_DESC = [5, 4, 3, 2, 1] as const;

function applyOptimisticRating(prev: RegionRatingSummary, nextScore: number): RegionRatingSummary {
  const nextDist: [number, number, number, number, number] = [...prev.distribution];
  let nextTotal = prev.totalRatings;

  if (prev.viewerRating !== null && prev.viewerRating >= 1 && prev.viewerRating <= 5) {
    const oldIdx = prev.viewerRating - 1;
    nextDist[oldIdx] = Math.max(0, (nextDist[oldIdx] ?? 0) - 1);
  } else {
    nextTotal += 1;
  }

  const newIdx = Math.max(0, Math.min(4, nextScore - 1));
  nextDist[newIdx] = (nextDist[newIdx] ?? 0) + 1;

  let weightedSum = 0;
  for (let i = 0; i < 5; i += 1) {
    weightedSum += (nextDist[i] ?? 0) * (i + 1);
  }

  const averageScore = nextTotal > 0 ? Number((weightedSum / nextTotal).toFixed(1)) : null;

  return {
    ...prev,
    averageScore,
    totalRatings: nextTotal,
    distribution: nextDist,
    viewerRating: nextScore,
    isSmallSample: nextTotal > 0 && nextTotal < 5,
  };
}

function StarIcon({ filled, size = 16 }: { filled: boolean; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m12 3.2 2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17.1 6.6 20l1-6.1-4.4-4.3 6.1-.9L12 3.2Z" />
    </svg>
  );
}

export function RegionRatingCard({
  regionSlug,
  regionDisplayName,
  initialRating,
}: RegionRatingCardProps) {
  const user = useDummyUser();
  const { locale, t } = useI18n();
  const [rating, setRating] = useState<RegionRatingSummary>(initialRating);
  const [hoveredStar, setHoveredStar] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const previewScore = hoveredStar ?? rating.viewerRating ?? 0;

  const handleRate = async (score: number) => {
    if (submitting) return;
    if (!user) {
      pushToast(t.rating.loginRequired);
      window.dispatchEvent(new Event('kfj-open-auth'));
      return;
    }

    const previous = rating;
    const optimistic = applyOptimisticRating(previous, score);
    setRating(optimistic);
    setSubmitting(true);

    try {
      const response = await fetch(`/api/regions/${encodeURIComponent(regionSlug)}/rating`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ score }),
      });

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          errPayload.error ??
            (locale === 'en' ? 'Failed to save rating.' : 'Gagal menyimpan rating.'),
        );
      }

      const confirmed = (await response.json()) as RegionRatingSummary;
      setRating(confirmed);
      pushToast(t.rating.savedToast);
    } catch (error) {
      setRating(previous);
      pushToast(
        error instanceof Error
          ? error.message
          : locale === 'en'
            ? 'Failed to save rating.'
            : 'Gagal menyimpan rating.',
        'accent',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className={styles.card} aria-label={`${t.rating.title} — ${regionDisplayName}`}>
      <div className={styles.header}>
        <h2 className={styles.title}>{t.rating.title}</h2>
        <p className={styles.subtitle}>{t.rating.subtitle}</p>
      </div>

      <div className={styles.body}>
        <div className={styles.scoreCol}>
          {rating.totalRatings > 0 && rating.averageScore !== null ? (
            <>
              <span className={`${styles.bigScore} mono`}>{rating.averageScore.toFixed(1)}</span>
              <div className={styles.starsRow} aria-label={`${rating.averageScore.toFixed(1)} / 5`}>
                {STARS_ASC.map((star) => (
                  <span
                    key={star}
                    className={
                      star <= Math.round(rating.averageScore ?? 0)
                        ? styles.starFilled
                        : styles.starEmpty
                    }
                  >
                    <StarIcon filled={star <= Math.round(rating.averageScore ?? 0)} size={15} />
                  </span>
                ))}
              </div>
              <span className={`${styles.votesCount} mono`}>
                {t.rating.votesCount(rating.totalRatings)}
              </span>
            </>
          ) : (
            <div className={styles.emptyScore}>
              <span className={`${styles.bigScoreMuted} mono`}>—</span>
              <div className={styles.starsRow} aria-hidden="true">
                {STARS_ASC.map((star) => (
                  <span key={star} className={styles.starEmpty}>
                    <StarIcon filled={false} size={14} />
                  </span>
                ))}
              </div>
              <span className={styles.emptyLabel}>{t.rating.noRatingsYet}</span>
            </div>
          )}
        </div>

        <div className={styles.barsCol} aria-hidden={rating.totalRatings === 0}>
          {STARS_DESC.map((star) => {
            const count = rating.distribution[star - 1] ?? 0;
            const pct =
              rating.totalRatings > 0 ? Math.round((count / rating.totalRatings) * 100) : 0;
            return (
              <div key={star} className={styles.barRow}>
                <span className={`${styles.barLabel} mono`}>{star}★</span>
                <div className={styles.barTrack}>
                  <div className={styles.barFill} style={{ width: `${pct}%` }} />
                </div>
                <span className={`${styles.barCount} mono`}>{count}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className={styles.interactiveBox}>
        <div className={styles.interactiveHead}>
          <span className={styles.yourRatingLabel}>{t.rating.yourRating}</span>
          <span className={styles.previewText}>
            {previewScore > 0 ? t.rating.starLabel(previewScore) : t.rating.submitHint}
          </span>
        </div>

        <div
          className={styles.starPicker}
          role="radiogroup"
          aria-label={t.rating.yourRating}
          onMouseLeave={() => setHoveredStar(null)}
        >
          {STARS_ASC.map((star) => {
            const isActive = star <= previewScore;
            const isSelected = rating.viewerRating === star;
            return (
              <button
                key={star}
                type="button"
                role="radio"
                aria-checked={isSelected}
                aria-label={t.rating.starLabel(star)}
                disabled={submitting}
                className={`${styles.starBtn} ${isActive ? styles.starBtnActive : ''}`}
                onMouseEnter={() => setHoveredStar(star)}
                onFocus={() => setHoveredStar(star)}
                onBlur={() => setHoveredStar(null)}
                onClick={() => void handleRate(star)}
              >
                <StarIcon filled={isActive} size={22} />
              </button>
            );
          })}
        </div>
      </div>

      {rating.isSmallSample || rating.includesSeed ? (
        <div className={styles.footnotes}>
          {rating.isSmallSample ? <p className={styles.footnote}>{t.rating.smallSample}</p> : null}
          {rating.includesSeed ? (
            <p className={styles.footnote}>{t.rating.includesSeedNote}</p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
