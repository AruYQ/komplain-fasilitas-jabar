'use client';

import { useSyncExternalStore } from 'react';
import { useI18n } from '@/lib/preferences-store';

function subscribeOnline(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
}

function getOnlineSnapshot(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine;
}

function getServerOnlineSnapshot(): boolean {
  return true;
}

export function OfflineBanner() {
  const isOnline = useSyncExternalStore(
    subscribeOnline,
    getOnlineSnapshot,
    getServerOnlineSnapshot,
  );
  const { t } = useI18n();

  if (isOnline) return null;

  return (
    <div
      role="status"
      style={{
        backgroundColor: 'var(--accent)',
        color: 'var(--on-accent)',
        textAlign: 'center',
        padding: '0.45rem 1rem',
        fontSize: '0.82rem',
        fontWeight: 600,
      }}
    >
      {t.feed.offlineBanner}
    </div>
  );
}
