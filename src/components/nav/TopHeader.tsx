'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { SearchResultsPayload, SearchScope } from '@/features/reports/types';
import { WEST_JAVA_REGIONS, type RegionOption } from '@/lib/constants';
import {
  AUTH_CHANGE_EVENT,
  getCurrentAuthUserId,
  signOutEverywhere,
  useDummyUser,
} from '@/lib/dummy-auth';
import { isModeratorRole } from '@/lib/dummy-personas-utils';
import {
  MAX_SEARCH_QUERY_LENGTH,
  authorIdOf,
  clampSearchQuery,
  initialsForName,
  nextRecentSearches,
  recentSearchStorageKeyFor,
  resolvePreferencesRaw,
  sanitizeRecentSearches,
  useI18n,
} from '@/lib/preferences-store';
import { applyTheme, useTheme } from '@/lib/theme-store';
import { pushToast } from '@/lib/toast-store';
import { BrandLogo } from './BrandLogo';
import { NotificationBell } from './NotificationBell';
import styles from './TopHeader.module.css';

interface TopHeaderProps {
  onOpenAuth: () => void;
  onOpenMobileMenu: () => void;
}

const RECENT_SEARCH_LEGACY_KEY = 'kfj-recent-searches-v1';
const EMPTY_RECENT: string[] = [];

const POPULAR_SEARCHES: readonly string[] = [
  'jalan berlubang',
  'lampu mati',
  'banjir',
  'sampah',
  'trotoar',
  'Bandung',
  'Bekasi',
  'Bogor',
];

const recentSearchListeners = new Set<() => void>();
let cachedRecentKey: string | null | undefined;
let cachedRecentList: string[] = EMPTY_RECENT;

function emitRecentSearchChange() {
  for (const listener of recentSearchListeners) {
    listener();
  }
}

/** Recent searches are scoped per account; the legacy unscoped key is
 * only ever read for the guest scope. */
function readRecentSearches(): string[] {
  if (typeof window === 'undefined') return EMPTY_RECENT;
  try {
    const userId = getCurrentAuthUserId();
    const raw = resolvePreferencesRaw({
      userId,
      scopedRaw: window.localStorage.getItem(recentSearchStorageKeyFor(userId)),
      legacyRaw: window.localStorage.getItem(RECENT_SEARCH_LEGACY_KEY),
    });
    const cacheKey = `${userId ?? 'guest'}::${raw ?? ''}`;
    if (cacheKey === cachedRecentKey) return cachedRecentList;
    cachedRecentKey = cacheKey;
    if (!raw) {
      cachedRecentList = EMPTY_RECENT;
      return cachedRecentList;
    }
    cachedRecentList = sanitizeRecentSearches(JSON.parse(raw) as unknown);
    return cachedRecentList;
  } catch {
    cachedRecentList = EMPTY_RECENT;
    return EMPTY_RECENT;
  }
}

function writeRecentSearches(entries: string[]) {
  if (typeof window === 'undefined') return;
  try {
    const userId = getCurrentAuthUserId();
    const trimmed = sanitizeRecentSearches(entries);
    const serialized = JSON.stringify(trimmed);
    window.localStorage.setItem(recentSearchStorageKeyFor(userId), serialized);
    cachedRecentKey = `${userId ?? 'guest'}::${serialized}`;
    cachedRecentList = trimmed;
    emitRecentSearchChange();
  } catch {
    // Ignore storage quota errors
  }
}

function saveRecentSearch(query: string) {
  const clean = clampSearchQuery(query.trim());
  if (!clean) return;
  writeRecentSearches(nextRecentSearches(readRecentSearches(), clean));
}

function removeRecentSearch(query: string) {
  writeRecentSearches(readRecentSearches().filter((item) => item !== query));
}

function clearRecentSearches() {
  writeRecentSearches([]);
}

function subscribeRecentSearches(listener: () => void): () => void {
  recentSearchListeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith(RECENT_SEARCH_LEGACY_KEY)) {
      cachedRecentKey = undefined;
      listener();
    }
  };
  const handleAuthChange = () => {
    cachedRecentKey = undefined;
    listener();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
    window.addEventListener(AUTH_CHANGE_EVENT, handleAuthChange);
  }
  return () => {
    recentSearchListeners.delete(listener);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(AUTH_CHANGE_EVENT, handleAuthChange);
    }
  };
}

function useRecentSearches(): string[] {
  return useSyncExternalStore(subscribeRecentSearches, readRecentSearches, () => EMPTY_RECENT);
}

