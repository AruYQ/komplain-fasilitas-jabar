'use client';

import { useSyncExternalStore } from 'react';
import {
  DEFAULT_THEME,
  THEME_BG_COLORS,
  THEME_STORAGE_KEY,
  isThemeMode,
  type ThemeMode,
} from './theme';

const THEME_CHANGE_EVENT = 'kfj-theme-change';

function getDomTheme(): ThemeMode {
  if (typeof document === 'undefined') {
    return DEFAULT_THEME;
  }
  const attr = document.documentElement.getAttribute('data-theme');
  return isThemeMode(attr) ? attr : DEFAULT_THEME;
}

function getServerTheme(): ThemeMode {
  return DEFAULT_THEME;
}

export function applyTheme(next: ThemeMode): void {
  if (typeof document === 'undefined') return;

  const root = document.documentElement;
  root.setAttribute('data-theme-ready', 'true');
  root.setAttribute('data-theme', next);
  root.style.colorScheme = next === 'braun' ? 'light' : 'dark';

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', THEME_BG_COLORS[next]);
  }

  try {
    localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // Ignore storage quota or private-mode restrictions
  }

  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

export function toggleTheme(): ThemeMode {
  const current = getDomTheme();
  const next: ThemeMode = current === 'obsidian' ? 'braun' : 'obsidian';
  applyTheme(next);
  return next;
}

function subscribeTheme(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY) return;
    const synced = isThemeMode(event.newValue) ? event.newValue : DEFAULT_THEME;
    const root = document.documentElement;
    root.setAttribute('data-theme-ready', 'true');
    root.setAttribute('data-theme', synced);
    root.style.colorScheme = synced === 'braun' ? 'light' : 'dark';
    onStoreChange();
  };

  window.addEventListener(THEME_CHANGE_EVENT, onStoreChange);
  window.addEventListener('storage', handleStorage);

  return () => {
    window.removeEventListener(THEME_CHANGE_EVENT, onStoreChange);
    window.removeEventListener('storage', handleStorage);
  };
}

export function useTheme(): ThemeMode {
  return useSyncExternalStore(subscribeTheme, getDomTheme, getServerTheme);
}
