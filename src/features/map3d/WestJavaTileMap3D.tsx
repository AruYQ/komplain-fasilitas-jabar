'use client';

import { useRouter } from 'next/navigation';
import { useId, useMemo, useState } from 'react';
import type { RegionStatsItem } from '@/features/reports/types';
import { formatHonestResolution } from '@/lib/format';
import { useI18n } from '@/lib/preferences-store';
import { useTheme } from '@/lib/theme-store';
import {
  WEST_JAVA_GEOMETRIES,
  WEST_JAVA_VIEWBOX,
  WEST_JAVA_WADUK_PATH,
  type WestJavaRegionGeometry,
} from './west-java-geo';
import styles from './WestJavaTileMap3D.module.css';

export interface WestJavaTileMap3DProps {
  regions: RegionStatsItem[];
  variant?: 'full' | 'mini';
  activeRegionSlug?: string | null;
  onSelectRegion?: (slug: string) => void;
}

type Rgb = [number, number, number];

interface RegionPalette {
  top: string;
  sideLight: string;
  sideDark: string;
  stroke: string;
  elevatedStroke: string;
  rimHighlight: string;
}

interface EnclaveLabelConfig {
  dx: number;
  dy: number;
  anchor: 'start' | 'middle' | 'end';
  shortLabel: string;
}

// Custom anchor offsets so Kab. Bogor & Kab. Cirebon count badges never collide with their enclave cities
const KABUPATEN_BADGE_ANCHORS: Partial<Record<string, { x: number; y: number }>> = {
  'kab-bogor': { x: 174, y: 238 },
  'kab-cirebon': { x: 744, y: 318 },
  'kab-bandung-barat': { x: 392, y: 332 },
  'kab-sukabumi': { x: 196, y: 382 },
  'kab-tasikmalaya': { x: 586, y: 492 },
};

// Carefully tuned label placements for the 9 enclave cities (zero collision, especially Cimahi vs Bandung)
const CITY_LABEL_CONFIG: Record<string, EnclaveLabelConfig> = {
  'kota-bekasi': { dx: -13, dy: -7, anchor: 'end', shortLabel: 'Bekasi' },
  'kota-depok': { dx: -13, dy: 4, anchor: 'end', shortLabel: 'Depok' },
  'kota-bogor': { dx: 13, dy: 4, anchor: 'start', shortLabel: 'Bogor' },
  'kota-sukabumi': { dx: 13, dy: 4, anchor: 'start', shortLabel: 'Sukabumi' },
  'kota-cimahi': { dx: -12, dy: -9, anchor: 'end', shortLabel: 'Cimahi' },
  'kota-bandung': { dx: 13, dy: 4, anchor: 'start', shortLabel: 'Bandung' },
  'kota-cirebon': { dx: 13, dy: -6, anchor: 'start', shortLabel: 'Cirebon' },
  'kota-tasikmalaya': { dx: 12, dy: -7, anchor: 'start', shortLabel: 'Tasik' },
  'kota-banjar': { dx: 13, dy: 4, anchor: 'start', shortLabel: 'Banjar' },
};

function mixRgb(a: Rgb, b: Rgb, t: number): string {
  const k = Math.max(0, Math.min(1, t));
  const r = Math.round(a[0] + (b[0] - a[0]) * k);
  const g = Math.round(a[1] + (b[1] - a[1]) * k);
  const bl = Math.round(a[2] + (b[2] - a[2]) * k);
  return `rgb(${r}, ${g}, ${bl})`;
}

function mixThreeRgb(c0: Rgb, c1: Rgb, c2: Rgb, t: number): string {
  const k = Math.max(0, Math.min(1, t));
  if (k <= 0.5) {
    return mixRgb(c0, c1, k * 2);
  }
  return mixRgb(c1, c2, (k - 0.5) * 2);
}

