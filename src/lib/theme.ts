export type ThemeMode = 'obsidian' | 'braun';

export const THEME_STORAGE_KEY = 'kfj-theme';
export const DEFAULT_THEME: ThemeMode = 'obsidian';

export const THEME_BG_COLORS: Record<ThemeMode, string> = {
  obsidian: '#16171a',
  braun: '#d7d4cd',
};

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'obsidian' || value === 'braun';
}

/**
 * Synchronous bootstrap snippet injected in <head> before first paint.
 * Prevents white flash (FOUC) on page load, reload, and mobile overscroll.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var k='${THEME_STORAGE_KEY}';var s=localStorage.getItem(k);var t=s==='braun'||s==='obsidian'?s:'${DEFAULT_THEME}';var d=document.documentElement;d.setAttribute('data-theme',t);d.style.colorScheme=t==='braun'?'light':'dark';var m=document.querySelector('meta[name="theme-color"]');if(m){m.setAttribute('content',t==='braun'?'${THEME_BG_COLORS.braun}':'${THEME_BG_COLORS.obsidian}');}}catch(e){document.documentElement.setAttribute('data-theme','${DEFAULT_THEME}');document.documentElement.style.colorScheme='dark';}})();`;