function getRegionMonogram(name: string): string {
  const cleaned = name.replace(/^(kab\.|kota)\s+/i, '').trim();
  const [first, second] = cleaned.split(/\s+/).filter(Boolean);
  if (first && second) {
    return `${first.charAt(0)}${second.charAt(0)}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function findRouteRegion(pathname: string): RegionOption | null {
  if (!pathname.startsWith('/daerah/')) return null;
  const slug = pathname.slice('/daerah/'.length).split('/')[0];
  if (!slug) return null;
  return WEST_JAVA_REGIONS.find((r) => r.slug === slug) ?? null;
}

interface DropdownNavItem {
  id: string;
  action: () => void;
}

export function TopHeader({ onOpenAuth, onOpenMobileMenu }: TopHeaderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const user = useDummyUser();
  const theme = useTheme();
  const { locale, t, setLocale } = useI18n();
  const recentSearches = useRecentSearches();

  const [searchValue, setSearchValue] = useState('');
  const [searchScope, setSearchScope] = useState<SearchScope>('all');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dismissedScopePath, setDismissedScopePath] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [searchRetryNonce, setSearchRetryNonce] = useState(0);
  const [brokenAvatarSrc, setBrokenAvatarSrc] = useState<string | null>(null);
  const [brokenProfileAvatars, setBrokenProfileAvatars] = useState<Set<string>>(new Set());
  const [fetchedResult, setFetchedResult] = useState<{
    key: string;
    payload: SearchResultsPayload | null;
    error: boolean;
  } | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);
  const desktopSearchContainerRef = useRef<HTMLDivElement>(null);
  const mobileSearchContainerRef = useRef<HTMLDivElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  const isMod = isModeratorRole(user?.role);

  const routeRegion = useMemo(() => findRouteRegion(pathname), [pathname]);
  const invalidRouteRegionSlug =
    pathname.startsWith('/daerah/') && !routeRegion
      ? pathname.slice('/daerah/'.length).split('/')[0] || null
      : null;
  const scopedRegion = routeRegion && dismissedScopePath !== pathname ? routeRegion : null;
  const trimmedQuery = clampSearchQuery(searchValue.trim());
  const requestKey = `${trimmedQuery}::${scopedRegion?.slug ?? ''}::${searchScope}::${searchRetryNonce}`;
  const isFetching = trimmedQuery.length >= 1 && fetchedResult?.key !== requestKey;
  const livePayload =
    trimmedQuery.length >= 1 && fetchedResult?.key === requestKey ? fetchedResult.payload : null;
  const searchFailed =
    trimmedQuery.length >= 1 && fetchedResult?.key === requestKey && fetchedResult.error;

  const searchPlaceholder = scopedRegion
    ? locale === 'en'
      ? `Search in ${scopedRegion.displayName}...`
      : `Cari di ${scopedRegion.displayName}...`
    : searchScope === 'profiles'
      ? locale === 'en'
        ? 'Search people...'
        : 'Cari profil warga...'
      : searchScope === 'regions'
        ? locale === 'en'
          ? 'Search regencies & cities...'
          : 'Cari kabupaten / kota...'
        : searchScope === 'reports'
          ? locale === 'en'
            ? 'Search reports...'
            : 'Cari laporan masalah...'
          : t.nav.searchPlaceholder;

  const buildSearchUrl = useCallback(
    (q: string) => {
      const params = new URLSearchParams();
      const clean = clampSearchQuery(q.trim());
      if (clean) params.set('q', clean);
      params.set('jenis', searchScope);
      if (scopedRegion) params.set('daerah', scopedRegion.slug);
      return `/cari?${params.toString()}`;
    },
    [scopedRegion, searchScope],
  );

  const executeSearch = useCallback(
    (q: string) => {
      const clean = clampSearchQuery(q.trim());
      if (clean) {
        saveRecentSearch(clean);
      }
      setSearchValue(clean);
      setDropdownOpen(false);
      setMobileSearchOpen(false);
      setActiveIndex(-1);
      router.push(buildSearchUrl(clean));
    },
    [buildSearchUrl, router],
  );

  const navigateToResult = useCallback(
    (href: string, recordQuery?: string) => {
      if (recordQuery?.trim()) {
        saveRecentSearch(recordQuery.trim());
      }
      setDropdownOpen(false);
      setMobileSearchOpen(false);
      setActiveIndex(-1);
      router.push(href);
    },
    [router],
  );

  // Debounced live search fetch with AbortController
  useEffect(() => {
    if (trimmedQuery.length < 1) return;

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ q: trimmedQuery, jenis: searchScope });
      if (scopedRegion) {
        params.set('region', scopedRegion.slug);
      }
      fetch(`/api/search?${params.toString()}`, { signal: controller.signal })
        .then((res) => {
          if (!res.ok) throw new Error('Search failed');
          return res.json() as Promise<SearchResultsPayload>;
        })
        .then((payload) => {
          setFetchedResult({ key: requestKey, payload, error: false });
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setFetchedResult({ key: requestKey, payload: null, error: true });
        });
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [trimmedQuery, scopedRegion, searchScope, requestKey]);

  // Account switch/logout closes account-bound popovers immediately.
  const [prevUserId, setPrevUserId] = useState<string | null | undefined>(undefined);
  if (prevUserId !== (user?.id ?? null)) {
    setPrevUserId(user?.id ?? null);
    setMenuOpen(false);
    setDropdownOpen(false);
    setMobileSearchOpen(false);
    setFetchedResult(null);
    setBrokenAvatarSrc(null);
  }

  // Global keyboard shortcuts ('/' to focus search, 'Escape' to close popovers)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        setDropdownOpen(false);
        setMobileSearchOpen(false);
        setActiveIndex(-1);
        return;
      }
      if (event.key !== '/') return;
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      event.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Outside click for user menu
  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [menuOpen]);

  // Outside click for search dropdown
  useEffect(() => {
    if (!dropdownOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      const inDesktop = desktopSearchContainerRef.current?.contains(target) ?? false;
      const inMobile = mobileSearchContainerRef.current?.contains(target) ?? false;
      if (!inDesktop && !inMobile) {
        setDropdownOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [dropdownOpen]);

  // Build flat keyboard navigation list for the active dropdown state
  const navItems = useMemo<DropdownNavItem[]>(() => {
    if (!dropdownOpen) return [];
    const items: DropdownNavItem[] = [];
    if (trimmedQuery.length === 0) {
      for (const term of recentSearches) {
        items.push({
          id: `recent:${term}`,
          action: () => executeSearch(term),
        });
      }
      for (const chip of POPULAR_SEARCHES) {
        items.push({
          id: `popular:${chip}`,
          action: () => executeSearch(chip),
        });
      }
      return items;
    }

    if (livePayload) {
      for (const report of livePayload.reports) {
        items.push({
          id: `report:${report.id}`,
          action: () => navigateToResult(`/laporan/${report.id}`, trimmedQuery),
        });
      }
      for (const profile of livePayload.profiles) {
        items.push({
          id: `profile:${authorIdOf(profile) ?? profile.username}`,
          action: () =>
            navigateToResult(`/u/${encodeURIComponent(profile.username)}`, trimmedQuery),
        });
      }
      for (const region of livePayload.regions) {
        items.push({
          id: `region:${region.slug}`,
          action: () => navigateToResult(`/daerah/${region.slug}`, trimmedQuery),
        });
      }
      for (const category of livePayload.categories) {
        items.push({
          id: `category:${category.slug}`,
          action: () => navigateToResult(`/?kategori=${category.slug}`, trimmedQuery),
        });
      }
    }
    items.push({
      id: 'view-all',
      action: () => executeSearch(trimmedQuery),
    });
    return items;
  }, [dropdownOpen, trimmedQuery, recentSearches, livePayload, executeSearch, navigateToResult]);

  const activeItemId =
    activeIndex >= 0 && activeIndex < navItems.length ? navItems[activeIndex]?.id : undefined;

  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      setDropdownOpen(false);
      setMobileSearchOpen(false);
      setActiveIndex(-1);
      event.currentTarget.blur();
      return;
    }

    if (event.key === 'Backspace' && searchValue === '' && scopedRegion) {
      setDismissedScopePath(pathname);
      setActiveIndex(-1);
      return;
    }

    if (!dropdownOpen) {
      if (event.key === 'ArrowDown') {
        setDropdownOpen(true);
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      if (navItems.length === 0) return;
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % navItems.length);
      return;
    }

    if (event.key === 'ArrowUp') {
      if (navItems.length === 0) return;
      event.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? navItems.length - 1 : prev - 1));
      return;
    }

    if (event.key === 'Enter' && activeIndex >= 0 && activeIndex < navItems.length) {
      event.preventDefault();
      navItems[activeIndex]?.action();
    }
  };

  const handleSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    executeSearch(searchValue);
  };

  const handleSearchChange = (value: string) => {
    setSearchValue(clampSearchQuery(value));
    setDropdownOpen(true);
    setActiveIndex(-1);
  };

  const clearRegionScope = (inputRef: React.RefObject<HTMLInputElement | null>) => {
    setDismissedScopePath(pathname);
    setActiveIndex(-1);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const openMobileSearch = () => {
    setMenuOpen(false);
    setMobileSearchOpen(true);
    setDropdownOpen(true);
    setActiveIndex(-1);
    requestAnimationFrame(() => {
      mobileSearchInputRef.current?.focus();
    });
  };

  const roleLabel =
    user?.role === 'admin'
      ? 'Admin'
      : user?.role === 'moderator'
        ? 'Moderator'
        : locale === 'en'
          ? 'Citizen'
          : 'Warga';

  const hasAnyLiveResults =
    livePayload !== null &&
    (livePayload.regions.length > 0 ||
      livePayload.categories.length > 0 ||
      livePayload.profiles.length > 0 ||
      livePayload.reports.length > 0);

  const scopeOptions: Array<{ value: SearchScope; label: string }> = [
    { value: 'all', label: t.search.scopeAll },
    { value: 'reports', label: t.search.scopeReports },
    { value: 'profiles', label: t.search.scopeProfiles },
    { value: 'regions', label: t.search.scopeRegions },
  ];

  const renderScopeChips = () => (
    <div className={styles.scopeRow} role="group" aria-label={t.search.scopeLabel}>
      {scopeOptions.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={searchScope === option.value}
          className={`${styles.scopeChip} ${searchScope === option.value ? styles.scopeChipActive : ''}`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setSearchScope(option.value);
            setActiveIndex(-1);
            setDropdownOpen(true);
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );

  const renderDropdownContent = () => {
    if (invalidRouteRegionSlug) {
      return (
        <>
          {renderScopeChips()}
          <p className={styles.emptyResults} role="alert">
            {t.search.invalidRegion}
          </p>
        </>
      );
    }
    if (trimmedQuery.length === 0) {
      return (
        <>
          {renderScopeChips()}
          {recentSearches.length > 0 ? (
            <div className={styles.dropdownSection}>
              <div className={styles.dropdownSectionHead}>
                <span className={styles.dropdownSectionTitle}>{t.search.recentTitle}</span>
                <button
                  type="button"
                  className={styles.clearHistoryBtn}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    clearRecentSearches();
                    setActiveIndex(-1);
                  }}
                >
                  {t.search.clearHistory}
                </button>
              </div>
              <ul className={styles.dropdownList} role="listbox">
                {recentSearches.map((term) => {
                  const itemId = `recent:${term}`;
                  const isActive = activeItemId === itemId;
                  return (
                    <li key={term} className={styles.recentRow}>
                      <button
                        type="button"
                        id={itemId}
                        role="option"
                        aria-selected={isActive}
                        className={`${styles.dropdownItem} ${isActive ? styles.dropdownItemActive : ''}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => executeSearch(term)}
                      >
                        <svg
                          viewBox="0 0 24 24"
                          width="15"
                          height="15"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className={styles.itemIconMuted}
                          aria-hidden="true"
                        >
                          <circle cx="12" cy="12" r="9" />
                          <path d="M12 7v5l3 2" />
                        </svg>
                        <span className={styles.itemText}>{term}</span>
                      </button>
                      <button
                        type="button"
                        className={styles.recentRemoveBtn}
                        aria-label={`${locale === 'en' ? 'Remove' : 'Hapus'} ${term}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          removeRecentSearch(term);
                          setActiveIndex(-1);
                        }}
                      >
                        ×
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          <div className={styles.dropdownSection}>
            <div className={styles.dropdownSectionHead}>
              <span className={styles.dropdownSectionTitle}>{t.search.popularTitle}</span>
            </div>
            <div className={styles.popularWrap}>
              {POPULAR_SEARCHES.map((chip) => {
                const itemId = `popular:${chip}`;
                const isActive = activeItemId === itemId;
                return (
                  <button
                    key={chip}
                    type="button"
                    id={itemId}
                    className={`${styles.popularChip} ${isActive ? styles.popularChipActive : ''}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => executeSearch(chip)}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      );
    }

    if (isFetching) {
      return (
        <>
          {renderScopeChips()}
          <div className={styles.shimmerList} aria-busy="true" aria-live="polite">
            <div className={styles.shimmerRow} />
            <div className={styles.shimmerRow} />
            <div className={styles.shimmerRowShort} />
          </div>
        </>
      );
    }

    return (
      <>
        {renderScopeChips()}
        {livePayload && livePayload.reports.length > 0 ? (
          <div className={styles.dropdownSection}>
            <div className={styles.dropdownSectionHead}>
              <span className={styles.dropdownSectionTitle}>{t.search.reportsGroup}</span>
            </div>
            <ul className={styles.dropdownList} role="listbox">
              {livePayload.reports.map((report) => {
                const itemId = `report:${report.id}`;
                const isActive = activeItemId === itemId;
                return (
                  <li key={report.id}>
                    <button
                      type="button"
                      id={itemId}
                      role="option"
                      aria-selected={isActive}
                      className={`${styles.dropdownItem} ${isActive ? styles.dropdownItemActive : ''}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => navigateToResult(`/laporan/${report.id}`, trimmedQuery)}
                    >
                      {report.thumbPath ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={report.thumbPath}
                          alt=""
                          className={styles.reportThumb}
                          loading="lazy"
                          decoding="async"
                          onError={(event) => {
                            event.currentTarget.style.display = 'none';
                          }}
                        />
                      ) : (
                        <span className={styles.reportThumbFallback} aria-hidden="true">
                          <svg
                            viewBox="0 0 24 24"
                            width="14"
                            height="14"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                          >
                            <path d="M5 7h14M5 12h14M5 17h9" />
                          </svg>
                        </span>
                      )}
                      <span className={styles.itemBody}>
                        <span className={styles.reportTitle}>{report.title}</span>
                        <span className={styles.itemSub}>
                          <span>{report.regionDisplayName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="mono">▲ {report.voteCount}</span>
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        {livePayload && livePayload.profiles.length > 0 ? (
          <div className={styles.dropdownSection}>
            <div className={styles.dropdownSectionHead}>
              <span className={styles.dropdownSectionTitle}>{t.search.profilesGroup}</span>
            </div>
            <ul className={styles.dropdownList} role="listbox">
              {livePayload.profiles.map((profile) => {
                const profileAuthorId = authorIdOf(profile);
                const itemId = `profile:${profileAuthorId ?? profile.username}`;
                const isActive = activeItemId === itemId;
                return (
                  <li key={profileAuthorId ?? profile.username}>
                    <button
                      type="button"
                      id={itemId}
                      role="option"
                      aria-selected={isActive}
                      className={`${styles.dropdownItem} ${isActive ? styles.dropdownItemActive : ''}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() =>
                        navigateToResult(`/u/${encodeURIComponent(profile.username)}`, trimmedQuery)
                      }
                    >
                      {profile.avatarUrl && !brokenProfileAvatars.has(profile.username) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={profile.avatarUrl}
                          alt=""
                          className={styles.profileAvatarImg}
                          loading="lazy"
                          decoding="async"
                          onError={() =>
                            setBrokenProfileAvatars((prev) => new Set(prev).add(profile.username))
                          }
                        />
                      ) : (
                        <span className={`${styles.profileAvatar} mono`} aria-hidden="true">
                          {profile.initials || initialsForName(profile.displayName)}
                        </span>
                      )}
                      <span className={styles.itemBody}>
                        <span className={styles.itemText}>{profile.displayName}</span>
                        <span className={styles.itemSub}>
                          <span>u/{profile.username}</span>
                          <span aria-hidden="true">·</span>
                          <span>{profile.regionHint}</span>
                          <span aria-hidden="true">·</span>
                          <span className="mono">
                            {profile.reportCount} {t.search.profileReports}
                          </span>
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        {livePayload && livePayload.regions.length > 0 ? (
          <div className={styles.dropdownSection}>
            <div className={styles.dropdownSectionHead}>
              <span className={styles.dropdownSectionTitle}>{t.search.regionsGroup}</span>
            </div>
            <ul className={styles.dropdownList} role="listbox">
              {livePayload.regions.map((region) => {
                const itemId = `region:${region.slug}`;
                const isActive = activeItemId === itemId;
                return (
                  <li key={region.slug}>
                    <button
                      type="button"
                      id={itemId}
                      role="option"
                      aria-selected={isActive}
                      className={`${styles.dropdownItem} ${isActive ? styles.dropdownItemActive : ''}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => navigateToResult(`/daerah/${region.slug}`, trimmedQuery)}
                    >
                      <span className={`${styles.regionMono} mono`} aria-hidden="true">
                        {getRegionMonogram(region.displayName)}
                      </span>
                      <span className={styles.itemBody}>
                        <span className={styles.itemText}>{region.displayName}</span>
                        <span className={`${styles.itemSub} mono`}>
                          {region.activeReports} {locale === 'en' ? 'active' : 'aktif'}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        {livePayload && livePayload.categories.length > 0 ? (
          <div className={styles.dropdownSection}>
            <div className={styles.dropdownSectionHead}>
              <span className={styles.dropdownSectionTitle}>{t.search.categoriesGroup}</span>
            </div>
            <ul className={styles.dropdownList} role="listbox">
              {livePayload.categories.map((cat) => {
                const itemId = `category:${cat.slug}`;
                const isActive = activeItemId === itemId;
                return (
                  <li key={cat.slug}>
                    <button
                      type="button"
                      id={itemId}
                      role="option"
                      aria-selected={isActive}
                      className={`${styles.dropdownItem} ${isActive ? styles.dropdownItemActive : ''}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => navigateToResult(`/?kategori=${cat.slug}`, trimmedQuery)}
                    >
                      <span className={styles.catBadge} aria-hidden="true">
                        #
                      </span>
                      <span className={styles.itemBody}>
                        <span className={styles.itemText}>
                          {t.categories[cat.slug] ?? cat.name}
                        </span>
                        <span className={`${styles.itemSub} mono`}>
                          {t.feed.resultsCount(cat.count)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        {searchFailed ? (
          <div className={styles.emptyResults} role="alert">
            <p>{t.search.searchError}</p>
            <button
              type="button"
              className={styles.clearHistoryBtn}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setSearchRetryNonce((n) => n + 1)}
            >
              {t.errors.retry}
            </button>
          </div>
        ) : !hasAnyLiveResults ? (
          <p className={styles.emptyResults}>{t.search.noResults}</p>
        ) : null}

        <div className={styles.viewAllRow}>
          <button
            type="button"
            id="view-all"
            className={`${styles.viewAllBtn} ${activeItemId === 'view-all' ? styles.dropdownItemActive : ''}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => executeSearch(trimmedQuery)}
          >
            <svg
              viewBox="0 0 24 24"
              width="15"
              height="15"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <span>
              {t.search.viewAllResults} &ldquo;<strong>{trimmedQuery}</strong>&rdquo;
              {scopedRegion ? ` (${scopedRegion.displayName})` : ''}
            </span>
          </button>
        </div>
      </>
    );
  };

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <div className={styles.leftCluster}>
          <button
            type="button"
            className={styles.iconBtn}
            onClick={onOpenMobileMenu}
            aria-label={t.nav.openMenu}
          >
            <svg
              viewBox="0 0 24 24"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M4 7h16M4 12h16M4 17h12" />
            </svg>
          </button>

          <Link href="/" className={styles.brand}>
            <BrandLogo size={30} />
            <span className={styles.brandTitle}>{t.appName}</span>
          </Link>
        </div>

        <div className={styles.searchAnchor} ref={desktopSearchContainerRef}>
          <form
            className={`${styles.searchForm} ${dropdownOpen ? styles.searchFormFocused : ''}`}
            onSubmit={handleSearchSubmit}
            role="search"
          >
            <svg
              className={styles.searchIcon}
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>

            {scopedRegion ? (
              <span className={styles.regionChip}>
                <span className={styles.regionChipText}>{scopedRegion.displayName}</span>
                <button
                  type="button"
                  className={styles.regionChipRemove}
                  aria-label={
                    locale === 'en'
                      ? `Clear ${scopedRegion.displayName} filter`
                      : `Hapus filter ${scopedRegion.displayName}`
                  }
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => clearRegionScope(searchInputRef)}
                >
                  ×
                </button>
              </span>
            ) : null}

            <input
              ref={searchInputRef}
              type="text"
              inputMode="search"
              autoComplete="off"
              maxLength={MAX_SEARCH_QUERY_LENGTH}
              className={styles.searchInput}
              placeholder={searchPlaceholder}
              value={searchValue}
              onChange={(event) => handleSearchChange(event.target.value)}
              onFocus={() => {
                setDropdownOpen(true);
                setActiveIndex(-1);
              }}
              onKeyDown={handleSearchKeyDown}
              aria-label={searchPlaceholder}
              role="combobox"
              aria-expanded={dropdownOpen}
              aria-controls="desktop-search-dropdown"
              aria-activedescendant={activeItemId}
              aria-autocomplete="list"
            />

            {searchValue.length > 0 ? (
              <button
                type="button"
                className={styles.clearInputBtn}
                aria-label={locale === 'en' ? 'Clear search' : 'Hapus pencarian'}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setSearchValue('');
                  setActiveIndex(-1);
                  searchInputRef.current?.focus();
                }}
              >
                ×
              </button>
            ) : !dropdownOpen ? (
              <kbd className={`${styles.kbdHint} mono`} aria-hidden="true">
                /
              </kbd>
            ) : null}
          </form>

          {dropdownOpen && !mobileSearchOpen ? (
            <div id="desktop-search-dropdown" className={styles.searchDropdown}>
              {renderDropdownContent()}
            </div>
          ) : null}
        </div>

        <div className={styles.rightCluster}>
          <button
            type="button"
            className={`${styles.iconBtn} ${styles.mobileSearchBtn}`}
            onClick={openMobileSearch}
            aria-label={searchPlaceholder}
          >
            <svg
              viewBox="0 0 24 24"
              width="19"
              height="19"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
          </button>

          <Link href="/lapor" className={styles.createBtn}>
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            <span className={styles.createLabel}>{t.nav.createReportCta}</span>
          </Link>

          <NotificationBell />

          <div className={styles.menuAnchor} ref={menuContainerRef}>
            <button
              type="button"
              className={user ? styles.avatarTrigger : styles.guestTrigger}
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-label={user ? `${user.displayName} (${roleLabel})` : t.auth.signIn}
            >
              {user ? (
                user.avatarUrl && brokenAvatarSrc !== user.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={user.avatarUrl}
                    alt={user.displayName}
                    className={styles.avatarImg}
                    onError={() => setBrokenAvatarSrc(user.avatarUrl ?? null)}
                  />
                ) : (
                  <span className={`${styles.avatar} mono`}>
                    {user.initials || initialsForName(user.displayName)}
                  </span>
                )
              ) : (
                <>
                  <svg
                    viewBox="0 0 24 24"
                    width="18"
                    height="18"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="8.5" r="3.5" />
                    <path d="M5.5 19.5c1.3-3 3.7-4.5 6.5-4.5s5.2 1.5 6.5 4.5" />
                  </svg>
                  <span className={styles.guestLabel}>{t.auth.signIn}</span>
                </>
              )}
            </button>

            {menuOpen ? (
              <div className={styles.popover} role="menu">
                <div className={styles.popoverHeader}>
                  {user ? (
                    <Link
                      href={`/u/${encodeURIComponent(user.username)}`}
                      className={styles.userRowLink}
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                    >
                      {user.avatarUrl && brokenAvatarSrc !== user.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={user.avatarUrl}
                          alt={user.displayName}
                          className={styles.avatarLgImg}
                          onError={() => setBrokenAvatarSrc(user.avatarUrl ?? null)}
                        />
                      ) : (
                        <span className={`${styles.avatarLg} mono`}>
                          {user.initials || initialsForName(user.displayName)}
                        </span>
                      )}
                      <div className={styles.userMeta}>
                        <span className={styles.userName}>{user.displayName}</span>
                        <span className={styles.userSubMeta}>
                          <span className={styles.userHandle} title={`u/${user.username}`}>
                            u/{user.username}
                          </span>
                          <span className={styles.roleChip}>{roleLabel}</span>
                        </span>
                      </div>
                      <span className={styles.userRowChevron} aria-hidden="true">
                        ›
                      </span>
                    </Link>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                      <Link
                        href="/masuk"
                        className={styles.popoverSignInBtn}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                        onClick={() => setMenuOpen(false)}
                      >
                        {t.auth.signIn}
                      </Link>
                      <Link
                        href="/daftar"
                        className={styles.menuItem}
                        role="menuitem"
                        onClick={() => setMenuOpen(false)}
                      >
                        {locale === 'en' ? 'Create account' : 'Daftar akun'}
                      </Link>
                      <button
                        type="button"
                        className={styles.menuItem}
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenAuth();
                        }}
                      >
                        {locale === 'en' ? 'Quick demo account' : 'Pratinjau akun demo'}
                      </button>
                    </div>
                  )}
                </div>

                <div className={styles.popoverDivider} />

                <div className={styles.controlRow}>
                  <span className={styles.controlLabel}>{t.settings.themeLabel}</span>
                  <div className={styles.segmented} role="group" aria-label={t.settings.themeLabel}>
                    <button
                      type="button"
                      className={`${styles.segBtn} ${theme === 'light' ? styles.segBtnActive : ''}`}
                      onClick={() => applyTheme('light')}
                      aria-pressed={theme === 'light'}
                    >
                      {t.theme.light}
                    </button>
                    <button
                      type="button"
                      className={`${styles.segBtn} ${theme === 'dark' ? styles.segBtnActive : ''}`}
                      onClick={() => applyTheme('dark')}
                      aria-pressed={theme === 'dark'}
                    >
                      {t.theme.dark}
                    </button>
                  </div>
                </div>

                <div className={styles.controlRow}>
                  <span className={styles.controlLabel}>{t.settings.languageLabel}</span>
                  <div
                    className={styles.segmented}
                    role="group"
                    aria-label={t.settings.languageLabel}
                  >
                    <button
                      type="button"
                      className={`${styles.segBtn} mono ${locale === 'id' ? styles.segBtnActive : ''}`}
                      onClick={() => setLocale('id')}
                      aria-pressed={locale === 'id'}
                    >
                      ID
                    </button>
                    <button
                      type="button"
                      className={`${styles.segBtn} mono ${locale === 'en' ? styles.segBtnActive : ''}`}
                      onClick={() => setLocale('en')}
                      aria-pressed={locale === 'en'}
                    >
                      EN
                    </button>
                  </div>
                </div>

                <div className={styles.popoverDivider} />

                <div className={styles.menuList}>
                  <Link
                    href="/pengaturan"
                    className={styles.menuItem}
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                  >
                    {t.nav.settings}
                  </Link>
                  {isMod ? (
                    <Link
                      href="/admin"
                      className={styles.menuItem}
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                    >
                      {t.nav.moderation}
                    </Link>
                  ) : null}
                  <Link
                    href="/aturan"
                    className={styles.menuItem}
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                  >
                    {t.nav.rules}
                  </Link>
                </div>

                {user ? (
                  <>
                    <div className={styles.popoverDivider} />
                    <div className={styles.menuList}>
                      <button
                        type="button"
                        className={styles.menuItem}
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenAuth();
                        }}
                      >
                        {locale === 'en' ? 'Switch account' : 'Ganti akun'}
                      </button>
                      <button
                        type="button"
                        className={`${styles.menuItem} ${styles.menuItemDanger}`}
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          void signOutEverywhere().then((ok) => {
                            pushToast(
                              ok
                                ? locale === 'en'
                                  ? 'Signed out.'
                                  : 'Berhasil keluar.'
                                : locale === 'en'
                                  ? 'Signed out on this device; server session could not be confirmed.'
                                  : 'Keluar di perangkat ini; sesi server belum terkonfirmasi.',
                              ok ? 'neutral' : 'accent',
                            );
                          });
                        }}
                      >
                        {t.auth.signOut}
                      </button>
                    </div>
                  </>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Sleek Inline Mobile Search Overlay + Live Dropdown */}
      {mobileSearchOpen ? (
        <div className={styles.mobileSearchOverlay} ref={mobileSearchContainerRef}>
          <form className={styles.mobileSearchForm} onSubmit={handleSearchSubmit} role="search">
            <button
              type="button"
              className={styles.mobileBackBtn}
              onClick={() => {
                setMobileSearchOpen(false);
                setDropdownOpen(false);
                setActiveIndex(-1);
              }}
              aria-label={t.nav.closeMenu}
            >
              <svg
                viewBox="0 0 24 24"
                width="20"
                height="20"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M19 12H5M12 19l-7-7 7-7" />
              </svg>
            </button>

            <div className={styles.mobileInputShell}>
              {scopedRegion ? (
                <span className={styles.regionChip}>
                  <span className={styles.regionChipText}>{scopedRegion.displayName}</span>
                  <button
                    type="button"
                    className={styles.regionChipRemove}
                    aria-label={
                      locale === 'en'
                        ? `Clear ${scopedRegion.displayName} filter`
                        : `Hapus filter ${scopedRegion.displayName}`
                    }
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => clearRegionScope(mobileSearchInputRef)}
                  >
                    ×
                  </button>
                </span>
              ) : null}
              <input
                ref={mobileSearchInputRef}
                type="text"
                inputMode="search"
                autoComplete="off"
                maxLength={MAX_SEARCH_QUERY_LENGTH}
                className={styles.mobileSearchInput}
                placeholder={searchPlaceholder}
                value={searchValue}
                onChange={(event) => handleSearchChange(event.target.value)}
                onFocus={() => setDropdownOpen(true)}
                onKeyDown={handleSearchKeyDown}
                aria-label={searchPlaceholder}
                role="combobox"
                aria-expanded={dropdownOpen}
                aria-controls="mobile-search-dropdown"
                aria-activedescendant={activeItemId}
                aria-autocomplete="list"
              />
              {searchValue ? (
                <button
                  type="button"
                  className={styles.clearInputBtn}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setSearchValue('');
                    setActiveIndex(-1);
                    mobileSearchInputRef.current?.focus();
                  }}
                  aria-label={locale === 'en' ? 'Clear' : 'Hapus'}
                >
                  ×
                </button>
              ) : null}
            </div>
          </form>

          {dropdownOpen ? (
            <div id="mobile-search-dropdown" className={styles.mobileSearchDropdown}>
              {renderDropdownContent()}
            </div>
          ) : null}
        </div>
      ) : null}
    </header>
  );
}
