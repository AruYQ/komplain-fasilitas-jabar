'use client';

import { useSyncExternalStore } from 'react';
import {
  DEFAULT_LOCALE,
  LOCALE_STORAGE_KEY,
  getDictionary,
  isLocale,
  type Dictionary,
  type Locale,
} from './i18n';

export type FeedDensity = 'card' | 'compact';

export interface UserPreferences {
  locale: Locale;
  density: FeedDensity;
  showSeedInFeed: boolean;
  pinnedRegions: string[];
  homeRegionSlug: string;
}

const PREFS_STORAGE_KEY = 'kfj-user-prefs-v1';
const PREFS_CHANGE_EVENT = 'kfj-prefs-change';

const DEFAULT_PREFS: UserPreferences = {
  locale: DEFAULT_LOCALE,
  density: 'card',
  showSeedInFeed: true,
  pinnedRegions: ['kota-bandung', 'kota-bekasi'],
  homeRegionSlug: 'kota-bandung',
};

let cachedRaw: string | null = null;
let cachedParsed: UserPreferences = DEFAULT_PREFS;

function readClientPrefs(): UserPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    const savedLocale = localStorage.getItem(LOCALE_STORAGE_KEY);
    const cacheKey = `${raw ?? ''}::${savedLocale ?? ''}`;
    if (cacheKey === cachedRaw) return cachedParsed;

    const parsed = raw ? (JSON.parse(raw) as Partial<UserPreferences>) : {};
    const locale: Locale = isLocale(savedLocale)
      ? savedLocale
      : isLocale(parsed.locale)
        ? parsed.locale
        : DEFAULT_LOCALE;

    cachedParsed = {
      locale,
      density: parsed.density === 'compact' ? 'compact' : 'card',
      showSeedInFeed: typeof parsed.showSeedInFeed === 'boolean' ? parsed.showSeedInFeed : true,
      pinnedRegions: Array.isArray(parsed.pinnedRegions)
        ? parsed.pinnedRegions.filter((s): s is string => typeof s === 'string')
        : DEFAULT_PREFS.pinnedRegions,
      homeRegionSlug:
        typeof parsed.homeRegionSlug === 'string' && parsed.homeRegionSlug
          ? parsed.homeRegionSlug
          : DEFAULT_PREFS.homeRegionSlug,
    };
    cachedRaw = cacheKey;
    return cachedParsed;
  } catch {
    return DEFAULT_PREFS;
  }
}

function getServerPrefs(): UserPreferences {
  return DEFAULT_PREFS;
}

export function updatePreferences(partial: Partial<UserPreferences>): UserPreferences {
  const current = readClientPrefs();
  const next: UserPreferences = {
    ...current,
    ...partial,
  };

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
      localStorage.setItem(LOCALE_STORAGE_KEY, next.locale);
      document.documentElement.setAttribute('lang', next.locale);
      document.cookie = `${LOCALE_STORAGE_KEY}=${next.locale}; Path=/; Max-Age=31536000; SameSite=Lax`;
    } catch {
      // Ignore storage restrictions
    }
    cachedRaw = null;
    window.dispatchEvent(new Event(PREFS_CHANGE_EVENT));
  }

  return next;
}

export function setLocale(locale: Locale): void {
  updatePreferences({ locale });
}

export function toggleLocale(): Locale {
  const next: Locale = readClientPrefs().locale === 'id' ? 'en' : 'id';
  updatePreferences({ locale: next });
  return next;
}

export function togglePinnedRegion(slug: string): boolean {
  const current = readClientPrefs();
  const exists = current.pinnedRegions.includes(slug);
  const pinnedRegions = exists
    ? current.pinnedRegions.filter((item) => item !== slug)
    : [...current.pinnedRegions, slug];
  updatePreferences({ pinnedRegions });
  return !exists;
}

function subscribePrefs(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleStorage = (event: StorageEvent) => {
    if (event.key === PREFS_STORAGE_KEY || event.key === LOCALE_STORAGE_KEY) {
      cachedRaw = null;
      onStoreChange();
    }
  };
  window.addEventListener(PREFS_CHANGE_EVENT, onStoreChange);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(PREFS_CHANGE_EVENT, onStoreChange);
    window.removeEventListener('storage', handleStorage);
  };
}

export function usePreferences(): UserPreferences {
  return useSyncExternalStore(subscribePrefs, readClientPrefs, getServerPrefs);
}

export function useI18n(): {
  locale: Locale;
  t: Dictionary;
  setLocale: (l: Locale) => void;
  toggleLocale: () => void;
} {
  const prefs = usePreferences();
  return {
    locale: prefs.locale,
    t: getDictionary(prefs.locale),
    setLocale,
    toggleLocale,
  };
}
