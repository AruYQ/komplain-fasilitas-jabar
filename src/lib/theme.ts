export type ThemeMode = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'kfj-theme-v2';
export const DEFAULT_THEME: ThemeMode = 'light';

export const THEME_BG_COLORS: Record<ThemeMode, string> = {
  light: '#f4f5f7',
  dark: '#0b1014',
};

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark';
}

/**
 * Synchronous bootstrap snippet injected in <head> before first paint.
 * Applies saved Light/Dark theme and language attribute with zero FOUC.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var k='${THEME_STORAGE_KEY}';var s=localStorage.getItem(k);var t=s==='dark'||s==='light'?s:(window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'${DEFAULT_THEME}');var d=document.documentElement;d.setAttribute('data-theme',t);d.style.colorScheme=t;var m=document.querySelector('meta[name="theme-color"]');if(m){m.setAttribute('content',t==='dark'?'${THEME_BG_COLORS.dark}':'${THEME_BG_COLORS.light}');}var l=localStorage.getItem('kfj-lang');if(l==='en'||l==='id'){d.setAttribute('lang',l);}}catch(e){document.documentElement.setAttribute('data-theme','${DEFAULT_THEME}');document.documentElement.style.colorScheme='${DEFAULT_THEME}';}})();`;
