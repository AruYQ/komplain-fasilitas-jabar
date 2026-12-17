'use client';

import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import type { CategorySlug } from '@/lib/constants';
import type { StatisticsPayload, StatusBreakdown } from '@/features/reports/types';
import { formatHonestResolution, formatTrendDelta } from '@/lib/format';
import { useI18n } from '@/lib/preferences-store';
import styles from './StatsPageView.module.css';

type RegionSortKey = 'active' | 'total' | 'rating' | 'name';
type StatusSliceKey = keyof StatusBreakdown;

const CATEGORY_COLORS: Record<CategorySlug, string> = {
  'jalan-trotoar': 'var(--accent)',
  'lampu-jalan': '#d97706',
  'drainase-banjir': '#0284c7',
  sampah: '#65a30d',
  'air-bersih': '#0891b2',
  transportasi: '#7c3aed',
  'ruang-publik': 'var(--brand)',
  'layanan-publik': '#db2777',
  lainnya: '#64748b',
};

const STATUS_SLICE_META: ReadonlyArray<{
  key: StatusSliceKey;
  colorVar: string;
  labelId: string;
  labelEn: string;
}> = [
  { key: 'baru', colorVar: 'var(--status-baru)', labelId: 'Baru', labelEn: 'New' },
  {
    key: 'ditinjau',
    colorVar: 'var(--status-terverifikasi)',
    labelId: 'Ditinjau',
    labelEn: 'Reviewed',
  },
  {
    key: 'diproses',
    colorVar: 'var(--status-ditangani)',
    labelId: 'Diproses',
    labelEn: 'In Progress',
  },
  { key: 'selesai', colorVar: 'var(--status-selesai)', labelId: 'Selesai', labelEn: 'Resolved' },
];

