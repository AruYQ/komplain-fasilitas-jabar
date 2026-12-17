import {
  FACILITY_CATEGORIES,
  WEST_JAVA_REGIONS,
  type CategoryOption,
  type RegionOption,
} from './constants';
import type { Locale } from './i18n';

export function getRegionBySlug(slug: string): RegionOption | undefined {
  return WEST_JAVA_REGIONS.find((region) => region.slug === slug);
}

export function getCategoryBySlug(slug: string): CategoryOption | undefined {
  return FACILITY_CATEGORIES.find((cat) => cat.slug === slug);
}

export function formatRelativeTime(
  isoDate: string,
  locale: Locale = 'id',
  nowMs = Date.now(),
): string {
  const timestamp = Date.parse(isoDate);
  if (Number.isNaN(timestamp)) return locale === 'en' ? 'just now' : 'baru saja';

  const diffSec = Math.max(0, Math.floor((nowMs - timestamp) / 1000));
  if (diffSec < 60) return locale === 'en' ? 'just now' : 'baru saja';

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return locale === 'en' ? `${diffMin}m ago` : `${diffMin} menit lalu`;

  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return locale === 'en' ? `${diffHours}h ago` : `${diffHours} jam lalu`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return locale === 'en' ? `${diffDays}d ago` : `${diffDays} hari lalu`;

  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(timestamp));
}

export function formatHonestResolution(
  resolved: number,
  total: number,
  locale: Locale = 'id',
): string {
  if (total === 0) return locale === 'en' ? 'No data yet' : 'Belum ada data';
  if (total < 5) {
    return locale === 'en'
      ? `${resolved} of ${total} resolved`
      : `${resolved} dari ${total} selesai`;
  }
  return `${Math.round((resolved / total) * 100)}%`;
}

export function formatTrendDelta(last30d: number, prev30d: number, locale: Locale = 'id'): string {
  if (last30d === 0 && prev30d === 0) {
    return locale === 'en' ? 'No activity' : 'Belum ada aktivitas';
  }
  const diff = last30d - prev30d;
  if (prev30d === 0) {
    return locale === 'en' ? `+${last30d} new` : `+${last30d} laporan baru`;
  }
  const sign = diff > 0 ? '+' : '';
  const pct = Math.round((diff / prev30d) * 100);
  return `${sign}${pct}% (${sign}${diff})`;
}
