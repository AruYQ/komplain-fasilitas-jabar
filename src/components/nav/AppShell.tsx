'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { OfflineBanner } from '@/components/ui/OfflineBanner';
import { ToastViewport } from '@/components/ui/ToastViewport';
import type { ProvinceStatsSummary, RegionStatsItem } from '@/features/reports/types';
import { useI18n } from '@/lib/preferences-store';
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
  const { t } = useI18n();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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

  return (
    <div className={styles.shell}>
      <OfflineBanner />
      <TopHeader
        onOpenAuth={() => setAuthModalOpen(true)}
        onOpenMobileMenu={() => setMobileMenuOpen(true)}
      />

      <div className={styles.grid}>
        <div className={styles.leftCol}>
          <div className={styles.stickyRail}>
            <LeftSidebar regions={regions} />
          </div>
        </div>

        <main className={styles.centerCol}>{children}</main>

        <div className={styles.rightCol}>
          <div className={styles.stickyRail}>
            <RightSidebar regions={regions} summary={summary} />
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
              <strong className={styles.drawerBrand}>{t.appName}</strong>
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
