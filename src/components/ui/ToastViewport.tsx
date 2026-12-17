'use client';

import { useI18n } from '@/lib/preferences-store';
import { dismissToast, useToasts } from '@/lib/toast-store';
import styles from './ToastViewport.module.css';

export function ToastViewport() {
  const { t } = useI18n();
  const toasts = useToasts();

  if (toasts.length === 0) return null;

  return (
    <div className={styles.viewport} aria-live="polite" aria-atomic="true">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className={`${styles.toast} ${toast.tone === 'accent' ? styles.toastAccent : ''}`}
        >
          <span className={styles.message}>{toast.message}</span>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={() => dismissToast(toast.id)}
            aria-label={t.common.dismissNotification}
          >
            <svg
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      ))}
    </div>
  );
}
