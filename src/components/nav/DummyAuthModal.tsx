'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { Button, SubtleBox } from '@/components/ui/Primitives';
import { DUMMY_PERSONAS, setDummyUser, useDummyUser } from '@/lib/dummy-auth';
import { useI18n } from '@/lib/preferences-store';
import { pushToast } from '@/lib/toast-store';
import styles from './DummyAuthModal.module.css';

interface DummyAuthModalProps {
  open: boolean;
  onClose: () => void;
}

export function DummyAuthModal({ open, onClose }: DummyAuthModalProps) {
  const activeUser = useDummyUser();
  const { t } = useI18n();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const selectPersona = (id: string | null, label: string) => {
    setDummyUser(id);
    pushToast(label);
    onClose();
  };

  return (
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="dummy-auth-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.dialog}>
        <div className={styles.header}>
          <div>
            <span className={`${styles.badge} mono`}>{t.auth.dummyBadge}</span>
            <h2 id="dummy-auth-title" className={styles.title}>
              {t.auth.dummyTitle}
            </h2>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label={t.nav.closeMenu}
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

        <p className={styles.subtitle}>{t.auth.dummySubtitle}</p>

        {/* Future Google OAuth button prepared cleanly */}
        <div className={styles.googleBox}>
          <button
            type="button"
            className={styles.googleBtn}
            onClick={() => pushToast(t.auth.googlePendingNote)}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.7-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1C3.3 21.3 7.3 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.3 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3V6.6H1.3C.5 8.2 0 10.1 0 12s.5 3.8 1.3 5.4l4-3.1z"
              />
              <path
                fill="#EA4335"
                d="M12 4.8c1.8 0 3.4.6 4.6 1.8l3.5-3.5C18 1.1 15.2 0 12 0 7.3 0 3.3 2.7 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z"
              />
            </svg>
            <span>{t.auth.googleButton}</span>
          </button>
          <span className={styles.googleNote}>{t.auth.googlePendingNote}</span>
        </div>

        <div className={styles.personaList}>
          {DUMMY_PERSONAS.map((persona) => {
            const isActive = activeUser?.id === persona.id;
            return (
              <button
                key={persona.id}
                type="button"
                className={`${styles.personaBtn} ${isActive ? styles.personaBtnActive : ''}`}
                onClick={() =>
                  selectPersona(persona.id, `${persona.displayName} (${persona.role}) aktif.`)
                }
              >
                <span className={`${styles.avatar} mono`}>{persona.initials}</span>
                <span className={styles.personaInfo}>
                  <span className={styles.personaName}>{persona.displayName}</span>
                  <span className={`${styles.personaMeta} mono`}>
                    @{persona.username} · {persona.role} · {persona.regionHint}
                  </span>
                </span>
                <span className={`${styles.stateLabel} mono`}>
                  {isActive ? t.auth.activeLabel : t.auth.chooseLabel}
                </span>
              </button>
            );
          })}
        </div>

        <SubtleBox className={styles.footerRow}>
          <Link href="/pengaturan" className={styles.settingsLink} onClick={onClose}>
            {t.auth.openSettings} →
          </Link>
          {activeUser ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => selectPersona(null, `${t.auth.guestMode} aktif.`)}
            >
              {t.auth.signOut}
            </Button>
          ) : null}
        </SubtleBox>
      </div>
    </div>
  );
}