function getRegionPalette(region: RegionStatsItem | undefined, isDark: boolean): RegionPalette {
  // Neutral slate for zero-data regions (NEVER green)
  if (!region || region.totalReports === 0) {
    return {
      top: 'var(--map-empty-top)',
      sideLight: 'var(--map-empty-left)',
      sideDark: 'var(--map-empty-right)',
      stroke: isDark ? 'rgba(220, 232, 245, 0.22)' : 'rgba(255, 255, 255, 0.85)',
      elevatedStroke: isDark ? '#eef2f5' : '#111418',
      rimHighlight: isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.72)',
    };
  }

  // Refined civic emerald-teal when all reports in the region are resolved
  if (region.activeReports === 0) {
    return {
      top: '#2fa889',
      sideLight: '#248b71',
      sideDark: '#1d755f',
      stroke: isDark ? 'rgba(210, 252, 240, 0.44)' : 'rgba(255, 255, 255, 0.82)',
      elevatedStroke: isDark ? '#ffffff' : '#0f1419',
      rimHighlight: 'rgba(225, 255, 246, 0.42)',
    };
  }

  // Vivid 3-stop urgency ramp: warm golden-amber -> vibrant sunset coral -> deep signal vermilion
  const u = Number.isFinite(region.normalizedUrgency)
    ? Math.max(0, Math.min(1, region.normalizedUrgency))
    : 0;

  if (isDark) {
    return {
      top: mixThreeRgb([246, 184, 72], [247, 114, 68], [238, 66, 44], u),
      sideLight: mixThreeRgb([196, 134, 38], [198, 72, 36], [176, 36, 20], u),
      sideDark: mixThreeRgb([146, 94, 22], [148, 46, 20], [124, 20, 10], u),
      stroke: 'rgba(255, 244, 232, 0.42)',
      elevatedStroke: '#ffffff',
      rimHighlight: 'rgba(255, 248, 238, 0.48)',
    };
  }

  return {
    top: mixThreeRgb([245, 178, 68], [240, 106, 62], [212, 46, 26], u),
    sideLight: mixThreeRgb([198, 132, 36], [190, 68, 34], [162, 28, 14], u),
    sideDark: mixThreeRgb([156, 98, 22], [148, 46, 20], [120, 18, 9], u),
    stroke: 'rgba(255, 255, 255, 0.82)',
    elevatedStroke: '#111418',
    rimHighlight: 'rgba(255, 252, 246, 0.55)',
  };
}

function getExtrusionHeight(region: RegionStatsItem | undefined, maxActive: number): number {
  if (!region || region.totalReports === 0) return 3;
  if (region.activeReports === 0) return 6;
  const ratio = maxActive > 0 ? region.activeReports / maxActive : 0;
  return Math.round(8 + Math.min(1, Math.max(0, ratio)) * 20);
}

function getExtrusionSlices(height: number): number[] {
  const step = 2.5;
  const slices: number[] = [];
  for (let dy = 0; dy < height; dy += step) {
    slices.push(Number(dy.toFixed(1)));
  }
  return slices;
}

interface RenderableRegion {
  geo: WestJavaRegionGeometry;
  stats: RegionStatsItem | undefined;
  height: number;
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
  const filterUid = useId().replace(/:/g, '');
  const reliefShadowId = `wj-relief-shadow-${filterUid}`;

  const statsBySlug = useMemo(() => {
    const map = new Map<string, RegionStatsItem>();
    for (const region of regions) {
      map.set(region.regionSlug, region);
    }
    return map;
  }, [regions]);

  const maxActive = useMemo(() => Math.max(1, ...regions.map((r) => r.activeReports)), [regions]);

  // Painter's order: 18 Kabupaten (north->south by cy) first, then Waduk, then 9 enclave Cities on top
  const { kabupatenList, cityList } = useMemo(() => {
    const kab: RenderableRegion[] = [];
    const cities: RenderableRegion[] = [];

    for (const geo of WEST_JAVA_GEOMETRIES) {
      const stats = statsBySlug.get(geo.slug);
      const item: RenderableRegion = {
        geo,
        stats,
        height: getExtrusionHeight(stats, maxActive),
      };
      if (geo.isCity) {
        cities.push(item);
      } else {
        kab.push(item);
      }
    }

    kab.sort((a, b) => a.geo.cy - b.geo.cy);
    cities.sort((a, b) => a.geo.cy - b.geo.cy);

    return { kabupatenList: kab, cityList: cities };
  }, [statsBySlug, maxActive]);

  const focusedSlug = hoveredSlug ?? activeRegionSlug;
  const focusedRegion = useMemo(
    () => (focusedSlug ? (statsBySlug.get(focusedSlug) ?? null) : null),
    [focusedSlug, statsBySlug],
  );

  const handleSelect = (slug: string) => {
    if (onSelectRegion) {
      onSelectRegion(slug);
    } else {
      router.push(`/daerah/${slug}`);
    }
  };

  const viewBox = variant === 'mini' ? '95 20 710 578' : WEST_JAVA_VIEWBOX;

  const legendLabels =
    locale === 'en'
      ? { empty: 'No data', low: 'Low', high: 'High' }
      : { empty: 'Kosong', low: 'Rendah', high: 'Tinggi' };

  const seaLabels =
    locale === 'en'
      ? { north: 'JAVA SEA', south: 'INDIAN OCEAN' }
      : { north: 'LAUT JAWA', south: 'SAMUDRA HINDIA' };

