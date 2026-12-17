'use client';

import { useSyncExternalStore } from 'react';
import { AUTH_CHANGE_EVENT, getCurrentAuthUserId, scopedStorageKey } from './dummy-auth';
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
export const MAX_SEARCH_QUERY_LENGTH = 120;
const MAX_RECENT_SEARCHES = 6;
const MAX_PINNED_REGIONS = 27;

const DEFAULT_PREFS: UserPreferences = {
  locale: DEFAULT_LOCALE,
  density: 'card',
  showSeedInFeed: true,
  pinnedRegions: ['kota-bandung', 'kota-bekasi'],
  homeRegionSlug: 'kota-bandung',
};

/* ------------------------------------------------------------------ */
/* Pure helpers (unit-tested in session-preferences.test.ts)           */
/* ------------------------------------------------------------------ */

/**
 * Preferences are scoped per account: pins, home region, density and the
 * seed toggle of one account must never be inherited by the next account
 * on the same browser. Guests have their own scope. The legacy unscoped
 * key is only ever read for the guest scope.
 */
export function preferencesStorageKeyFor(userId: string | null | undefined): string {
  return scopedStorageKey(PREFS_STORAGE_KEY, userId);
}

export function resolvePreferencesRaw(input: {
  userId: string | null | undefined;
  scopedRaw: string | null;
  legacyRaw: string | null;
}): string | null {
  if (input.scopedRaw) return input.scopedRaw;
  const isGuest = !input.userId || !input.userId.trim();
  return isGuest ? input.legacyRaw : null;
}

function sanitizeSlug(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const slug = value.trim().toLowerCase();
  return /^[a-z0-9-]{1,64}$/.test(slug) ? slug : null;
}

export function parsePreferences(raw: string | null, savedLocale: string | null): UserPreferences {
  let parsed: Partial<UserPreferences> = {};
  if (raw) {
    try {
      const value = JSON.parse(raw) as unknown;
      if (value && typeof value === 'object') parsed = value as Partial<UserPreferences>;
    } catch {
      parsed = {};
    }
  }
  const locale: Locale = isLocale(savedLocale)
    ? savedLocale
    : isLocale(parsed.locale)
      ? parsed.locale
      : DEFAULT_LOCALE;
  const pinnedRegions = Array.isArray(parsed.pinnedRegions)
    ? Array.from(
        new Set(
          parsed.pinnedRegions
            .map((slug) => sanitizeSlug(slug))
            .filter((slug): slug is string => slug !== null),
        ),
      ).slice(0, MAX_PINNED_REGIONS)
    : DEFAULT_PREFS.pinnedRegions;

  return {
    locale,
    density: parsed.density === 'compact' ? 'compact' : 'card',
    showSeedInFeed: typeof parsed.showSeedInFeed === 'boolean' ? parsed.showSeedInFeed : true,
    pinnedRegions,
    homeRegionSlug: sanitizeSlug(parsed.homeRegionSlug) ?? DEFAULT_PREFS.homeRegionSlug,
  };
}

/* Recent searches: also per account, query length capped. */

const RECENT_SEARCH_KEY = 'kfj-recent-searches-v1';

export function recentSearchStorageKeyFor(userId: string | null | undefined): string {
  return scopedStorageKey(RECENT_SEARCH_KEY, userId);
}

export function clampSearchQuery(query: string): string {
  return query.slice(0, MAX_SEARCH_QUERY_LENGTH);
}

export function sanitizeRecentSearches(parsed: unknown): string[] {
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of parsed) {
    if (typeof item !== 'string') continue;
    const clean = clampSearchQuery(item.trim());
    if (!clean || seen.has(clean.toLowerCase())) continue;
    seen.add(clean.toLowerCase());
    result.push(clean);
    if (result.length >= MAX_RECENT_SEARCHES) break;
  }
  return result;
}

export function nextRecentSearches(current: string[], query: string): string[] {
  const clean = clampSearchQuery(query.trim());
  if (!clean) return sanitizeRecentSearches(current);
  return sanitizeRecentSearches([
    clean,
    ...current.filter((item) => item.toLowerCase() !== clean.toLowerCase()),
  ]);
}

