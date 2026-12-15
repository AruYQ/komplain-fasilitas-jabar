'use client';

import { pushToast } from '@/lib/toast-store';
import type { SampleReport } from '@/lib/sample-data';
import { CategoryChip, SeedBadge, StatusChip } from './Primitives';
import { VoteDisc } from './VoteDisc';
import styles from './ReportRow.module.css';

export function ReportRow({ report }: { report: SampleReport }) {
  return (
    <article className={styles.row} aria-labelledby={`report-${report.id}`}>
      <VoteDisc
        initialVotes={report.votes}
        reportTitle={report.title}
        onToggle={(voted) =>
          pushToast(
            voted
              ? `Menguatkan laporan contoh "${report.regionDisplayName}".`
              : 'Dukungan contoh dibatalkan.',
          )
        }
      />

      <div className={styles.main}>
        <div className={styles.badges}>
          <SeedBadge />
          <CategoryChip label={report.categoryName} />
          <StatusChip status={report.status} />
        </div>

        <h3 id={`report-${report.id}`} className={styles.title}>
          {report.title}
        </h3>

        <p className={styles.summary}>{report.body}</p>

        <div className={styles.meta}>
          <span className="mono">{report.regionDisplayName}</span>
          <span>{report.locationLabel}</span>
          <span className="mono">
            {report.commentsCount} komentar · {report.ageLabel}
          </span>
        </div>
      </div>
    </article>
  );
}
