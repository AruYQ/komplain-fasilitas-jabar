'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { DUMMY_PERSONAS, setDummyUser, signOutEverywhere, useDummyUser } from '@/lib/dummy-auth';
import { useI18n } from '@/lib/preferences-store';
import { pushToast } from '@/lib/toast-store';
import styles from './DummyAuthModal.module.css';

interface DummyAuthModalProps {
  open: boolean;
  onClose: () => void;
}

export function DummyAuthModal({ open, onClose }: DummyAuthModalProps) {
  const activeUser = useDummyUser();
  const { locale, t } = useI18n();
  const isEn = locale === 'en';
  const showDemoPersonas =
    process.env.NEXT_PUBLIC_DISABLE_DEMO_PERSONAS !== 'true' &&
    (process.env.NODE_ENV !== 'production' ||
      process.env.NEXT_PUBLIC_ENABLE_DEMO_PERSONAS === 'true');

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
    // Last click wins inside setDummyUser; toast/close only after this
    // selection actually applied, never for a superseded or failed switch.
    void setDummyUser(id).then((applied) => {
      if (applied) {
        pushToast(label);
        onClose();
      }
    });
  };

  const handleSignOut = () => {
    void signOutEverywhere().then((ok) => {
      pushToast(
        ok
          ? isEn
            ? 'Signed out.'
            : 'Berhasil keluar.'
          : isEn
            ? 'Signed out on this device; server session could not be confirmed.'
            : 'Keluar di perangkat ini; sesi server belum terkonfirmasi.',
        ok ? 'neutral' : 'accent',
      );
      onClose();
    });
  };

  const formatRole = (role: string) => {
    if (role === 'admin') return 'Admin';
    if (role === 'moderator') return 'Moderator';
    return isEn ? 'Citizen' : 'Warga';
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
          <h2 id="dummy-auth-title" className={styles.title}>
            {t.auth.dummyTitle}
          </h2>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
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

        <div className={styles.authActions}>
          <Link href="/masuk" className={styles.primaryAuthBtn} onClick={onClose}>
            <span>{isEn ? 'Sign in / OTP' : 'Masuk Akun / OTP'}</span>
          </Link>

          <Link href="/daftar" className={styles.googleBtn} onClick={onClose}>
            <span className={styles.googleLeft}>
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
              <span>{isEn ? 'Sign Up / Google' : 'Daftar Akun / Google'}</span>
            </span>
          </Link>
        </div>

        {showDemoPersonas ? (
          <>
            <div className={styles.dividerRow}>
              <span className={styles.dividerLine} />
              <span className={styles.dividerText}>
                {isEn ? 'Demo Account Preview' : 'Pratinjau Akun Demo'}
              </span>
              <span className={styles.dividerLine} />
            </div>

            <div className={styles.personaList}>
              {DUMMY_PERSONAS.map((persona) => {
                const isActive = activeUser?.id === persona.id;
                const roleText = formatRole(persona.role);
                return (
                  <button
                    key={persona.id}
                    type="button"
                    className={`${styles.personaBtn} ${isActive ? styles.personaBtnActive : ''}`}
                    onClick={() =>
                      selectPersona(
                        persona.id,
                        isEn
                          ? `Signed in as ${persona.displayName}`
                          : `Masuk sebagai ${persona.displayName}`,
                      )
                    }
                  >
                    <span className={`${styles.avatar} mono`}>{persona.initials}</span>
                    <span className={styles.personaName}>{persona.displayName}</span>
                    <span className={styles.rolePill}>{roleText}</span>
                    {isActive ? (
                      <svg
                        className={styles.checkIcon}
                        viewBox="0 0 24 24"
                        width="16"
                        height="16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-label={t.auth.activeLabel}
                      >
                        <path d="m5 12 5 5L20 7" />
                      </svg>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </>
        ) : null}

        {activeUser ? (
          <button type="button" className={styles.signOutBtn} onClick={handleSignOut}>
            {t.auth.signOut}
          </button>
        ) : null}
      </div>
    </div>
  );
}
