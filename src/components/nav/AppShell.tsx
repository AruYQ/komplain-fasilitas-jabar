'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { OfflineBanner } from '@/components/ui/OfflineBanner';
import { ToastViewport } from '@/components/ui/ToastViewport';
import type { ProvinceStatsSummary, RegionStatsItem } from '@/features/reports/types';
import { SESSION_EXPIRED_EVENT } from '@/lib/dummy-auth';
import { useI18n } from '@/lib/preferences-store';
import { pushToast } from '@/lib/toast-store';
import { BrandLogo } from './BrandLogo';
import { DummyAuthModal } from './DummyAuthModal';
import { LeftSidebar } from './LeftSidebar';
import { MobileBottomBar } from './MobileBottomBar';
import { RightSidebar } from './RightSidebar';
import { TopHeader } from './TopHeader';
import styles from './AppShell.module.css';

interface AppShellProps {
  children: ReactNode;
  regions: RegionStatsItem[];
  summary: ProvinceStatsSummary;
}

export function AppShell({ children, regions, summary }: AppShellProps) {
  const pathname = usePathname();
  const { locale, t } = useI18n();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const isStandaloneAuthRoute =
    pathname === '/masuk' ||
    pathname.startsWith('/masuk/') ||
    pathname === '/daftar' ||
    pathname.startsWith('/daftar/');

  useEffect(() => {
    const handleSessionExpired = () => pushToast(t.auth.sessionExpired, 'accent');
    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
  }, [t.auth.sessionExpired]);

  useEffect(() => {
    const handleOpenAuth = () => setAuthModalOpen(true);
    window.addEventListener('kfj-open-auth', handleOpenAuth);
    return () => window.removeEventListener('kfj-open-auth', handleOpenAuth);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [mobileMenuOpen]);

  if (isStandaloneAuthRoute) {
    return (
      <div className={styles.standaloneShell}>
        <OfflineBanner />
        {children}
        <DummyAuthModal open={authModalOpen} onClose={() => setAuthModalOpen(false)} />
        <ToastViewport />
      </div>
    );
  }

  return (
    <div className={styles.shell}>
      <OfflineBanner />
      <TopHeader
        onOpenAuth={() => setAuthModalOpen(true)}
        onOpenMobileMenu={() => setMobileMenuOpen(true)}
      />

      <div
        className={`${styles.layoutFrame} ${sidebarCollapsed ? styles.layoutFrameCollapsed : ''}`}
      >
        {/* Flush left Reddit-style rail with signature circular divider toggle */}
        <div className={styles.leftCol}>
          <div className={styles.stickyRail}>
            {!sidebarCollapsed ? <LeftSidebar regions={regions} /> : null}
          </div>

          <button
            type="button"
            className={styles.railToggleBtn}
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            aria-expanded={!sidebarCollapsed}
            aria-label={
              sidebarCollapsed
                ? locale === 'en'
                  ? 'Expand navigation sidebar'
                  : 'Buka sidebar navigasi'
                : locale === 'en'
                  ? 'Collapse navigation sidebar'
                  : 'Lipat sidebar navigasi'
            }
            title={
              sidebarCollapsed
                ? locale === 'en'
                  ? 'Expand sidebar'
                  : 'Buka sidebar'
                : locale === 'en'
                  ? 'Collapse sidebar'
                  : 'Lipat sidebar'
            }
          >
            <svg
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {sidebarCollapsed ? <path d="m9 6 6 6-6 6" /> : <path d="M4 7h16M4 12h16M4 17h12" />}
            </svg>
          </button>
        </div>

        <div className={styles.workspaceArea}>
          <main className={styles.centerCol}>{children}</main>

          <div className={styles.rightCol}>
            <div className={styles.rightStickyRail}>
              <RightSidebar regions={regions} summary={summary} />
            </div>
          </div>
        </div>
      </div>

      {/* Mobile / Tablet Slide-over Drawer containing LeftSidebar */}
      {mobileMenuOpen ? (
        <div
          className={styles.drawerBackdrop}
          onClick={(event) => {
            if (event.target === event.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <aside className={styles.drawerPanel} role="dialog" aria-modal="true" aria-label="Menu">
            <div className={styles.drawerHead}>
              <span className={styles.drawerBrandWrap}>
                <BrandLogo size={24} />
                <strong className={styles.drawerBrand}>{t.appName}</strong>
              </span>
              <button
                type="button"
                className={styles.drawerClose}
                onClick={() => setMobileMenuOpen(false)}
                aria-label={t.nav.closeMenu}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="18"
                  height="18"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
            <LeftSidebar regions={regions} onNavigate={() => setMobileMenuOpen(false)} />
          </aside>
        </div>
      ) : null}

      <MobileBottomBar />
      <DummyAuthModal open={authModalOpen} onClose={() => setAuthModalOpen(false)} />
      <ToastViewport />
    </div>
  );
}
