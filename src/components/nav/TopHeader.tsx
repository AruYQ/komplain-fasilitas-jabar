'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useDummyUser } from '@/lib/dummy-auth';
import { useI18n } from '@/lib/preferences-store';
import styles from './TopHeader.module.css';

interface TopHeaderProps {
  onOpenAuth: () => void;
  onOpenMobileMenu: () => void;
}

export function TopHeader({ onOpenAuth, onOpenMobileMenu }: TopHeaderProps) {
  const router = useRouter();
  const user = useDummyUser();
  const { locale, t, toggleLocale } = useI18n();
  const [searchValue, setSearchValue] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleSlash = (event: KeyboardEvent) => {
      if (event.key !== '/') return;
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      event.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', handleSlash);
    return () => window.removeEventListener('keydown', handleSlash);
  }, []);

  const handleSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const q = searchValue.trim();
    router.push(q ? `/?q=${encodeURIComponent(q)}` : '/');
  };

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <div className={styles.leftCluster}>
          <button
            type="button"
            className={styles.menuBtn}
            onClick={onOpenMobileMenu}
            aria-label={t.nav.openMenu}
          >
            <svg
              viewBox="0 0 24 24"
              width="19"
              height="19"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M4 7h16M4 12h16M4 17h12" />
            </svg>
          </button>

          <Link href="/" className={styles.brand}>
            <span className={styles.brandMark} aria-hidden="true">
              JB
            </span>
            <span className={styles.brandText}>
              <span className={styles.brandTitle}>{t.appName}</span>
              <span className={`${styles.brandScope} mono`}>{t.scopeBadge}</span>
            </span>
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
            aria-label={t.nav.searchPlaceholder}
          />
        </form>

        <div className={styles.rightCluster}>
          <Link href="/lapor" className={styles.createBtn}>
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              aria-hidden="true"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            <span className={styles.createLabel}>{t.nav.createReportCta}</span>
          </Link>

          <button
            type="button"
            className={`${styles.langBtn} mono`}
            onClick={toggleLocale}
            aria-label={
              locale === 'id' ? 'Switch language to English' : 'Ganti bahasa ke Indonesia'
            }
            title={
              locale === 'id'
                ? 'Bahasa Indonesia (klik ke English)'
                : 'English (click for Indonesia)'
            }
          >
            {locale.toUpperCase()}
          </button>

          <ThemeToggle />

          <button
            type="button"
            className={styles.accountBtn}
            onClick={onOpenAuth}
            aria-label={user ? `${user.displayName} (${user.role})` : t.auth.signIn}
          >
            {user ? (
              <>
                <span className={`${styles.avatar} mono`}>{user.initials}</span>
                <span className={styles.accountName}>{user.displayName.split(' ')[0]}</span>
              </>
            ) : (
              <span>{t.auth.signIn}</span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
