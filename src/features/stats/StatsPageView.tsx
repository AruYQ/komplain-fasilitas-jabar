'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Card, SubtleBox } from '@/components/ui/Primitives';
import type { StatisticsPayload } from '@/features/reports/types';
import { formatHonestResolution, formatTrendDelta } from '@/lib/format';
import { useI18n } from '@/lib/preferences-store';
import styles from './StatsPageView.module.css';

export function StatsPageView({ data }: { data: StatisticsPayload }) {
  const { locale, t } = useI18n();
  const [sortBy, setSortBy] = useState<'active' | 'total' | 'name'>('active');

  const sortedRegions = useMemo(
    () =>
      [...data.regions].sort((a, b) => {
        if (sortBy === 'name') return a.regionDisplayName.localeCompare(b.regionDisplayName);
        if (sortBy === 'total') return b.totalReports - a.totalReports;
        return b.activeReports - a.activeReports || b.totalReports - a.totalReports;
      }),
    [data.regions, sortBy],
  );

  const maxTrend = Math.max(1, ...data.trend30d.map((pt) => pt.count));
  const maxCat = Math.max(1, ...data.categories.map((c) => c.totalReports));

  return (
    <div className={styles.stack}>
      <header className={styles.header}>
        <h1 className={styles.title}>{t.stats.pageTitle}</h1>
        <p className={styles.subtitle}>{t.stats.pageSubtitle}</p>
      </header>

      <SubtleBox className={styles.biasBanner}>
        <strong className={styles.biasTitle}>{t.stats.biasNoticeTitle}</strong>
        <p className={styles.biasBody}>{t.stats.biasNoticeBody}</p>
      </SubtleBox>

      {data.summary.totalReports === 0 ? (
        <Card className={styles.emptyRealCard}>
          <p className={styles.emptyRealText}>{t.stats.noRealReportsYet}</p>
          <Link href="/lapor" className={styles.ctaBtn}>
            + {t.stats.noRealReportsCta}
          </Link>
        </Card>
      ) : null}

      <section className={styles.kpiGrid} aria-label="Ringkasan Provinsi Jawa Barat">
        <Card className={styles.kpiCard}>
          <span className={styles.kpiLabel}>{t.stats.kpiTotal}</span>
          <span className={`${styles.kpiVal} mono`}>{data.summary.totalReports}</span>
        </Card>
        <Card className={styles.kpiCard}>
          <span className={styles.kpiLabel}>{t.stats.kpiActive}</span>
          <span className={`${styles.kpiValAccent} mono`}>{data.summary.activeReports}</span>
        </Card>
        <Card className={styles.kpiCard}>
          <span className={styles.kpiLabel}>{t.stats.kpiResolved}</span>
          <span className={`${styles.kpiValBrand} mono`}>{data.summary.resolvedReports}</span>
        </Card>
        <Card className={styles.kpiCard}>
          <span className={styles.kpiLabel}>{t.stats.kpiRate}</span>
          <span className={`${styles.kpiVal} mono`}>
            {formatHonestResolution(
              data.summary.resolvedReports,
              data.summary.totalReports,
              locale,
            )}
          </span>
        </Card>
      </section>

      <div className={styles.twoCol}>
        {/* 30-day trend SVG bar chart */}
        <Card className={styles.panel}>
          <div>
            <h2 className={styles.panelTitle}>{t.stats.trend30d}</h2>
            <p className={styles.panelHint}>{t.stats.trendHint}</p>
          </div>
          <div className={styles.chartWrap}>
            <svg
              viewBox="0 0 420 150"
              className={styles.chartSvg}
              role="img"
              aria-label={t.stats.trend30d}
            >
              {data.trend30d.map((point, idx) => {
                const barH = Math.round((point.count / maxTrend) * 96);
                const x = 14 + idx * 40;
                const y = 114 - barH;
                return (
                  <g key={point.date}>
                    <rect
                      x={x}
                      y={point.count === 0 ? 110 : y}
                      width="24"
                      height={point.count === 0 ? 4 : barH}
                      rx="4"
                      fill={point.count === 0 ? 'var(--border)' : 'var(--brand)'}
                    />
                    <text
                      x={x + 12}
                      y={Math.max(12, y - 5)}
                      textAnchor="middle"
                      className={styles.chartNum}
                    >
                      {point.count > 0 ? point.count : ''}
                    </text>
                    <text x={x + 12} y="136" textAnchor="middle" className={styles.chartAxis}>
                      {point.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </Card>

        {/* 9 Categories distribution */}
        <Card className={styles.panel}>
          <div>
            <h2 className={styles.panelTitle}>{t.stats.categoryDistribution}</h2>
            <p className={styles.panelHint}>{t.stats.realDataOnlyNote}</p>
          </div>
          <ul className={styles.catList}>
            {data.categories.map((cat) => {
              const pct =
                data.summary.totalReports > 0 ? Math.round((cat.totalReports / maxCat) * 100) : 0;
              return (
                <li key={cat.slug} className={styles.catRow}>
                  <div className={styles.catTop}>
                    <Link href={`/?kategori=${cat.slug}`} className={styles.catName}>
                      {t.categories[cat.slug]}
                    </Link>
                    <span className={`${styles.catCount} mono`}>
                      {cat.totalReports} ({cat.activeReports} aktif)
                    </span>
                  </div>
                  <div className={styles.barTrack} aria-hidden="true">
                    <div className={styles.barFill} style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      {/* Full 27 West Java Regions Indicator Table */}
      <Card className={styles.panel}>
        <div className={styles.tableHeadRow}>
          <div>
            <h2 className={styles.panelTitle}>{t.stats.rankingRegions}</h2>
            <p className={styles.panelHint}>{t.stats.smallSampleNote}</p>
          </div>
          <div className={styles.sortBtns}>
            <button
              type="button"
              className={`${styles.sortChip} ${sortBy === 'active' ? styles.sortChipActive : ''}`}
              onClick={() => setSortBy('active')}
            >
              Aktif
            </button>
            <button
              type="button"
              className={`${styles.sortChip} ${sortBy === 'total' ? styles.sortChipActive : ''}`}
              onClick={() => setSortBy('total')}
            >
              Total
            </button>
            <button
              type="button"
              className={`${styles.sortChip} ${sortBy === 'name' ? styles.sortChipActive : ''}`}
              onClick={() => setSortBy('name')}
            >
              A–Z
            </button>
          </div>
        </div>

        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Kabupaten / Kota</th>
                <th className={styles.numCol}>{t.map.activeReports}</th>
                <th className={styles.numCol}>{t.map.resolutionLabel}</th>
                <th className={styles.numCol}>Tren 30h</th>
                <th className={styles.numCol}>{t.stats.medianDays}</th>
              </tr>
            </thead>
            <tbody>
              {sortedRegions.map((reg) => {
                const isEmpty = reg.totalReports === 0;
                return (
                  <tr key={reg.regionSlug}>
                    <td>
                      <Link href={`/daerah/${reg.regionSlug}`} className={styles.regionLink}>
                        {reg.regionDisplayName}
                      </Link>
                      <span className={`${styles.regionSub} mono`}>
                        {isEmpty ? t.map.noDataLabel : (reg.dominantCategoryName ?? '—')}
                      </span>
                    </td>
                    <td className={`${styles.numCol} mono`}>{isEmpty ? '—' : reg.activeReports}</td>
                    <td className={`${styles.numCol} mono`}>
                      {formatHonestResolution(reg.resolvedReports, reg.totalReports, locale)}
                    </td>
                    <td className={`${styles.numCol} mono`}>
                      {formatTrendDelta(reg.reportsLast30d, reg.reportsPrev30d, locale)}
                    </td>
                    <td className={`${styles.numCol} mono`}>
                      {reg.medianResolutionDays !== null
                        ? `${reg.medianResolutionDays}h`
                        : t.stats.notEnoughData}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
