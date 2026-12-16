'use client';

import Link from 'next/link';
import { WestJavaTileMap3D } from '@/features/map3d/WestJavaTileMap3D';
import type { ProvinceStatsSummary, RegionStatsItem } from '@/features/reports/types';
import { SectionErrorBoundary } from '@/components/ui/SectionErrorBoundary';
import { useI18n } from '@/lib/preferences-store';
import styles from './RightSidebar.module.css';

interface RightSidebarProps {
  regions: RegionStatsItem[];
  summary: ProvinceStatsSummary;
}

export function RightSidebar({ regions, summary }: RightSidebarProps) {
  const { locale, t } = useI18n();

  return (
    <aside
      className={styles.aside}
      aria-label={
        locale === 'en' ? 'West Java map and statistics' : 'Peta dan statistik Jawa Barat'
      }
    >
      <SectionErrorBoundary
        title={t.errors.genericTitle}
        description={t.errors.genericBody}
        retryLabel={t.errors.retry}
      >
        <section className={styles.widget}>
          <div className={styles.widgetHead}>
            <h2 className={styles.widgetTitle}>{t.map.miniTitle}</h2>
            <Link href="/peta" className={styles.widgetLink}>
              {t.map.viewFullMap} →
            </Link>
          </div>
          <WestJavaTileMap3D regions={regions} variant="mini" />
        </section>
      </SectionErrorBoundary>

      <section className={styles.widget}>
        <div className={styles.widgetHead}>
          <h2 className={styles.widgetTitle}>{t.nav.stats}</h2>
          <Link href="/statistik" className={styles.widgetLink}>
            {t.map.viewFullMap} →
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

        <p className={styles.honestNote}>{t.stats.realDataOnlyNote}</p>
      </section>

      <footer className={styles.footer}>
        <Link href="/aturan" className={styles.footerLink}>
          {t.nav.rules}
        </Link>
        <span aria-hidden="true">·</span>
        <Link href="/pengaturan" className={styles.footerLink}>
          {t.nav.settings}
        </Link>
        <span aria-hidden="true">·</span>
        <span>© {t.appName}</span>
      </footer>
    </aside>
  );
}
