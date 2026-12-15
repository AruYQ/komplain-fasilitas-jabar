'use client';

import { useState, type ReactNode } from 'react';
import { ToastViewport } from '@/components/ui/ToastViewport';
import { DummyAuthModal } from './DummyAuthModal';
import { MobileTopBar } from './MobileTopBar';
import { SignatureNavbar } from './SignatureNavbar';
import styles from './AppShell.module.css';

export function AppShell({ children }: { children: ReactNode }) {
  const [authModalOpen, setAuthModalOpen] = useState(false);

  return (
    <div className={styles.shell}>
      <MobileTopBar onOpenAuth={() => setAuthModalOpen(true)} />
      <main className={styles.main}>
        <div className={styles.container}>{children}</div>
      </main>
      <SignatureNavbar onOpenAuth={() => setAuthModalOpen(true)} />
      <DummyAuthModal open={authModalOpen} onClose={() => setAuthModalOpen(false)} />
      <ToastViewport />
    </div>
  );
}