export function StatsPageView({ data: initialData }: { data: StatisticsPayload }) {
  const { locale, t } = useI18n();

  const [activeData, setActiveData] = useState<StatisticsPayload>(initialData);
  const [includeSeed, setIncludeSeed] = useState<boolean>(initialData.includeSeed);
  const [isLoadingPreview, setIsLoadingPreview] = useState<boolean>(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [sortBy, setSortBy] = useState<RegionSortKey>('active');
  const [showMethodology, setShowMethodology] = useState<boolean>(false);
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);
  const [activeStatusKey, setActiveStatusKey] = useState<StatusSliceKey | null>(null);

  const previewCacheRef = useRef<StatisticsPayload | null>(null);
  const requestIdRef = useRef<number>(0);

  async function handleTogglePreview(nextIncludeSeed: boolean) {
    const reqId = ++requestIdRef.current;
    setPreviewError(null);
    setIncludeSeed(nextIncludeSeed);

    if (!nextIncludeSeed) {
      setIsLoadingPreview(false);
      setActiveData(initialData);
      setHoveredBarIdx(null);
      setActiveStatusKey(null);
      return;
    }

    if (previewCacheRef.current) {
      setIsLoadingPreview(false);
      setActiveData(previewCacheRef.current);
      setHoveredBarIdx(null);
      setActiveStatusKey(null);
      return;
    }

    setIsLoadingPreview(true);
    try {
      const response = await fetch('/api/stats?includeSeed=true', {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const payload = (await response.json()) as StatisticsPayload & {
        seedIncluded?: boolean;
        dataScope?: string;
      };
      if (reqId !== requestIdRef.current) return;
      // Only present this as example preview when the API confirms seed scope;
      // otherwise treat it as an error instead of mislabelling real data.
      if (!payload.includeSeed && !payload.seedIncluded) {
        throw new Error('seed scope missing');
      }
      previewCacheRef.current = payload;
      setActiveData(payload);
      setHoveredBarIdx(null);
      setActiveStatusKey(null);
    } catch {
      if (reqId !== requestIdRef.current) return;
      setIncludeSeed(false);
      setActiveData(initialData);
      setPreviewError(
        locale === 'en'
          ? 'Could not load example preview data. Please try again.'
          : 'Gagal memuat data contoh pratinjau. Silakan coba lagi.',
      );
    } finally {
      if (reqId === requestIdRef.current) {
        setIsLoadingPreview(false);
      }
    }
  }

  const sortedRegions = useMemo(
    () =>
      [...activeData.regions].sort((a, b) => {
        if (sortBy === 'name') {
          return a.regionDisplayName.localeCompare(b.regionDisplayName);
        }
        if (sortBy === 'total') {
          return b.totalReports - a.totalReports || b.activeReports - a.activeReports;
        }
        if (sortBy === 'rating') {
          const aHas = a.ratingAvg !== null && a.ratingCount > 0;
          const bHas = b.ratingAvg !== null && b.ratingCount > 0;
          if (aHas && !bHas) return -1;
          if (!aHas && bHas) return 1;
          if (aHas && bHas && a.ratingAvg !== null && b.ratingAvg !== null) {
            if (b.ratingAvg !== a.ratingAvg) return b.ratingAvg - a.ratingAvg;
            if (b.ratingCount !== a.ratingCount) return b.ratingCount - a.ratingCount;
          }
          return b.totalReports - a.totalReports;
        }
        return b.activeReports - a.activeReports || b.totalReports - a.totalReports;
      }),
    [activeData.regions, sortBy],
  );

  const sortedCategories = useMemo(
    () =>
      [...activeData.categories].sort(
        (a, b) =>
          b.totalReports - a.totalReports ||
          b.activeReports - a.activeReports ||
          a.name.localeCompare(b.name),
      ),
    [activeData.categories],
  );

  // Status breakdown donut computations
  const statusTotal =
    activeData.statusBreakdown.baru +
    activeData.statusBreakdown.ditinjau +
    activeData.statusBreakdown.diproses +
    activeData.statusBreakdown.selesai;

  const donutSize = 164;
  const donutCenter = donutSize / 2;
  const donutRadius = 58;
  const donutCircumference = 2 * Math.PI * donutRadius;

  const donutSlices = useMemo(() => {
    const nonZeroCount = STATUS_SLICE_META.filter(
      (item) => activeData.statusBreakdown[item.key] > 0,
    ).length;
    const gap = nonZeroCount > 1 ? 2.5 : 0;

    return STATUS_SLICE_META.reduce<
      Array<{
        key: StatusSliceKey;
        label: string;
        colorVar: string;
        count: number;
        pct: number;
        dashLength: number;
        dashOffset: number;
      }>
    >((acc, item) => {
      const count = activeData.statusBreakdown[item.key];
      const pct = statusTotal > 0 ? Math.round((count / statusTotal) * 100) : 0;
      const rawLength = statusTotal > 0 ? (count / statusTotal) * donutCircumference : 0;
      const dashLength = count > 0 ? Math.max(2, rawLength - gap) : 0;
      const prevCumulative = acc.reduce(
        (sum, s) => sum + (statusTotal > 0 ? (s.count / statusTotal) * donutCircumference : 0),
        0,
      );
      acc.push({
        key: item.key,
        label: locale === 'en' ? item.labelEn : item.labelId,
        colorVar: item.colorVar,
        count,
        pct,
        dashLength,
        dashOffset: -prevCumulative,
      });
      return acc;
    }, []);
  }, [activeData.statusBreakdown, donutCircumference, locale, statusTotal]);

  const focusedSlice =
    activeStatusKey !== null
      ? (donutSlices.find((slice) => slice.key === activeStatusKey) ?? null)
      : null;

  // 30-day trend chart geometry
  const rawMaxTrend = Math.max(0, ...activeData.trend30d.map((pt) => pt.count));
  const maxTrend = Math.max(1, rawMaxTrend);
  const midTrend = Math.round(maxTrend / 2);
  const maxCat = Math.max(1, ...sortedCategories.map((c) => c.totalReports));

  const pointCount = Math.max(1, activeData.trend30d.length);
  const plotLeft = 32;
  const plotRight = 428;
  const plotTop = 20;
  const plotBottom = 132;
  const plotWidth = plotRight - plotLeft;
  const plotHeight = plotBottom - plotTop;
  const slotWidth = plotWidth / pointCount;
  const barWidth = Math.min(22, Math.max(8, Math.round(slotWidth * 0.52)));

  const trendPointsCoords = useMemo(
    () =>
      activeData.trend30d.map((point, idx) => {
        const cx = plotLeft + idx * slotWidth + slotWidth / 2;
        const barH =
          point.count === 0 ? 4 : Math.max(8, Math.round((point.count / maxTrend) * plotHeight));
        const y = plotBottom - barH;
        return { cx, y, barH, point };
      }),
    [activeData.trend30d, maxTrend, plotBottom, plotHeight, plotLeft, slotWidth],
  );

  const areaPath = useMemo(() => {
    if (rawMaxTrend === 0 || trendPointsCoords.length < 2) return null;
    const first = trendPointsCoords[0];
    const last = trendPointsCoords[trendPointsCoords.length - 1];
    if (!first || !last) return null;
    const lineSegments = trendPointsCoords
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.cx.toFixed(1)} ${pt.y.toFixed(1)}`)
      .join(' ');
    return `${lineSegments} L ${last.cx.toFixed(1)} ${plotBottom} L ${first.cx.toFixed(1)} ${plotBottom} Z`;
  }, [plotBottom, rawMaxTrend, trendPointsCoords]);

  const strokeLinePath = useMemo(() => {
    if (rawMaxTrend === 0 || trendPointsCoords.length < 2) return null;
    return trendPointsCoords
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.cx.toFixed(1)} ${pt.y.toFixed(1)}`)
      .join(' ');
  }, [rawMaxTrend, trendPointsCoords]);

  const hoveredPoint = hoveredBarIdx !== null ? (activeData.trend30d[hoveredBarIdx] ?? null) : null;
  const hoveredTooltipPct =
    hoveredBarIdx !== null
      ? Math.max(
          14,
          Math.min(86, ((plotLeft + hoveredBarIdx * slotWidth + slotWidth / 2) / 440) * 100),
        )
      : 50;

  const kpiLabels =
    locale === 'en'
      ? {
          total: 'Total',
          active: 'Active',
          resolved: 'Resolved',
          rate: 'Resolution',
          rating: 'West Java Rating',
        }
      : {
          total: 'Total',
          active: 'Aktif',
          resolved: 'Selesai',
          rate: 'Rasio Selesai',
          rating: 'Rating Jabar',
        };

  const medianTooltip =
    locale === 'en'
      ? 'Median days to resolution. Shows "—" when fewer than 5 reports are resolved.'
      : 'Median hari hingga selesai. Tampil "—" bila laporan selesai kurang dari 5.';

  const previewCtaLabel =
    locale === 'en' ? 'Preview with Example Data' : 'Lihat Pratinjau dengan Data Contoh';

  return (
    <div className={styles.stack}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>{t.stats.pageTitle}</h1>
          <p className={styles.subtitle}>{t.stats.pageSubtitle}</p>
        </div>

        <div className={styles.previewToggleWrap}>
          <button
            id="stats-preview-seed-switch"
            type="button"
            role="switch"
            aria-checked={includeSeed}
            aria-labelledby="stats-preview-seed-label"
            disabled={isLoadingPreview}
            className={`${styles.switchTrack} ${includeSeed ? styles.switchTrackOn : ''}`}
            onClick={() => void handleTogglePreview(!includeSeed)}
          >
            <span className={styles.switchThumb} aria-hidden="true" />
          </button>
          <label
            id="stats-preview-seed-label"
            htmlFor="stats-preview-seed-switch"
            className={styles.switchLabel}
          >
            {t.stats.previewSeedToggle}
            {isLoadingPreview ? (
              <span className={styles.loadingTag}>
                {locale === 'en' ? ' (loading...)' : ' (memuat...)'}
              </span>
            ) : null}
          </label>
        </div>
      </header>

      {/* Compact honest-data strip + transparent preview badge + Methodology disclosure */}
      <section className={styles.honestStrip} aria-label={t.stats.biasNoticeTitle}>
        <div className={styles.honestBar}>
          <div className={styles.honestLeft}>
            {includeSeed ? (
              <span className={styles.previewBadge} role="status">
                <span className={styles.previewDot} aria-hidden="true" />
                {t.stats.previewSeedActive}
                {t.stats.previewSeedSuffix}
              </span>
            ) : (
              <span className={styles.honestSummary}>
                <span className={styles.honestDot} aria-hidden="true" />
                {locale === 'en'
                  ? 'Real citizen reports only · Empty region ≠ no issues'
                  : 'Hanya laporan warga nyata · Wilayah kosong ≠ tanpa kerusakan'}
              </span>
            )}
          </div>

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

      {previewError ? (
        <div className={styles.errorBanner} role="alert">
          {previewError}
        </div>
      ) : null}

      {/* Inline CTA when real-only mode has 0 reports */}
      {!includeSeed && activeData.summary.totalReports === 0 ? (
        <div className={styles.emptyRealBanner}>
          <p className={styles.emptyRealText}>{t.stats.noRealReportsYet}</p>
          <div className={styles.emptyRealActions}>
            <Link href="/lapor" className={styles.ctaBtn}>
              + {t.stats.noRealReportsCta}
            </Link>
            <button
              type="button"
              className={styles.secondaryCtaBtn}
              disabled={isLoadingPreview}
              onClick={() => void handleTogglePreview(true)}
            >
              {previewCtaLabel}
            </button>
          </div>
        </div>
      ) : null}

      <div
        className={`${styles.dashboardBody} ${isLoadingPreview ? styles.dashboardLoading : ''}`}
        aria-busy={isLoadingPreview}
      >
        {/* 5-column responsive KPI bar */}
        <section
          className={styles.kpiBar}
          aria-label={
            locale === 'en' ? 'West Java Provincial Summary' : 'Ringkasan Provinsi Jawa Barat'
          }
        >
          <div className={styles.kpiCell}>
            <span className={styles.kpiLabel}>{kpiLabels.total}</span>
            <span className={`${styles.kpiVal} mono`}>{activeData.summary.totalReports}</span>
          </div>

          <div className={styles.kpiCell}>
            <span className={styles.kpiLabel}>{kpiLabels.active}</span>
            <span className={`${styles.kpiValAccent} mono`}>
              {activeData.summary.activeReports}
            </span>
          </div>

          <div className={styles.kpiCell}>
            <span className={styles.kpiLabel}>{kpiLabels.resolved}</span>
            <span className={`${styles.kpiValBrand} mono`}>
              {activeData.summary.resolvedReports}
            </span>
          </div>

          <div className={styles.kpiCell}>
            <span className={styles.kpiLabel}>{kpiLabels.rate}</span>
            {activeData.summary.totalReports === 0 ? (
              <span className={styles.kpiSubMeta}>{formatHonestResolution(0, 0, locale)}</span>
            ) : activeData.summary.totalReports < 5 ? (
              <>
                <span className={styles.kpiRatioCount}>
                  <span className="mono">{activeData.summary.resolvedReports}</span>
                  {locale === 'en' ? ' of ' : ' dari '}
                  <span className="mono">{activeData.summary.totalReports}</span>
                </span>
                <span className={styles.kpiSubMeta}>
                  {locale === 'en' ? 'resolved' : 'selesai'}
                </span>
              </>
            ) : (
              <span className={`${styles.kpiVal} mono`}>
                {formatHonestResolution(
                  activeData.summary.resolvedReports,
                  activeData.summary.totalReports,
                  locale,
                )}
              </span>
            )}
          </div>

          <div className={`${styles.kpiCell} ${styles.kpiCellRating}`}>
            <span className={styles.kpiLabel}>{kpiLabels.rating}</span>
            {activeData.averageProvinceRating !== null ? (
              <div className={styles.kpiRatingGroup}>
                <span className={`${styles.kpiValRating} mono`}>
                  <span className={styles.starIcon} aria-hidden="true">
                    ★
                  </span>
                  {activeData.averageProvinceRating.toLocaleString(
                    locale === 'en' ? 'en-US' : 'id-ID',
                    {
                      minimumFractionDigits: 1,
                      maximumFractionDigits: 1,
                    },
                  )}
                  <span className={styles.kpiRatingScale}>/5</span>
                </span>
                <span className={styles.kpiSubMeta}>
                  {t.rating.votesCount(activeData.totalProvinceRatings)}
                </span>
              </div>
            ) : (
              <div className={styles.kpiRatingGroup}>
                <span className={`${styles.kpiValMuted} mono`}>—</span>
                <span className={styles.kpiSubMeta}>{t.rating.noRatingsYet}</span>
              </div>
            )}
          </div>
        </section>

        {/* Row 1: Interactive Status Breakdown Donut + Upgraded 30-Day Trend Chart */}
        <div className={styles.chartsTopGrid}>
          {/* Interactive SVG Donut Chart */}
          <section className={`${styles.panel} ${styles.statusPanel}`}>
            <div className={styles.panelHeader}>
              <h2 className={styles.panelTitle}>{t.stats.statusBreakdown}</h2>
              <span className={styles.panelMeta}>{t.feed.resultsCount(statusTotal)}</span>
            </div>

            <div className={styles.donutLayout}>
              <div className={styles.donutSvgWrap}>
                <svg
                  viewBox={`0 0 ${donutSize} ${donutSize}`}
                  className={styles.donutSvg}
                  role="img"
                  aria-label={t.stats.statusBreakdown}
                  onMouseLeave={() => setActiveStatusKey(null)}
                >
                  {/* Base neutral track ring */}
                  <circle
                    cx={donutCenter}
                    cy={donutCenter}
                    r={donutRadius}
                    fill="none"
                    className={styles.donutTrack}
                    strokeWidth={18}
                  />

                  {statusTotal > 0
                    ? donutSlices.map((slice) => {
                        if (slice.count === 0) return null;
                        const isFocused = activeStatusKey === slice.key;
                        const isDimmed = activeStatusKey !== null && !isFocused;
                        return (
                          <circle
                            key={slice.key}
                            cx={donutCenter}
                            cy={donutCenter}
                            r={donutRadius}
                            fill="none"
                            stroke={slice.colorVar}
                            strokeWidth={isFocused ? 22 : 18}
                            strokeDasharray={`${slice.dashLength} ${donutCircumference}`}
                            strokeDashoffset={slice.dashOffset}
                            transform={`rotate(-90 ${donutCenter} ${donutCenter})`}
                            className={styles.donutSlice}
                            style={{ opacity: isDimmed ? 0.35 : 1 }}
                            tabIndex={0}
                            role="button"
                            aria-label={`${slice.label}: ${slice.count}${statusTotal >= 5 ? ` (${slice.pct}%)` : ''}`}
                            onMouseEnter={() => setActiveStatusKey(slice.key)}
                            onFocus={() => setActiveStatusKey(slice.key)}
                            onBlur={() =>
                              setActiveStatusKey((prev) => (prev === slice.key ? null : prev))
                            }
                          />
                        );
                      })
                    : null}
                </svg>

                {/* Center donut readout */}
                <div className={styles.donutCenterText} aria-live="polite">
                  {statusTotal === 0 ? (
                    <>
                      <span className={`${styles.donutCenterVal} mono`}>0</span>
                      <span className={styles.donutCenterLabel}>
                        {locale === 'en' ? 'No data' : 'Belum ada data'}
                      </span>
                    </>
                  ) : focusedSlice ? (
                    <>
                      <span className={`${styles.donutCenterVal} mono`}>{focusedSlice.count}</span>
                      {statusTotal >= 5 ? (
                        <span className={`${styles.donutCenterPct} mono`}>{focusedSlice.pct}%</span>
                      ) : null}
                      <span className={styles.donutCenterLabel}>{focusedSlice.label}</span>
                    </>
                  ) : (
                    <>
                      <span className={`${styles.donutCenterVal} mono`}>{statusTotal}</span>
                      <span className={styles.donutCenterLabel}>
                        {locale === 'en' ? 'Total reports' : 'Total laporan'}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Interactive legend list */}
              <ul className={styles.donutLegend}>
                {donutSlices.map((slice) => {
                  const isFocused = activeStatusKey === slice.key;
                  return (
                    <li key={slice.key}>
                      <button
                        type="button"
                        className={`${styles.legendBtn} ${isFocused ? styles.legendBtnActive : ''}`}
                        onMouseEnter={() => setActiveStatusKey(slice.key)}
                        onMouseLeave={() => setActiveStatusKey(null)}
                        onFocus={() => setActiveStatusKey(slice.key)}
                        onBlur={() =>
                          setActiveStatusKey((prev) => (prev === slice.key ? null : prev))
                        }
                      >
                        <span className={styles.legendLeft}>
                          <span
                            className={styles.legendDot}
                            style={{ backgroundColor: slice.colorVar }}
                            aria-hidden="true"
                          />
                          <span className={styles.legendLabel}>{slice.label}</span>
                        </span>
                        <span className={`${styles.legendNums} mono`}>
                          <strong>{slice.count}</strong>
                          {statusTotal >= 5 ? (
                            <span className={styles.legendPct}>{slice.pct}%</span>
                          ) : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>

          {/* Upgraded 30-day trend SVG chart with area gradient + pill bars + tooltip */}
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
                <defs>
                  <linearGradient id="statsTrendAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--brand)" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="var(--brand)" stopOpacity="0.01" />
                  </linearGradient>
                </defs>

                {/* Soft horizontal gridlines */}
                <g aria-hidden="true">
                  <line
                    x1={plotLeft}
                    y1={plotTop}
                    x2={plotRight}
                    y2={plotTop}
                    className={styles.gridLine}
                  />
                  <text
                    x={plotLeft - 6}
                    y={plotTop + 3}
                    textAnchor="end"
                    className={styles.gridTick}
                  >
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

                {/* Subtle area gradient & trend polyline */}
                {areaPath ? (
                  <path d={areaPath} fill="url(#statsTrendAreaGrad)" aria-hidden="true" />
                ) : null}
                {strokeLinePath ? (
                  <path
                    d={strokeLinePath}
                    fill="none"
                    className={styles.trendLine}
                    aria-hidden="true"
                  />
                ) : null}

                {/* Pill bars + hover hit columns */}
                {trendPointsCoords.map(({ cx, y, barH, point }, idx) => {
                  const barX = cx - barWidth / 2;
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
                      <rect
                        x={plotLeft + idx * slotWidth}
                        y={plotTop - 4}
                        width={slotWidth}
                        height={plotHeight + 28}
                        fill="transparent"
                      />
                      {isHovered ? (
                        <line
                          x1={cx}
                          y1={plotTop}
                          x2={cx}
                          y2={plotBottom}
                          className={styles.hoverGuideLine}
                        />
                      ) : null}
                      <rect
                        x={barX}
                        y={y}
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
                      {isHovered && point.count > 0 ? (
                        <circle cx={cx} cy={y} r={3.5} className={styles.hoverDot} />
                      ) : null}
                      <text
                        x={cx}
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
        </div>

        {/* Row 2: Color-coded 9 Facility Categories Breakdown */}
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <h2 className={styles.panelTitle}>{t.stats.categoryDistribution}</h2>
            <span className={styles.panelMeta}>
              {locale === 'en'
                ? 'Click category to filter feed'
                : 'Klik kategori untuk saring feed'}
            </span>
          </div>

          <ul className={styles.catGrid}>
            {sortedCategories.map((cat) => {
              const pct =
                activeData.summary.totalReports > 0 && cat.totalReports > 0
                  ? Math.max(4, Math.round((cat.totalReports / maxCat) * 100))
                  : 0;
              const catColor = CATEGORY_COLORS[cat.slug];
              return (
                <li key={cat.slug} className={styles.catItem}>
                  <Link href={`/?kategori=${cat.slug}`} className={styles.catLink}>
                    <div className={styles.catTop}>
                      <span className={styles.catNameWrap}>
                        <span
                          className={styles.catDot}
                          style={{ backgroundColor: catColor }}
                          aria-hidden="true"
                        />
                        <span className={styles.catName}>{t.categories[cat.slug]}</span>
                      </span>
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
                      <div
                        className={styles.barFill}
                        style={{
                          width: `${pct}%`,
                          backgroundColor: cat.totalReports > 0 ? catColor : 'transparent',
                        }}
                      />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Row 3: 27-Region Leaderboard & Rating Table */}
        <section className={styles.tablePanel}>
          <div className={styles.tableHeadRow}>
            <h2 className={styles.panelTitle}>{t.stats.rankingRegions}</h2>
            <div
              className={styles.segmented}
              role="group"
              aria-label={locale === 'en' ? 'Sort regions' : 'Urutkan wilayah'}
            >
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
                className={`${styles.segBtn} ${sortBy === 'rating' ? styles.segBtnActive : ''}`}
                aria-pressed={sortBy === 'rating'}
                onClick={() => setSortBy('rating')}
              >
                Rating ★
              </button>
              <button
                type="button"
                className={`${styles.segBtn} ${sortBy === 'name' ? styles.segBtnActive : ''}`}
                aria-pressed={sortBy === 'name'}
                onClick={() => setSortBy('name')}
              >
                {locale === 'en' ? 'Name' : 'Nama'}
              </button>
            </div>
          </div>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{locale === 'en' ? 'Regency / City' : 'Kabupaten / Kota'}</th>
                  <th className={styles.numCol}>{t.stats.ratingCol}</th>
                  <th className={styles.numCol}>{kpiLabels.active}</th>
                  <th className={styles.numCol}>{kpiLabels.resolved}</th>
                  <th className={styles.numCol}>{locale === 'en' ? 'Ratio' : 'Rasio'}</th>
                  <th className={styles.numCol}>{locale === 'en' ? '30d Trend' : 'Tren 30h'}</th>
                  <th className={styles.numCol}>
                    <span className={styles.thTooltip} title={medianTooltip}>
                      {locale === 'en' ? 'Median Days' : 'Median Hari'}{' '}
                      <span aria-hidden="true">ⓘ</span>
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sortedRegions.map((reg) => {
                  const hasReports = reg.totalReports > 0;
                  const hasRating = reg.ratingAvg !== null && reg.ratingCount > 0;
                  const isCompletelyEmpty = !hasReports && !hasRating;

                  return (
                    <tr
                      key={reg.regionSlug}
                      className={isCompletelyEmpty ? styles.rowEmpty : undefined}
                    >
                      <td>
                        <Link href={`/daerah/${reg.regionSlug}`} className={styles.regionLink}>
                          {reg.regionDisplayName}
                        </Link>
                        {hasReports && reg.dominantCategoryName ? (
                          <span className={styles.regionSub}>{reg.dominantCategoryName}</span>
                        ) : null}
                      </td>

                      <td className={`${styles.numCol} mono`}>
                        {hasRating && reg.ratingAvg !== null ? (
                          <span className={styles.ratingCell}>
                            <span className={styles.starIcon} aria-hidden="true">
                              ★
                            </span>
                            <span className={styles.ratingScore}>{reg.ratingAvg.toFixed(1)}</span>
                            <span className={styles.ratingCount}>({reg.ratingCount})</span>
                          </span>
                        ) : (
                          <span className={styles.mutedDash}>—</span>
                        )}
                      </td>

                      <td className={`${styles.numCol} mono`}>
                        {!hasReports ? (
                          <span className={styles.mutedDash}>—</span>
                        ) : (
                          <span className={reg.activeReports > 0 ? styles.numAccent : undefined}>
                            {reg.activeReports}
                          </span>
                        )}
                      </td>

                      <td className={`${styles.numCol} mono`}>
                        {!hasReports ? (
                          <span className={styles.mutedDash}>—</span>
                        ) : (
                          <span className={reg.resolvedReports > 0 ? styles.numBrand : undefined}>
                            {reg.resolvedReports}
                          </span>
                        )}
                      </td>

                      <td className={`${styles.numCol} mono`}>
                        <span className={!hasReports ? styles.mutedText : undefined}>
                          {formatHonestResolution(reg.resolvedReports, reg.totalReports, locale)}
                        </span>
                      </td>

                      <td className={`${styles.numCol} mono`}>
                        {!hasReports ? (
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
    </div>
  );
}
