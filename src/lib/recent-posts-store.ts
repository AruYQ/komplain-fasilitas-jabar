'use client';

import { useSyncExternalStore } from 'react';
import { AUTH_CHANGE_EVENT, getCurrentAuthUserId, scopedStorageKey } from './dummy-auth';
import { normalizeMediaUrl } from './media/media-url';

export interface RecentPostEntry {
  id: string;
  title: string;
  regionSlug: string;
  regionDisplayName: string;
  voteCount: number;
  commentCount: number;
  thumbPath: string | null;
  isSeed?: boolean;
  viewedAt: string;
}

const STORAGE_KEY = 'kfj-recent-posts-v1';
const MAX_RECENT_POSTS = 5;
const MAX_TITLE_LENGTH = 200;
const EMPTY_POSTS: RecentPostEntry[] = [];

/* Pure helpers (unit-tested in session-preferences.test.ts) */

/** Recent posts are per account; guests have their own scope and are the
 * only scope allowed to read the legacy unscoped key. */
export function recentPostsStorageKeyFor(userId: string | null | undefined): string {
  return scopedStorageKey(STORAGE_KEY, userId);
}

export function resolveRecentPostsRaw(input: {
  userId: string | null | undefined;
  scopedRaw: string | null;
  legacyRaw: string | null;
}): string | null {
  if (input.scopedRaw) return input.scopedRaw;
  const isGuest = !input.userId || !input.userId.trim();
  return isGuest ? input.legacyRaw : null;
}

export function sanitizeRecentPosts(parsed: unknown): RecentPostEntry[] {
  if (!Array.isArray(parsed)) return EMPTY_POSTS;
  const seen = new Set<string>();
  const result: RecentPostEntry[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Partial<RecentPostEntry>;
    if (
      typeof entry.id !== 'string' ||
      !entry.id ||
      typeof entry.title !== 'string' ||
      typeof entry.regionSlug !== 'string' ||
      seen.has(entry.id)
    ) {
      continue;
    }
    seen.add(entry.id);
    result.push({
      id: entry.id.slice(0, 128),
      title: entry.title.slice(0, MAX_TITLE_LENGTH),
      regionSlug: entry.regionSlug.slice(0, 64),
      regionDisplayName:
        typeof entry.regionDisplayName === 'string'
          ? entry.regionDisplayName.slice(0, 80)
          : entry.regionSlug,
      voteCount: typeof entry.voteCount === 'number' ? entry.voteCount : 0,
      commentCount: typeof entry.commentCount === 'number' ? entry.commentCount : 0,
      // Cached entries may still hold a legacy public storage URL.
      thumbPath: typeof entry.thumbPath === 'string' ? normalizeMediaUrl(entry.thumbPath) : null,
      isSeed: entry.isSeed === true,
      viewedAt: typeof entry.viewedAt === 'string' ? entry.viewedAt : new Date(0).toISOString(),
    });
    if (result.length >= MAX_RECENT_POSTS) break;
  }
  return result;
}

export function nextRecentPosts(
  current: RecentPostEntry[],
  entry: Omit<RecentPostEntry, 'viewedAt'>,
  viewedAt: string,
): RecentPostEntry[] {
  return sanitizeRecentPosts([
    { ...entry, viewedAt },
    ...current.filter((item) => item.id !== entry.id),
  ]);
}

const listeners = new Set<() => void>();
let cachedKey: string | null | undefined;
let cachedParsed: RecentPostEntry[] = EMPTY_POSTS;

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function readFromStorage(): RecentPostEntry[] {
  if (typeof window === 'undefined') return EMPTY_POSTS;
  try {
    const userId = getCurrentAuthUserId();
    const raw = resolveRecentPostsRaw({
      userId,
      scopedRaw: window.localStorage.getItem(recentPostsStorageKeyFor(userId)),
      legacyRaw: window.localStorage.getItem(STORAGE_KEY),
    });
    const cacheKey = `${userId ?? 'guest'}::${raw ?? ''}`;
    if (cacheKey === cachedKey) return cachedParsed;
    cachedKey = cacheKey;
    if (!raw) {
      cachedParsed = EMPTY_POSTS;
      return cachedParsed;
    }
    cachedParsed = sanitizeRecentPosts(JSON.parse(raw) as unknown);
    return cachedParsed;
  } catch {
    cachedParsed = EMPTY_POSTS;
    return EMPTY_POSTS;
  }
}

function writeToStorage(entries: RecentPostEntry[]) {
  if (typeof window === 'undefined') return;
  try {
    const userId = getCurrentAuthUserId();
    const trimmed = sanitizeRecentPosts(entries);
    const serialized = JSON.stringify(trimmed);
    window.localStorage.setItem(recentPostsStorageKeyFor(userId), serialized);
    cachedKey = `${userId ?? 'guest'}::${serialized}`;
    cachedParsed = trimmed;
    emitChange();
  } catch {
    // Ignore storage quota errors
  }
}

export function recordRecentPost(entry: Omit<RecentPostEntry, 'viewedAt'>): void {
  const current = readFromStorage();
  writeToStorage(nextRecentPosts(current, entry, new Date().toISOString()));
}

export function clearRecentPosts(): void {
  writeToStorage([]);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith(STORAGE_KEY)) {
      cachedKey = undefined;
      listener();
    }
  };
  const handleAuthChange = () => {
    cachedKey = undefined;
    listener();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
    window.addEventListener(AUTH_CHANGE_EVENT, handleAuthChange);
  }
  return () => {
    listeners.delete(listener);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(AUTH_CHANGE_EVENT, handleAuthChange);
    }
  };
}

export function useRecentPosts(): RecentPostEntry[] {
  return useSyncExternalStore(subscribe, readFromStorage, () => EMPTY_POSTS);
}
