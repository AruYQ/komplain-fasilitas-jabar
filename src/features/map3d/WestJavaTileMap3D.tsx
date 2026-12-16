'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RegionStatsItem } from '@/features/reports/types';
import { formatHonestResolution } from '@/lib/format';
import { useI18n } from '@/lib/preferences-store';
import { useTheme } from '@/lib/theme-store';
import styles from './WestJavaTileMap3D.module.css';

interface WestJavaTileMap3DProps {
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
): { top: string; left: string; right: string } {
  if (region.totalReports === 0) {
    return {
      top: 'var(--map-empty-top)',
      left: 'var(--map-empty-left)',
      right: 'var(--map-empty-right)',
    };
  }

  if (region.activeReports === 0) {
    // All reports in this region are resolved (civic teal tint, calm)
    return isDark
      ? { top: '#2b6b5d', left: '#215449', right: '#183f37' }
      : { top: '#79b8a9', left: '#5da090', right: '#488878' };
  }

  // Active urgency ramp: warm amber -> signal brick/orange-red
  const u = region.normalizedUrgency;
  if (isDark) {
    return {
      top: mixColor([224, 166, 84], [255, 112, 79], u),
      left: mixColor([180, 126, 56], [214, 78, 48], u),
      right: mixColor([136, 92, 38], [166, 54, 30], u),
    };
  }

  return {
    top: mixColor([236, 178, 108], [210, 68, 36], u),
    left: mixColor([204, 146, 78], [176, 48, 22], u),
    right: mixColor([172, 118, 56], [142, 34, 14], u),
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
      { threshold: 0.15 },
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

  const hoveredRegion = useMemo(
    () => regions.find((r) => r.regionSlug === hoveredSlug) ?? null,
    [hoveredSlug, regions],
  );

  const handleSelect = (slug: string) => {
    if (onSelectRegion) {
      onSelectRegion(slug);
    } else {
      router.push(`/daerah/${slug}`);
    }
  };

  // Compute SVG bounding box centered around West Java's 8x5 tile grid
  const originX = 210;
  const originY = 110;
  const viewBox = '0 0 560 355';

  return (
    <div
      ref={containerRef}
      className={`${styles.wrapper} ${variant === 'mini' ? styles.wrapperMini : ''}`}
    >
      <div className={styles.canvasBox}>
        <svg className={styles.svg} viewBox={viewBox} role="img" aria-label={t.map.pageTitle}>
          {/* Subtle West Java geographic compass captions */}
          {variant === 'full' ? (
            <g className={styles.compassGroup} aria-hidden="true">
              <text x="20" y="26" className={styles.compassText}>
                {locale === 'en' ? 'WEST (Bogor / Bekasi)' : 'BARAT (Bogor / Bekasi)'}
              </text>
              <text x="540" y="26" textAnchor="end" className={styles.compassText}>
                {locale === 'en' ? 'NORTH (Pantura)' : 'UTARA (Pantura)'}
              </text>
              <text x="540" y="344" textAnchor="end" className={styles.compassText}>
                {locale === 'en'
                  ? 'EAST / SOUTH (Ciamis / Pangandaran)'
                  : 'TIMUR / SELATAN (Ciamis / Pangandaran)'}
              </text>
            </g>
          ) : null}

          {sortedRegions.map((region, idx) => {
            const cx = originX + (region.tileX - region.tileY) * (halfW + gap);
            const cy = originY + (region.tileX + region.tileY) * (halfH + gap * 0.6);

            const targetHeight =
              region.totalReports === 0
                ? 8
                : region.activeReports === 0
                  ? 13
                  : Math.round(18 + (region.activeReports / maxActive) * 58);

            const h = entered ? targetHeight : 6;
            const isHovered = hoveredSlug === region.regionSlug;
            const isSelected = activeRegionSlug === region.regionSlug;
            const colors = getPrismColors(region, isDark);

            // Top face diamond shifted up by h
            const topY = cy - h;
            const pTop = `${cx},${topY - halfH} ${cx + halfW},${topY} ${cx},${topY + halfH} ${cx - halfW},${topY}`;
            // Left face
            const pLeft = `${cx - halfW},${topY} ${cx},${topY + halfH} ${cx},${cy + halfH} ${cx - halfW},${cy}`;
            // Right face
            const pRight = `${cx + halfW},${topY} ${cx},${topY + halfH} ${cx},${cy + halfH} ${cx + halfW},${cy}`;

            const shortCode = region.regionName.slice(0, 3).toUpperCase();

            return (
              <g
                key={region.regionSlug}
                className={`${styles.tileGroup} ${isHovered || isSelected ? styles.tileElevated : ''}`}
                style={{
                  transitionDelay: entered ? '0ms' : `${Math.min(idx * 14, 280)}ms`,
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
                <polygon
                  points={pTop}
                  fill={colors.top}
                  stroke={isSelected || isHovered ? 'var(--text)' : 'var(--bg)'}
                  strokeWidth={isSelected || isHovered ? 1.6 : 0.75}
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
      </div>

      {/* Live indicator readout bar (hover/focus/tap) — zero layout jump */}
      <div className={styles.readoutBar} aria-live="polite">
        {hoveredRegion ? (
          <div className={styles.readoutGrid}>
            <div>
              <strong className={styles.readoutName}>{hoveredRegion.regionDisplayName}</strong>
              <span className={`${styles.readoutCat} mono`}>
                {hoveredRegion.totalReports === 0
                  ? t.map.noDataLabel
                  : (hoveredRegion.dominantCategoryName ?? t.map.noDataLabel)}
              </span>
            </div>
            <div className={styles.readoutMetrics}>
              <span className="mono">
                {hoveredRegion.totalReports === 0
                  ? t.map.noDataLabel
                  : `${hoveredRegion.activeReports} ${t.map.activeReports.toLowerCase()} · ${formatHonestResolution(
                      hoveredRegion.resolvedReports,
                      hoveredRegion.totalReports,
                      locale,
                    )}`}
              </span>
            </div>
          </div>
        ) : (
          <span className={styles.readoutHint}>{t.map.clickToFilter}</span>
        )}
      </div>

      {variant === 'full' ? (
        <div className={styles.legend}>
          <span className={styles.legendItem}>
            <span className={styles.swatchEmpty} />
            {t.map.legendEmpty}
          </span>
          <span className={styles.legendItem}>
            <span className={styles.swatchLow} />
            {t.map.legendLow}
          </span>
          <span className={styles.legendItem}>
            <span className={styles.swatchHigh} />
            {t.map.legendHigh}
          </span>
        </div>
      ) : null}
    </div>
  );
}
