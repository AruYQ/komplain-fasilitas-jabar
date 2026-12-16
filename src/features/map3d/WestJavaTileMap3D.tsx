'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RegionStatsItem } from '@/features/reports/types';
import { formatHonestResolution } from '@/lib/format';
import { useI18n } from '@/lib/preferences-store';
import { useTheme } from '@/lib/theme-store';
import styles from './WestJavaTileMap3D.module.css';

export interface WestJavaTileMap3DProps {
  regions: RegionStatsItem[];
  variant?: 'full' | 'mini';
  activeRegionSlug?: string | null;
  onSelectRegion?: (slug: string) => void;
}

function mixColor(c1: [number, number, number], c2: [number, number, number], t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const r = Math.round(c1[0] + (c2[0] - c1[0]) * clamped);
  const g = Math.round(c1[1] + (c2[1] - c1[1]) * clamped);
  const b = Math.round(c1[2] + (c2[2] - c1[2]) * clamped);
  return `rgb(${r}, ${g}, ${b})`;
}

function getPrismColors(
  region: RegionStatsItem,
  isDark: boolean,
): { top: string; left: string; right: string; bevel: string; ridge: string } {
  if (region.totalReports === 0) {
    return {
      top: 'var(--map-empty-top)',
      left: 'var(--map-empty-left)',
      right: 'var(--map-empty-right)',
      bevel: isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.65)',
      ridge: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(255, 255, 255, 0.3)',
    };
  }

  if (region.activeReports === 0) {
    // All reports in this region are resolved (calm civic teal)
    return isDark
      ? {
          top: '#2e7d6c',
          left: '#226153',
          right: '#18473d',
          bevel: 'rgba(180, 245, 230, 0.28)',
          ridge: 'rgba(180, 245, 230, 0.14)',
        }
      : {
          top: '#6ab5a4',
          left: '#4f9988',
          right: '#3c7d6e',
          bevel: 'rgba(255, 255, 255, 0.5)',
          ridge: 'rgba(255, 255, 255, 0.25)',
        };
  }

  // Active urgency ramp: warm amber -> signal vermilion
  const u = region.normalizedUrgency;
  if (isDark) {
    return {
      top: mixColor([232, 174, 84], [255, 102, 68], u),
      left: mixColor([184, 130, 54], [214, 72, 42], u),
      right: mixColor([136, 94, 36], [164, 48, 26], u),
      bevel: 'rgba(255, 244, 230, 0.34)',
      ridge: 'rgba(255, 235, 215, 0.16)',
    };
  }

  return {
    top: mixColor([242, 180, 92], [216, 62, 28], u),
    left: mixColor([208, 146, 60], [178, 42, 18], u),
    right: mixColor([174, 118, 44], [140, 30, 12], u),
    bevel: 'rgba(255, 255, 255, 0.52)',
    ridge: 'rgba(255, 255, 255, 0.24)',
  };
}

