'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { StatisticsPayload } from '@/features/reports/types';
import { formatHonestResolution, formatTrendDelta } from '@/lib/format';
import { useI18n } from '@/lib/preferences-store';
import styles from './StatsPageView.module.css';

export function StatsPageView({ data }: { data: StatisticsPayload }) {
  const { locale, t } = useI18n();
  const [sortBy, setSortBy] = useState<'active' | 'total' | 'name'>('active');
  const [showMethodology, setShowMethodology] = useState(false);
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);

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
  const midTrend = Math.round(maxTrend / 2);
  const maxCat = Math.max(1, ...data.categories.map((c) => c.totalReports));

  const pointCount = Math.max(1, data.trend30d.length);
  const plotLeft = 32;
  const plotRight = 428;
  const plotTop = 20;
  const plotBottom = 132;
  const plotWidth = plotRight - plotLeft;
  const plotHeight = plotBottom - plotTop;
  const slotWidth = plotWidth / pointCount;
  const barWidth = Math.min(24, Math.max(10, Math.round(slotWidth * 0.56)));

  const hoveredPoint = hoveredBarIdx !== null ? (data.trend30d[hoveredBarIdx] ?? null) : null;
  const hoveredTooltipPct =
    hoveredBarIdx !== null
      ? Math.max(
          14,
          Math.min(86, ((plotLeft + hoveredBarIdx * slotWidth + slotWidth / 2) / 440) * 100),
        )
      : 50;

  const kpiLabels =
    locale === 'en'
      ? { total: 'Total', active: 'Active', resolved: 'Resolved', rate: 'Ratio' }
      : { total: 'Total', active: 'Aktif', resolved: 'Selesai', rate: 'Rasio' };

  const medianTooltip =
    locale === 'en'
      ? 'Median days to resolution. Shows "—" when fewer than 5 reports are resolved.'
      : 'Median hari hingga selesai. Tampil "—" bila laporan selesai kurang dari 5.';

  return (
    <div className={styles.stack}>
      <header className={styles.header}>
        <h1 className={styles.title}>{t.stats.pageTitle}</h1>
      </header>

      {/* Single compact honest-data strip + on-demand Methodology disclosure */}
      <section className={styles.honestStrip} aria-label={t.stats.biasNoticeTitle}>
        <div className={styles.honestBar}>
          <span className={styles.honestSummary}>
            <span className={styles.honestDot} aria-hidden="true" />
            {locale === 'en'
              ? 'Real citizen reports only · Empty region ≠ no issues'
              : 'Hanya laporan warga nyata · Wilayah kosong ≠ tanpa kerusakan'}
          </span>
          <button
            type="button"
            className={styles.methodBtn}
            aria-expanded={showMethodology}
            onClick={() => setShowMethodology((prev) => !prev)}
          >
            ⓘ {locale === 'en' ? 'Methodology' : 'Metodologi'}
          </button>
        </div>

        {showMethodology ? (
          <div className={styles.methodDrawer}>
            <p className={styles.methodItem}>
              <strong>{t.stats.biasNoticeTitle}:</strong> {t.stats.biasNoticeBody}
            </p>
            <p className={styles.methodItem}>
              {t.stats.realDataOnlyNote} {t.stats.smallSampleNote} {t.statusHonestNote}
            </p>
          </div>
        ) : null}
      </section>

      {data.summary.totalReports === 0 ? (
        <div className={styles.emptyRealBanner}>
          <p className={styles.emptyRealText}>{t.stats.noRealReportsYet}</p>
          <Link href="/lapor" className={styles.ctaBtn}>
            + {t.stats.noRealReportsCta}
          </Link>
        </div>
      ) : null}

      {/* Unified 4-column hairline-divided KPI bar */}
      <section
        className={styles.kpiBar}
        aria-label={
          locale === 'en' ? 'West Java Provincial Summary' : 'Ringkasan Provinsi Jawa Barat'
        }
      >
        <div className={styles.kpiCell}>
          <span className={styles.kpiLabel}>{kpiLabels.total}</span>
          <span className={`${styles.kpiVal} mono`}>{data.summary.totalReports}</span>
        </div>
        <div className={styles.kpiCell}>
          <span className={styles.kpiLabel}>{kpiLabels.active}</span>
          <span className={`${styles.kpiValAccent} mono`}>{data.summary.activeReports}</span>
        </div>
        <div className={styles.kpiCell}>
          <span className={styles.kpiLabel}>{kpiLabels.resolved}</span>
          <span className={`${styles.kpiValBrand} mono`}>{data.summary.resolvedReports}</span>
        </div>
        <div className={styles.kpiCell}>
          <span className={styles.kpiLabel}>{kpiLabels.rate}</span>
          <span className={`${styles.kpiValRatio} mono`}>
            {formatHonestResolution(
              data.summary.resolvedReports,
              data.summary.totalReports,
              locale,
            )}
          </span>
        </div>
      </section>

      <div className={styles.twoCol}>
        {/* 30-day trend SVG pill-bar chart with soft gridlines & hover tooltip */}
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <h2 className={styles.panelTitle}>{t.stats.trend30d}</h2>
            <span className={`${styles.panelMeta} mono`}>
              {locale === 'en' ? '30d' : '30 hari'}
            </span>
          </div>

          <div className={styles.chartWrap}>
            {hoveredPoint ? (
              <div
                className={styles.chartTooltip}
                style={{ left: `${hoveredTooltipPct}%` }}
                role="status"
                aria-live="polite"
              >
                <span className={styles.tooltipDate}>{hoveredPoint.label}</span>
                <strong className={`${styles.tooltipVal} mono`}>
                  {t.feed.resultsCount(hoveredPoint.count)}
                </strong>
              </div>
            ) : null}

            <svg
              viewBox="0 0 440 162"
              className={styles.chartSvg}
              role="img"
              aria-label={t.stats.trend30d}
              onMouseLeave={() => setHoveredBarIdx(null)}
            >
              {/* Soft horizontal gridlines */}
              <g aria-hidden="true">
                <line
                  x1={plotLeft}
                  y1={plotTop}
                  x2={plotRight}
                  y2={plotTop}
                  className={styles.gridLine}
                />
                <text x={plotLeft - 6} y={plotTop + 3} textAnchor="end" className={styles.gridTick}>
                  {maxTrend}
                </text>

                {midTrend > 0 && midTrend < maxTrend ? (
                  <>
                    <line
                      x1={plotLeft}
                      y1={plotTop + plotHeight / 2}
                      x2={plotRight}
                      y2={plotTop + plotHeight / 2}
                      className={styles.gridLine}
                    />
                    <text
                      x={plotLeft - 6}
                      y={plotTop + plotHeight / 2 + 3}
                      textAnchor="end"
                      className={styles.gridTick}
                    >
                      {midTrend}
                    </text>
                  </>
                ) : null}

                <line
                  x1={plotLeft}
                  y1={plotBottom}
                  x2={plotRight}
                  y2={plotBottom}
                  className={styles.gridLineBase}
                />
                <text
                  x={plotLeft - 6}
                  y={plotBottom + 3}
                  textAnchor="end"
                  className={styles.gridTick}
                >
                  0
                </text>
              </g>

              {data.trend30d.map((point, idx) => {
                const centerX = plotLeft + idx * slotWidth + slotWidth / 2;
                const barX = centerX - barWidth / 2;
                const barH =
                  point.count === 0
                    ? 4
                    : Math.max(8, Math.round((point.count / maxTrend) * plotHeight));
                const barY = plotBottom - barH;
                const isHovered = hoveredBarIdx === idx;

                return (
                  <g
                    key={point.date}
                    className={styles.barGroup}
                    tabIndex={0}
                    role="button"
                    aria-label={`${point.label}: ${t.feed.resultsCount(point.count)}`}
                    onMouseEnter={() => setHoveredBarIdx(idx)}
                    onFocus={() => setHoveredBarIdx(idx)}
                    onBlur={() => setHoveredBarIdx((prev) => (prev === idx ? null : prev))}
                  >
                    {/* Transparent hit target column for effortless hover */}
                    <rect
                      x={plotLeft + idx * slotWidth}
                      y={plotTop - 4}
                      width={slotWidth}
                      height={plotHeight + 28}
                      fill="transparent"
                    />
                    <rect
                      x={barX}
                      y={barY}
                      width={barWidth}
                      height={barH}
                      rx={Math.min(6, barWidth / 2)}
                      className={
                        point.count === 0
                          ? styles.barEmpty
                          : isHovered
                            ? styles.barActiveHover
                            : styles.barActive
                      }
                    />
                    <text
                      x={centerX}
                      y={plotBottom + 18}
                      textAnchor="middle"
                      className={isHovered ? styles.chartAxisActive : styles.chartAxis}
                    >
                      {point.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>

        {/* 9 Facility Categories visual horizontal bar list */}
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <h2 className={styles.panelTitle}>{t.stats.categoryDistribution}</h2>
          </div>

          <ul className={styles.catList}>
            {data.categories.map((cat) => {
              const pct =
                data.summary.totalReports > 0 && cat.totalReports > 0
                  ? Math.max(4, Math.round((cat.totalReports / maxCat) * 100))
                  : 0;
              return (
                <li key={cat.slug} className={styles.catItem}>
                  <Link href={`/?kategori=${cat.slug}`} className={styles.catLink}>
                    <div className={styles.catTop}>
                      <span className={styles.catName}>{t.categories[cat.slug]}</span>
                      <span className={`${styles.catCount} mono`}>
                        <strong>{cat.totalReports}</strong>
                        {cat.activeReports > 0 ? (
                          <span className={styles.catActiveTag}>
                            {' '}
                            · {cat.activeReports} {locale === 'en' ? 'active' : 'aktif'}
                          </span>
                        ) : null}
                      </span>
                    </div>
                    <div className={styles.barTrack} aria-hidden="true">
                      <div className={styles.barFill} style={{ width: `${pct}%` }} />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {/* Clean 27 West Java Regions Indicator Table */}
      <section className={styles.tablePanel}>
        <div className={styles.tableHeadRow}>
          <h2 className={styles.panelTitle}>{t.stats.rankingRegions}</h2>
          <div className={styles.segmented} role="group" aria-label="Sort regions">
            <button
              type="button"
              className={`${styles.segBtn} ${sortBy === 'active' ? styles.segBtnActive : ''}`}
              aria-pressed={sortBy === 'active'}
              onClick={() => setSortBy('active')}
            >
              {locale === 'en' ? 'Active' : 'Aktif'}
            </button>
            <button
              type="button"
              className={`${styles.segBtn} ${sortBy === 'total' ? styles.segBtnActive : ''}`}
              aria-pressed={sortBy === 'total'}
              onClick={() => setSortBy('total')}
            >
              Total
            </button>
            <button
              type="button"
              className={`${styles.segBtn} ${sortBy === 'name' ? styles.segBtnActive : ''}`}
              aria-pressed={sortBy === 'name'}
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
                <th>{locale === 'en' ? 'Regency / City' : 'Kabupaten / Kota'}</th>
                <th className={styles.numCol}>{kpiLabels.active}</th>
                <th className={styles.numCol}>{kpiLabels.rate}</th>
                <th className={styles.numCol}>{locale === 'en' ? '30d Trend' : 'Tren 30h'}</th>
                <th className={styles.numCol}>
                  <span className={styles.thTooltip} title={medianTooltip}>
                    {locale === 'en' ? 'Median' : 'Median'} <span aria-hidden="true">ⓘ</span>
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {sortedRegions.map((reg) => {
                const isEmpty = reg.totalReports === 0;
                return (
                  <tr key={reg.regionSlug} className={isEmpty ? styles.rowEmpty : undefined}>
                    <td>
                      <Link href={`/daerah/${reg.regionSlug}`} className={styles.regionLink}>
                        {reg.regionDisplayName}
                      </Link>
                      {!isEmpty && reg.dominantCategoryName ? (
                        <span className={styles.regionSub}>{reg.dominantCategoryName}</span>
                      ) : null}
                    </td>
                    <td className={`${styles.numCol} mono`}>
                      {isEmpty ? (
                        <span className={styles.mutedDash}>—</span>
                      ) : (
                        <span className={reg.activeReports > 0 ? styles.numAccent : undefined}>
                          {reg.activeReports}
                        </span>
                      )}
                    </td>
                    <td className={`${styles.numCol} mono`}>
                      <span className={isEmpty ? styles.mutedText : undefined}>
                        {formatHonestResolution(reg.resolvedReports, reg.totalReports, locale)}
                      </span>
                    </td>
                    <td className={`${styles.numCol} mono`}>
                      {isEmpty ? (
                        <span className={styles.mutedDash}>—</span>
                      ) : (
                        formatTrendDelta(reg.reportsLast30d, reg.reportsPrev30d, locale)
                      )}
                    </td>
                    <td className={`${styles.numCol} mono`}>
                      {reg.medianResolutionDays !== null ? (
                        `${reg.medianResolutionDays}${locale === 'en' ? 'd' : 'h'}`
                      ) : (
                        <span className={styles.mutedDash} title={medianTooltip}>
                          —
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