  const renderRegionPrism = (item: RenderableRegion) => {
    const { geo, stats, height } = item;
    const isHovered = hoveredSlug === geo.slug;
    const isSelected = activeRegionSlug === geo.slug;
    const isElevated = isHovered || isSelected;
    const palette = getRegionPalette(stats, isDark);
    const slices = getExtrusionSlices(height);
    const displayName = stats?.regionDisplayName ?? geo.slug;
    const activeCount = stats?.activeReports ?? 0;
    const totalCount = stats?.totalReports ?? 0;

    return (
      <g
        key={geo.slug}
        className={`${styles.regionGroup} ${isElevated ? styles.regionElevated : ''}`}
        tabIndex={0}
        role="button"
        aria-label={`${displayName}: ${
          totalCount === 0
            ? t.map.noDataLabel
            : `${activeCount} ${t.map.activeReports.toLowerCase()}`
        }`}
        onMouseEnter={() => setHoveredSlug(geo.slug)}
        onMouseLeave={() => setHoveredSlug((prev) => (prev === geo.slug ? null : prev))}
        onFocus={() => setHoveredSlug(geo.slug)}
        onBlur={() => setHoveredSlug((prev) => (prev === geo.slug ? null : prev))}
        onClick={() => handleSelect(geo.slug)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            handleSelect(geo.slug);
          }
        }}
      >
        {/* Crisp vertical 3D extrusion side-wall slices from base (dy=0) up to top (dy=-h) */}
        {slices.map((dy, index) => {
          const isLowerWall = index < Math.ceil(slices.length / 2);
          return (
            <path
              key={`${geo.slug}-slice-${dy}`}
              d={geo.path}
              fillRule="evenodd"
              transform={dy === 0 ? undefined : `translate(0, ${-dy})`}
              fill={isLowerWall ? palette.sideDark : palette.sideLight}
              pointerEvents="none"
            />
          );
        })}

        {/* Lit top polygon elevated by -h with crisp hairline stroke */}
        <path
          d={geo.path}
          fillRule="evenodd"
          transform={`translate(0, ${-height})`}
          fill={palette.top}
          stroke={isElevated ? palette.elevatedStroke : palette.stroke}
          strokeWidth={isElevated ? 2.1 : geo.isCity ? 1.25 : 0.9}
          strokeLinejoin="round"
          className={styles.regionTopFace}
        />

