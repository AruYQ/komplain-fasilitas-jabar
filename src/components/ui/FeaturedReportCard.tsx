'use client';

import { useEffect, useRef, useState } from 'react';
import { pushToast } from '@/lib/toast-store';
import type { SampleReport } from '@/lib/sample-data';
import { CategoryChip, SeedBadge, StatusChip } from './Primitives';
import { VoteDisc } from './VoteDisc';
import styles from './FeaturedReportCard.module.css';

interface FeaturedReportCardProps {
  report: SampleReport;
  urgencyScore: number;
}

export function FeaturedReportCard({ report, urgencyScore }: FeaturedReportCardProps) {
  const cardRef = useRef<HTMLElement>(null);
  const [inView, setInView] = useState(true);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, sx: 50, sy: 25, active: false });

  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setInView(entry.isIntersecting);
      },
      { threshold: 0.1 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const handlePointerMove = (event: React.PointerEvent<HTMLElement>) => {
    if (!inView || event.pointerType === 'touch') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const el = cardRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const px = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const py = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    const ry = (px - 0.5) * 4.5;
    const rx = (0.5 - py) * 4.5;
    setTilt({
      rx,
      ry,
      sx: Math.round(px * 100),
      sy: Math.round(py * 100),
      active: true,
    });
  };

  const handlePointerLeave = () => {
    setTilt((prev) => ({ ...prev, rx: 0, ry: 0, active: false }));
  };

  return (
    <article
      ref={cardRef}
      className={styles.heroCard}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={{
        transform: `perspective(960px) rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg)`,
      }}
      aria-labelledby={`featured-${report.id}`}
    >
      {/* Neutral cream spotlight (--spot), never accent red wash */}
      <div
        className={styles.spotlight}
        aria-hidden="true"
        style={{
          opacity: tilt.active ? 1 : 0.4,
          background: `radial-gradient(360px circle at ${tilt.sx}% ${tilt.sy}%, var(--spot), transparent 68%)`,
        }}
      />

      <div className={styles.content}>
        <VoteDisc
          initialVotes={report.votes}
          reportTitle={report.title}
          onToggle={(voted) =>
            pushToast(
              voted
                ? 'Dukungan contoh ditambahkan (simulasi Fase 1).'
                : 'Dukungan contoh dibatalkan.',
            )
          }
        />

        <div className={styles.body}>
          <div className={styles.metaRow}>
            <SeedBadge label="Contoh · Teratas" />
            <CategoryChip label={report.categoryName} />
            <StatusChip status={report.status} />
          </div>

          <h2 id={`featured-${report.id}`} className={styles.title}>
            {report.title}
          </h2>

          <p className={styles.excerpt}>{report.body}</p>

          <div className={styles.footerRow}>
            <span className={`${styles.metaText} mono`}>{report.regionDisplayName}</span>
            <span className={styles.metaText}>{report.locationLabel}</span>
            <span className={`${styles.metaText} mono`}>
              {report.commentsCount} komentar · {report.ageLabel}
            </span>
            <span className={`${styles.urgency} mono`}>Urgensi {urgencyScore.toFixed(1)}</span>
          </div>
        </div>
      </div>
    </article>
  );
}