/* Shared UI-state rules for report interactions. */

export const MAX_REPLY_DEPTH = 5;

export function isReportInteractionLocked(input: {
  status: string;
  isSeed: boolean;
}): 'resolved' | 'seed' | null {
  if (input.isSeed) return 'seed';
  if (input.status === 'selesai') return 'resolved';
  return null;
}

/** Edited marker only when the payload actually carries edit metadata. */
export function hasEditedMarker(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object') return false;
  const record = payload as Record<string, unknown>;
  if (typeof record.editedAt === 'string' && record.editedAt.trim()) return true;
  if (typeof record.editCount === 'number' && record.editCount > 0) return true;
  return false;
}

export function editedAtOf(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const value = (payload as Record<string, unknown>).editedAt;
  return typeof value === 'string' && value.trim() ? value : null;
}

/** Flagging your own content is never offered. Author id wins when present. */
export function canFlagContent(
  viewerId: string | null | undefined,
  authorId: string | null | undefined,
): boolean {
  if (!viewerId) return true;
  if (!authorId) return true;
  return viewerId !== authorId;
}

export function replyDepthAllowsReply(depth: number): boolean {
  return depth < MAX_REPLY_DEPTH - 1;
}

export function initialsForName(name: string | null | undefined, fallback = 'WJ'): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0]![0] ?? ''}${words[1]![0] ?? ''}`.toUpperCase();
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return fallback;
}

/** Author id from a payload that may carry it under several names. */
export function authorIdOf(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  for (const key of ['authorId', 'userId', 'id'] as const) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Store                                                               */
/* ------------------------------------------------------------------ */

let cachedRaw: string | null = null;
let cachedParsed: UserPreferences = DEFAULT_PREFS;

function readClientPrefs(): UserPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const userId = getCurrentAuthUserId();
    const scopedRaw = localStorage.getItem(preferencesStorageKeyFor(userId));
    const legacyRaw = localStorage.getItem(PREFS_STORAGE_KEY);
    const raw = resolvePreferencesRaw({ userId, scopedRaw, legacyRaw });
    const savedLocale = localStorage.getItem(LOCALE_STORAGE_KEY);
    const cacheKey = `${userId ?? 'guest'}::${raw ?? ''}::${savedLocale ?? ''}`;
    if (cacheKey === cachedRaw) return cachedParsed;
    cachedParsed = parsePreferences(raw, savedLocale);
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
  const next: UserPreferences = parsePreferences(
    JSON.stringify({ ...current, ...partial }),
    partial.locale ?? current.locale,
  );

  if (typeof window !== 'undefined') {
    try {
      const userId = getCurrentAuthUserId();
      localStorage.setItem(preferencesStorageKeyFor(userId), JSON.stringify(next));
      // Locale stays a device-level setting so language does not flip on
      // account switch; the scoped copy above keeps it per account too.
      localStorage.setItem(LOCALE_STORAGE_KEY, next.locale);
      document.documentElement.setAttribute('lang', next.locale);
      document.cookie = `${LOCALE_STORAGE_KEY}=${next.locale}; Path=/; Max-Age=31536000; SameSite=Lax`;
    } catch {
      // Ignore storage restrictions
    }
    cachedRaw = null;
    window.dispatchEvent(new Event(PREFS_CHANGE_EVENT));
    // Pins are a browser-local sidebar preference only. Notification
    // subscriptions live per account in followed-regions-store; mirroring
    // pins to the server subscribed whichever account signed in next.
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
    if (
      event.key === null ||
      event.key === LOCALE_STORAGE_KEY ||
      event.key.startsWith(PREFS_STORAGE_KEY)
    ) {
      cachedRaw = null;
      onStoreChange();
    }
  };
  const handleAuthChange = () => {
    cachedRaw = null;
    onStoreChange();
  };
  window.addEventListener(PREFS_CHANGE_EVENT, onStoreChange);
  window.addEventListener(AUTH_CHANGE_EVENT, handleAuthChange);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(PREFS_CHANGE_EVENT, onStoreChange);
    window.removeEventListener(AUTH_CHANGE_EVENT, handleAuthChange);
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