export function WestJavaTileMap3D({
  regions,
  variant = 'full',
  activeRegionSlug = null,
  onSelectRegion,
}: WestJavaTileMap3DProps) {
  const router = useRouter();
  const theme = useTheme();
  const { locale, t } = useI18n();
  const isDark = theme === 'dark';
  const [hoveredSlug, setHoveredSlug] = useState<string | null>(null);
  const [entered, setEntered] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      const id = window.setTimeout(() => setEntered(true), 0);
      return () => window.clearTimeout(id);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setEntered(true);
          observer.disconnect();
        }
      },
      { threshold: 0.1 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const halfW = 34;
  const halfH = 18;
  const gap = 3;

  const sortedRegions = useMemo(
    () =>
      [...regions].sort((a, b) => {
        const depthA = a.tileX + a.tileY;
        const depthB = b.tileX + b.tileY;
        if (depthA !== depthB) return depthA - depthB;
        return a.tileX - b.tileX;
      }),
    [regions],
  );

  const maxActive = useMemo(() => Math.max(1, ...regions.map((r) => r.activeReports)), [regions]);

  const focusedSlug = hoveredSlug ?? activeRegionSlug;
  const focusedRegion = useMemo(
    () => regions.find((r) => r.regionSlug === focusedSlug) ?? null,
    [focusedSlug, regions],
  );

  const handleSelect = (slug: string) => {
    if (onSelectRegion) {
      onSelectRegion(slug);
    } else {
      router.push(`/daerah/${slug}`);
    }
  };

  // Isometric grid centered around West Java's 27-region 8x5 tile layout
  const originX = 224;
  const originY = 114;
  const viewBox = variant === 'mini' ? '56 16 448 330' : '24 0 512 368';

  const shadowFill = isDark ? 'rgba(0, 0, 0, 0.45)' : 'rgba(17, 24, 39, 0.13)';
  const shadowFillActive = isDark ? 'rgba(0, 0, 0, 0.58)' : 'rgba(17, 24, 39, 0.2)';

  const compass =
    locale === 'en' ? { w: 'W', n: 'N', e: 'E', s: 'S' } : { w: 'B', n: 'U', e: 'T', s: 'S' };

  const legendLabels =
    locale === 'en'
      ? { empty: 'Empty', low: 'Low', high: 'High' }
      : { empty: 'Kosong', low: 'Rendah', high: 'Tinggi' };

  return (
    <div
      ref={containerRef}
      className={`${styles.stage} ${variant === 'mini' ? styles.stageMini : ''}`}
    >
      {/* Floating glass legend pill (top-right on full variant) */}
      {variant === 'full' ? (
        <div className={styles.legendPill} aria-label={t.map.pageTitle}>
          <span className={styles.legendItem}>
            <span className={styles.swatchEmpty} />
            {legendLabels.empty}
          </span>
          <span className={styles.legendDot} aria-hidden="true">
            ·
          </span>
          <span className={styles.legendItem}>
            <span className={styles.swatchLow} />
            {legendLabels.low}
          </span>
          <span className={styles.legendDot} aria-hidden="true">
            ·
          </span>
          <span className={styles.legendItem}>
            <span className={styles.swatchHigh} />
            {legendLabels.high}
          </span>
        </div>
      ) : null}

      <svg className={styles.svg} viewBox={viewBox} role="img" aria-label={t.map.pageTitle}>
        {/* Minimal geographic compass marks */}
        {variant === 'full' ? (
          <g className={styles.compassGroup} aria-hidden="true">
            <text x="40" y="28" className={styles.compassMark}>
              {compass.w}
            </text>
            <text x="280" y="20" textAnchor="middle" className={styles.compassMark}>
              {compass.n}
            </text>
            <text x="520" y="274" textAnchor="end" className={styles.compassMark}>
              {compass.e}
            </text>
            <text x="280" y="356" textAnchor="middle" className={styles.compassMark}>
              {compass.s}
            </text>
          </g>
        ) : null}

        {/* Ground plinth drop-shadows (anchored on floor so hovered prisms float above) */}
        <g aria-hidden="true">
          {sortedRegions.map((region) => {
            const cx = originX + (region.tileX - region.tileY) * (halfW + gap);
            const cy = originY + (region.tileX + region.tileY) * (halfH + gap * 0.6);
            const isLifted = focusedSlug === region.regionSlug;
            const sy = cy + 6;
            const sx = cx + 1.5;
            const padW = region.totalReports === 0 ? halfW - 1 : halfW + 1;
            const padH = region.totalReports === 0 ? halfH - 0.5 : halfH + 0.5;
            const pShadow = `${sx},${sy - padH} ${sx + padW},${sy} ${sx},${sy + padH} ${sx - padW},${sy}`;
            return (
              <polygon
                key={`shadow-${region.regionSlug}`}
                points={pShadow}
                fill={isLifted ? shadowFillActive : shadowFill}
                className={styles.plinthShadow}
              />
            );
          })}
        </g>

        {/* Isometric 3D region prisms (27 West Java regencies & cities) */}
        {sortedRegions.map((region, idx) => {
          const cx = originX + (region.tileX - region.tileY) * (halfW + gap);
          const cy = originY + (region.tileX + region.tileY) * (halfH + gap * 0.6);

          const h =
            region.totalReports === 0
              ? 7
              : region.activeReports === 0
                ? 13
                : Math.round(17 + Math.pow(region.activeReports / maxActive, 0.85) * 58);

          const isHovered = hoveredSlug === region.regionSlug;
          const isSelected = activeRegionSlug === region.regionSlug;
          const isElevated = isHovered || isSelected;
          const colors = getPrismColors(region, isDark);

          const topY = cy - h;
          const pTop = `${cx},${topY - halfH} ${cx + halfW},${topY} ${cx},${topY + halfH} ${cx - halfW},${topY}`;
          const pLeft = `${cx - halfW},${topY} ${cx},${topY + halfH} ${cx},${cy + halfH} ${cx - halfW},${cy}`;
          const pRight = `${cx + halfW},${topY} ${cx},${topY + halfH} ${cx},${cy + halfH} ${cx + halfW},${cy}`;
          const bevelPts = `${cx - halfW + 1.5},${topY} ${cx},${topY - halfH + 1} ${cx + halfW - 1.5},${topY}`;

          const shortCode = region.regionName.slice(0, 3).toUpperCase();

          return (
            <g
              key={region.regionSlug}
              className={`${styles.tileGroup} ${entered ? styles.tileEntered : styles.tilePending} ${
                isElevated ? styles.tileElevated : ''
              }`}
              style={{
                transitionDelay: entered ? '0ms' : `${Math.min(idx * 12, 240)}ms`,
              }}
              tabIndex={0}
              role="button"
              aria-label={`${region.regionDisplayName}: ${
                region.totalReports === 0
                  ? t.map.noDataLabel
                  : `${region.activeReports} ${t.map.activeReports.toLowerCase()}`
              }`}
              onMouseEnter={() => setHoveredSlug(region.regionSlug)}
              onMouseLeave={() =>
                setHoveredSlug((prev) => (prev === region.regionSlug ? null : prev))
              }
              onFocus={() => setHoveredSlug(region.regionSlug)}
              onBlur={() => setHoveredSlug((prev) => (prev === region.regionSlug ? null : prev))}
              onClick={() => handleSelect(region.regionSlug)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  handleSelect(region.regionSlug);
                }
              }}
            >
              <polygon points={pLeft} fill={colors.left} />
              <polygon points={pRight} fill={colors.right} />
              <line
                x1={cx}
                y1={topY + halfH}
                x2={cx}
                y2={cy + halfH}
                stroke={colors.ridge}
                strokeWidth="0.8"
                pointerEvents="none"
              />
              <polygon
                points={pTop}
                fill={colors.top}
                stroke={isElevated ? 'var(--text)' : 'var(--bg)'}
                strokeWidth={isElevated ? 1.5 : 0.65}
              />
              <polyline
                points={bevelPts}
                fill="none"
                stroke={colors.bevel}
                strokeWidth="1.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                pointerEvents="none"
              />
              {variant === 'full' ? (
                <text
                  x={cx}
                  y={topY + 3}
                  textAnchor="middle"
                  className={
                    region.totalReports === 0 ? styles.tileCodeEmpty : styles.tileCodeActive
                  }
                >
                  {region.activeReports > 0 ? region.activeReports : shortCode}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>

      {/* Floating glass HUD tooltip pill (bottom-left) — zero layout jump */}
      <div
        className={`${styles.hudPill} ${focusedRegion ? styles.hudVisible : variant === 'mini' ? styles.hudHidden : styles.hudIdle}`}
        aria-live="polite"
      >
        {focusedRegion ? (
          <div className={styles.hudContent}>
            <div className={styles.hudMain}>
              <strong className={styles.hudName}>{focusedRegion.regionDisplayName}</strong>
              <span className={`${styles.hudMeta} mono`}>
                {focusedRegion.totalReports === 0 ? (
                  t.map.noDataLabel
                ) : (
                  <>
                    <span className={styles.hudActive}>
                      {focusedRegion.activeReports} {locale === 'en' ? 'active' : 'aktif'}
                    </span>
                    {' · '}
                    {formatHonestResolution(
                      focusedRegion.resolvedReports,
                      focusedRegion.totalReports,
                      locale,
                    )}
                    {focusedRegion.dominantCategoryName
                      ? ` · ${focusedRegion.dominantCategoryName}`
                      : ''}
                  </>
                )}
              </span>
            </div>
            <span className={styles.hudCue}>{locale === 'en' ? 'Open →' : 'Buka →'}</span>
          </div>
        ) : (
          <span className={styles.hudHint}>{t.map.clickToFilter}</span>
        )}
      </div>
    </div>
  );
}