        {/* Subtle sunlit top-edge rim when lifted */}
        {isElevated ? (
          <path
            d={geo.path}
            fillRule="evenodd"
            transform={`translate(0, ${-height - 0.6})`}
            fill="none"
            stroke={palette.rimHighlight}
            strokeWidth={0.95}
            strokeLinejoin="round"
            pointerEvents="none"
          />
        ) : null}
      </g>
    );
  };

  return (
    <div
      className={`${styles.stage} ${variant === 'mini' ? styles.stageMini : ''}`}
      data-theme-mode={isDark ? 'dark' : 'light'}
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
        <defs>
          <filter id={reliefShadowId} x="-8%" y="-8%" width="116%" height="120%">
            <feGaussianBlur stdDeviation="5.5" />
          </filter>
        </defs>

        {/* Subtle cartographic sea labels & micro-graticule on full variant */}
        {variant === 'full' ? (
          <g className={styles.seaBackdrop} aria-hidden="true">
            <line x1="60" y1="150" x2="840" y2="150" className={styles.graticuleLine} />
            <line x1="60" y1="330" x2="840" y2="330" className={styles.graticuleLine} />
            <line x1="60" y1="510" x2="840" y2="510" className={styles.graticuleLine} />
            <line x1="250" y1="36" x2="250" y2="584" className={styles.graticuleLine} />
            <line x1="500" y1="36" x2="500" y2="584" className={styles.graticuleLine} />
            <line x1="750" y1="36" x2="750" y2="584" className={styles.graticuleLine} />
            <text x="608" y="92" textAnchor="middle" className={styles.seaLabel}>
              {seaLabels.north}
            </text>
            <text x="236" y="512" textAnchor="middle" className={styles.seaLabel}>
              {seaLabels.south}
            </text>
          </g>
        ) : null}

        {/* Sculpted ground cast shadow beneath the entire Jawa Barat landmass */}
        <g
          transform="translate(0, 12)"
          filter={`url(#${reliefShadowId})`}
          opacity={isDark ? 0.56 : 0.22}
          aria-hidden="true"
          pointerEvents="none"
        >
          {kabupatenList.map(({ geo }) => (
            <path key={`shadow-${geo.slug}`} d={geo.path} fill={isDark ? '#020508' : '#101828'} />
          ))}
          {cityList.map(({ geo }) => (
            <path key={`shadow-${geo.slug}`} d={geo.path} fill={isDark ? '#020508' : '#101828'} />
          ))}
        </g>

        {/* 1. Painter's order: 18 Kabupaten (sorted ascending by cy) */}
        <g>{kabupatenList.map(renderRegionPrism)}</g>

        {/* 2. Major reservoir water body (Waduk Jatiluhur / Cirata) */}
        <path
          d={WEST_JAVA_WADUK_PATH}
          transform="translate(0, -4)"
          fill={isDark ? '#256078' : '#7ac2d9'}
          stroke={isDark ? 'rgba(138, 214, 240, 0.45)' : 'rgba(42, 122, 152, 0.5)'}
          strokeWidth={0.9}
          pointerEvents="none"
          aria-hidden="true"
        />

        {/* 3. Painter's order: 9 Enclave Cities ON TOP so they are never occluded */}
        <g>{cityList.map(renderRegionPrism)}</g>

        {/* 4. Interactive active count pills & enclave city markers (full variant) */}
        {variant === 'full' ? (
          <g className={styles.markersLayer}>
            {/* Active Kabupaten count pills */}
            {kabupatenList.map(({ geo, stats, height }) => {
              if (!stats || stats.activeReports <= 0) return null;
              const anchor = KABUPATEN_BADGE_ANCHORS[geo.slug] ?? { x: geo.cx, y: geo.cy };
              const isElevated = hoveredSlug === geo.slug || activeRegionSlug === geo.slug;
              const yPos = anchor.y - height - (isElevated ? 5 : 0);

              return (
                <g
                  key={`badge-${geo.slug}`}
                  className={styles.countBadgeGroup}
                  transform={`translate(${anchor.x}, ${yPos})`}
                  pointerEvents="none"
                >
                  <circle
                    r={stats.activeReports >= 10 ? 11.5 : 10}
                    className={`${styles.countBadgeBg} ${
                      isElevated ? styles.countBadgeBgActive : ''
                    }`}
                  />
                  <text y="3.5" textAnchor="middle" className={styles.countBadgeText}>
                    {stats.activeReports}
                  </text>
                </g>
              );
            })}

            {/* Clickable Enclave City pins & micro-labels so small cities are effortless to tap/hover */}
            {cityList.map(({ geo, stats, height }) => {
              const cfg = CITY_LABEL_CONFIG[geo.slug];
              const isElevated = hoveredSlug === geo.slug || activeRegionSlug === geo.slug;
              const activeCount = stats?.activeReports ?? 0;
              const totalCount = stats?.totalReports ?? 0;
              const yPos = geo.cy - height - (isElevated ? 5 : 0);
              const displayName = stats?.regionDisplayName ?? geo.slug;

              return (
                <g
                  key={`city-pin-${geo.slug}`}
                  className={styles.cityPinGroup}
                  transform={`translate(${geo.cx}, ${yPos})`}
                  onMouseEnter={() => setHoveredSlug(geo.slug)}
                  onMouseLeave={() => setHoveredSlug((prev) => (prev === geo.slug ? null : prev))}
                  onClick={() => handleSelect(geo.slug)}
                  aria-hidden="true"
                >
                  {/* Generous invisible hit area for tiny enclave cities like Cimahi & Cirebon */}
                  <circle r="15" fill="transparent" />

                  {activeCount > 0 ? (
                    <>
                      <circle
                        r={activeCount >= 10 ? 10.5 : 9.2}
                        className={`${styles.cityCountBg} ${
                          isElevated ? styles.cityCountBgActive : ''
                        }`}
                      />
                      <text y="3.3" textAnchor="middle" className={styles.countBadgeText}>
                        {activeCount}
                      </text>
                    </>
                  ) : (
                    <>
                      <circle
                        r={isElevated ? 5.2 : 4.2}
                        className={`${styles.cityDotOuter} ${
                          totalCount > 0 ? styles.cityDotResolved : ''
                        }`}
                      />
                      <circle r="1.8" className={styles.cityDotInner} />
                    </>
                  )}

                  {cfg ? (
                    <text
                      x={cfg.dx}
                      y={cfg.dy}
                      textAnchor={cfg.anchor}
                      className={`${styles.cityLabel} ${isElevated ? styles.cityLabelActive : ''}`}
                    >
                      {cfg.shortLabel}
                    </text>
                  ) : (
                    <text x="12" y="4" textAnchor="start" className={styles.cityLabel}>
                      {displayName}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        ) : null}
      </svg>

      {/* Floating Glass HUD Card (bottom-left) — zero layout jump */}
      <div
        className={`${styles.hudPill} ${
          focusedRegion ? styles.hudVisible : variant === 'mini' ? styles.hudHidden : styles.hudIdle
        }`}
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
                    <span
                      className={
                        focusedRegion.activeReports > 0 ? styles.hudActive : styles.hudResolved
                      }
                    >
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
