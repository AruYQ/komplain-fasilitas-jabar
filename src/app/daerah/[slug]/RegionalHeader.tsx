'use client';

import Link from 'next/link';
import { Button, Card } from '@/components/ui/Primitives';
import type { RegionStatsItem } from '@/features/reports/types';
import { formatHonestResolution } from '@/lib/format';
import { togglePinnedRegion, useI18n, usePreferences } from '@/lib/preferences-store';
import { pushToast } from '@/lib/toast-store';
import styles from './RegionalHeader.module.css';

export function RegionalHeader({ region }: { region: RegionStatsItem }) {
  const prefs = usePreferences();
  const { locale, t } = useI18n();
  const isPinned = prefs.pinnedRegions.includes(region.regionSlug);

  return (
    <Card className={styles.banner}>
      <div className={styles.topRow}>
        <div>
          <span className={`${styles.code} mono`}>j/{region.regionSlug} · Jawa Barat</span>
          <h1 className={styles.title}>{region.regionDisplayName}</h1>
        </div>

        <div className={styles.actions}>
          <Button
            variant={isPinned ? 'brand' : 'secondary'}
            size="sm"
            onClick={() => {
              const added = togglePinnedRegion(region.regionSlug);
              pushToast(
                added
                  ? `${region.regionDisplayName} dipantau di sidebar.`
                  : `${region.regionDisplayName} dilepas dari pantauan.`,
              );
            }}
          >
            {isPinned ? `★ ${t.nav.unpinRegion}` : `☆ ${t.nav.pinRegion}`}
          </Button>
          <Link href={`/lapor?daerah=${region.regionSlug}`} className={styles.laporLink}>
            + {t.nav.createReportCta}
          </Link>
        </div>
      </div>

      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span className={`${styles.metricVal} mono`}>{region.totalReports}</span>
          <span className={styles.metricLabel}>{t.map.totalReports}</span>
        </div>
        <div className={styles.metric}>
          <span className={`${styles.metricVal} mono`}>{region.activeReports}</span>
          <span className={styles.metricLabel}>{t.map.activeReports}</span>
        </div>
        <div className={styles.metric}>
          <span className={`${styles.metricVal} mono`}>
            {formatHonestResolution(region.resolvedReports, region.totalReports, locale)}
          </span>
          <span className={styles.metricLabel}>{t.map.resolutionLabel}</span>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricValSmall}>
            {region.dominantCategoryName ?? t.map.noDataLabel}
          </span>
          <span className={styles.metricLabel}>{t.map.dominantCategory}</span>
        </div>
      </div>
    </Card>
  );
}
