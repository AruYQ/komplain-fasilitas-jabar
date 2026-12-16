'use client';

import { useSyncExternalStore } from 'react';

export interface RecentPostEntry {
  id: string;
  title: string;
  regionSlug: string;
  regionDisplayName: string;
  voteCount: number;
  commentCount: number;
  thumbPath: string | null;
  viewedAt: string;
}

const STORAGE_KEY = 'kfj-recent-posts-v1';
const MAX_RECENT_POSTS = 5;
const EMPTY_POSTS: RecentPostEntry[] = [];

const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedParsed: RecentPostEntry[] = EMPTY_POSTS;

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function readFromStorage(): RecentPostEntry[] {
  if (typeof window === 'undefined') return EMPTY_POSTS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) return cachedParsed;
    cachedRaw = raw;
    if (!raw) {
      cachedParsed = EMPTY_POSTS;
      return cachedParsed;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      cachedParsed = EMPTY_POSTS;
      return cachedParsed;
    }
    const valid = parsed.filter(
      (item): item is RecentPostEntry =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as RecentPostEntry).id === 'string' &&
        typeof (item as RecentPostEntry).title === 'string' &&
        typeof (item as RecentPostEntry).regionSlug === 'string',
    );
    cachedParsed = valid.slice(0, MAX_RECENT_POSTS);
    return cachedParsed;
  } catch {
    cachedParsed = EMPTY_POSTS;
    return EMPTY_POSTS;
  }
}

function writeToStorage(entries: RecentPostEntry[]) {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = entries.slice(0, MAX_RECENT_POSTS);
    const serialized = JSON.stringify(trimmed);
    window.localStorage.setItem(STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedParsed = trimmed;
    emitChange();
  } catch {
    // Ignore storage quota errors
  }
}

export function recordRecentPost(entry: Omit<RecentPostEntry, 'viewedAt'>): void {
  const current = readFromStorage();
  const next: RecentPostEntry[] = [
    { ...entry, viewedAt: new Date().toISOString() },
    ...current.filter((item) => item.id !== entry.id),
  ].slice(0, MAX_RECENT_POSTS);
  writeToStorage(next);
}

export function clearRecentPosts(): void {
  writeToStorage([]);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) {
      cachedRaw = undefined;
      listener();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
  }
  return () => {
    listeners.delete(listener);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
    }
  };
}

export function useRecentPosts(): RecentPostEntry[] {
  return useSyncExternalStore(subscribe, readFromStorage, () => EMPTY_POSTS);
}
