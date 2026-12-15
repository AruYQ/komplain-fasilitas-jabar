'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useDummyUser } from '@/lib/dummy-auth';
import { NAV_ITEMS, NavSectionIcon, resolveActiveNavIndex } from './NavIcons';
import styles from './MobileTopBar.module.css';

interface MobileTopBarProps {
  onOpenAuth: () => void;
}

export function MobileTopBar({ onOpenAuth }: MobileTopBarProps) {
  const pathname = usePathname();
  const activeIndex = resolveActiveNavIndex(pathname);
  const activeItem = NAV_ITEMS[activeIndex] ?? NAV_ITEMS[0];
  const user = useDummyUser();
  const [drawerPath, setDrawerPath] = useState<string | null>(null);
  const drawerOpen = drawerPath === pathname;

  useEffect(() => {
    if (!drawerOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerPath(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [drawerOpen]);

  return (
    <>
      <header className={styles.topBar}>
        <button
          type="button"
          className={styles.menuBtn}
          onClick={() => setDrawerPath(pathname)}
          aria-label="Buka menu navigasi"
          aria-expanded={drawerOpen}
          aria-controls="mobile-nav-drawer"
        >
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M4 7h16M4 12h16M4 17h12" />
          </svg>
        </button>

        <div className={styles.titleBlock}>
          <span className={styles.brandName}>Komplain Jabar</span>
          <span className={`${styles.sectionTag} mono`}>{activeItem?.label ?? 'Beranda'}</span>
        </div>

        <button
          type="button"
          className={styles.accountPill}
          onClick={onOpenAuth}
          aria-label={user ? `Akun aktif ${user.displayName}` : 'Masuk dummy'}
        >
          <span className="mono">{user ? user.initials : 'Masuk'}</span>
        </button>
      </header>

      {drawerOpen ? (
        <div
          className={styles.drawerBackdrop}
          onClick={(event) => {
            if (event.target === event.currentTarget) setDrawerPath(null);
          }}
        >
          <aside
            id="mobile-nav-drawer"
            className={styles.drawer}
            role="dialog"
            aria-modal="true"
            aria-label="Menu navigasi"
          >
            <div className={styles.drawerHead}>
              <div>
                <p className={styles.drawerTitle}>Komplain Fasilitas Jabar</p>
                <p className={`${styles.drawerSub} mono`}>27 Kab/Kota Jawa Barat</p>
              </div>
              <button
                type="button"
                className={styles.closeBtn}
                onClick={() => setDrawerPath(null)}
                aria-label="Tutup menu navigasi"
              >
                <svg
                  viewBox="0 0 24 24"
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* No checkmarks and no section numbers — active state shown via tone & weight */}
            <nav aria-label="Menu halaman">
              <ul className={styles.drawerList}>
                {NAV_ITEMS.map((item, idx) => {
                  const isActive = activeIndex === idx;
                  return (
                    <li key={item.key}>
                      <Link
                        href={item.href}
                        className={`${styles.drawerLink} ${isActive ? styles.drawerLinkActive : ''}`}
                        aria-current={isActive ? 'page' : undefined}
                        onClick={() => setDrawerPath(null)}
                      >
                        <span className={styles.drawerIconWell}>
                          <NavSectionIcon section={item.key} className={styles.drawerIcon} />
                        </span>
                        <span className={styles.drawerLabel}>{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>

            <div className={styles.drawerFooter}>
              <div className={styles.drawerControlRow}>
                <span className={styles.controlLabel}>Tema</span>
                <ThemeToggle showLabel />
              </div>

              <button
                type="button"
                className={styles.drawerAuthBtn}
                onClick={() => {
                  setDrawerPath(null);
                  onOpenAuth();
                }}
              >
                <span>{user ? `${user.displayName} (${user.role})` : 'Masuk akun dummy'}</span>
                <span className="mono">Ubah</span>
              </button>
            </div>
          </aside>
        </div>
      ) : null}
    </>
  );
}
