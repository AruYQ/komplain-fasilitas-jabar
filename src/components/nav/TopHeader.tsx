'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { setDummyUser, useDummyUser } from '@/lib/dummy-auth';
import { isModeratorRole } from '@/lib/dummy-personas-utils';
import { useI18n } from '@/lib/preferences-store';
import { applyTheme, useTheme } from '@/lib/theme-store';
import { pushToast } from '@/lib/toast-store';
import styles from './TopHeader.module.css';

interface TopHeaderProps {
  onOpenAuth: () => void;
  onOpenMobileMenu: () => void;
}

export function TopHeader({ onOpenAuth, onOpenMobileMenu }: TopHeaderProps) {
  const router = useRouter();
  const user = useDummyUser();
  const theme = useTheme();
  const { locale, t, setLocale } = useI18n();
  const [searchValue, setSearchValue] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  const isMod = isModeratorRole(user?.role);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        setMobileSearchOpen(false);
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

  const handleSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const q = searchValue.trim();
    setMobileSearchOpen(false);
    router.push(q ? `/?q=${encodeURIComponent(q)}` : '/');
  };

  const openMobileSearch = () => {
    setMenuOpen(false);
    setMobileSearchOpen(true);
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
            <span className={styles.brandMark} aria-hidden="true">
              JB
            </span>
            <span className={styles.brandTitle}>{t.appName}</span>
          </Link>
        </div>

        <form className={styles.searchForm} onSubmit={handleSearchSubmit} role="search">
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
          <input
            ref={searchInputRef}
            type="search"
            className={styles.searchInput}
            placeholder={t.nav.searchPlaceholder}
            value={searchValue}
            onChange={(event) => setSearchValue(event.target.value)}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            aria-label={t.nav.searchPlaceholder}
          />
          {!searchFocused && !searchValue ? (
            <kbd className={`${styles.kbdHint} mono`} aria-hidden="true">
              /
            </kbd>
          ) : null}
        </form>

        <div className={styles.rightCluster}>
          <button
            type="button"
            className={`${styles.iconBtn} ${styles.mobileSearchBtn}`}
            onClick={openMobileSearch}
            aria-label={t.nav.searchPlaceholder}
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
                <span className={`${styles.avatar} mono`}>{user.initials}</span>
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
                    <div className={styles.userRow}>
                      <span className={`${styles.avatarLg} mono`}>{user.initials}</span>
                      <div className={styles.userMeta}>
                        <span className={styles.userName}>{user.displayName}</span>
                        <span className={styles.roleChip}>{roleLabel}</span>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className={styles.popoverSignInBtn}
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenAuth();
                      }}
                    >
                      {t.auth.signIn}
                    </button>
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
                          setDummyUser(null);
                          setMenuOpen(false);
                          pushToast(locale === 'en' ? 'Signed out.' : 'Berhasil keluar.');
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

      {/* Sleek Inline Mobile Search Overlay */}
      {mobileSearchOpen ? (
        <div className={styles.mobileSearchOverlay}>
          <form className={styles.mobileSearchForm} onSubmit={handleSearchSubmit} role="search">
            <button
              type="button"
              className={styles.mobileBackBtn}
              onClick={() => setMobileSearchOpen(false)}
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
            <input
              ref={mobileSearchInputRef}
              type="search"
              className={styles.mobileSearchInput}
              placeholder={t.nav.searchPlaceholder}
              value={searchValue}
              onChange={(event) => setSearchValue(event.target.value)}
              aria-label={t.nav.searchPlaceholder}
            />
            {searchValue ? (
              <button
                type="button"
                className={styles.mobileClearBtn}
                onClick={() => {
                  setSearchValue('');
                  mobileSearchInputRef.current?.focus();
                }}
                aria-label={locale === 'en' ? 'Clear' : 'Hapus'}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            ) : null}
          </form>
        </div>
      ) : null}
    </header>
  );
}
