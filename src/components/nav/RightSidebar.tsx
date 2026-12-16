'use client';

import Link from 'next/link';
import { WestJavaTileMap3D } from '@/features/map3d/WestJavaTileMap3D';
import type { ProvinceStatsSummary, RegionStatsItem } from '@/features/reports/types';
import { Card } from '@/components/ui/Primitives';
import { SectionErrorBoundary } from '@/components/ui/SectionErrorBoundary';
import { useI18n } from '@/lib/preferences-store';
import styles from './RightSidebar.module.css';

interface RightSidebarProps {
  regions: RegionStatsItem[];
  summary: ProvinceStatsSummary;
}

export function RightSidebar({ regions, summary }: RightSidebarProps) {
  const { t } = useI18n();

  return (
    <aside className={styles.aside} aria-label="Ringkasan dan Peta Jawa Barat">
      <SectionErrorBoundary
        title={t.errors.genericTitle}
        description={t.errors.genericBody}
        retryLabel={t.errors.retry}
      >
        <Card className={styles.widget}>
          <div className={styles.widgetHead}>
            <h2 className={styles.widgetTitle}>{t.map.miniTitle}</h2>
            <Link href="/peta" className={styles.widgetLink}>
              {t.map.viewFullMap}
            </Link>
          </div>
          <WestJavaTileMap3D regions={regions} variant="mini" />
        </Card>
      </SectionErrorBoundary>

      <Card className={styles.widget}>
        <div className={styles.widgetHead}>
          <h2 className={styles.widgetTitle}>{t.nav.stats}</h2>
          <Link href="/statistik" className={styles.widgetLink}>
            Detail
          </Link>
        </div>

        <div className={styles.statGrid}>
          <div className={styles.statItem}>
            <span className={`${styles.statNum} mono`}>{summary.totalReports}</span>
            <span className={styles.statLabel}>{t.stats.kpiTotal}</span>
          </div>
          <div className={styles.statItem}>
            <span className={`${styles.statNum} mono`}>{summary.activeReports}</span>
            <span className={styles.statLabel}>{t.stats.kpiActive}</span>
          </div>
          <div className={styles.statItem}>
            <span className={`${styles.statNum} mono`}>{summary.resolvedReports}</span>
            <span className={styles.statLabel}>{t.stats.kpiResolved}</span>
          </div>
          <div className={styles.statItem}>
            <span className={`${styles.statNum} mono`}>
              {summary.regionsWithData}/{summary.totalRegions}
            </span>
            <span className={styles.statLabel}>{t.scopeBadge}</span>
          </div>
        </div>

        <p className={styles.honestNote}>
          {t.stats.realDataOnlyNote}{' '}
          {summary.seedReportsCount > 0
            ? `(+${summary.seedReportsCount} ${t.feed.seedBadge.toLowerCase()} dipisah).`
            : ''}
        </p>
      </Card>

      <Card className={styles.widget}>
        <div className={styles.widgetHead}>
          <h2 className={styles.widgetTitle}>{t.rules.sidebarTitle}</h2>
          <Link href="/aturan" className={styles.widgetLink}>
            {t.nav.rules}
          </Link>
        </div>
        <ol className={styles.ruleList}>
          {t.rules.items.slice(0, 4).map((rule) => (
            <li key={rule.title} className={styles.ruleItem}>
              {rule.title.replace(/^\d+\.\s*/, '')}
            </li>
          ))}
        </ol>
      </Card>
    </aside>
  );
}
