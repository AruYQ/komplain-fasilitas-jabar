'use client';

import { useEffect } from 'react';
import { DUMMY_PERSONAS, setDummyUser, useDummyUser } from '@/lib/dummy-auth';
import { pushToast } from '@/lib/toast-store';
import { Button, WellBox } from '@/components/ui/Primitives';
import styles from './DummyAuthModal.module.css';

interface DummyAuthModalProps {
  open: boolean;
  onClose: () => void;
}

export function DummyAuthModal({ open, onClose }: DummyAuthModalProps) {
  const activeUser = useDummyUser();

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
            <span className={`${styles.badge} mono`}>Mode Pengembangan · Login Dummy</span>
            <h2 id="dummy-auth-title" className={styles.title}>
              Pilih Peran Sementara
            </h2>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Tutup jendela login dummy"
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

        <p className={styles.subtitle}>
          Autentikasi produksi akan disambungkan pada Fase 2 setelah metode login final diputuskan.
          Pilih akun simulasi di bawah untuk menguji alur warga atau moderator.
        </p>

        <div className={styles.personaList}>
          {DUMMY_PERSONAS.map((persona) => {
            const isActive = activeUser?.id === persona.id;
            return (
              <button
                key={persona.id}
                type="button"
                className={`${styles.personaBtn} ${isActive ? styles.personaBtnActive : ''}`}
                onClick={() =>
                  selectPersona(persona.id, `Masuk sementara sebagai ${persona.displayName}.`)
                }
              >
                <span className={`${styles.avatar} mono`}>{persona.initials}</span>
                <span className={styles.personaInfo}>
                  <span className={styles.personaName}>{persona.displayName}</span>
                  <span className={`${styles.personaMeta} mono`}>
                    @{persona.username} · {persona.role} · {persona.regionHint}
                  </span>
                </span>
                <span className={`${styles.stateLabel} mono`}>{isActive ? 'Aktif' : 'Pilih'}</span>
              </button>
            );
          })}
        </div>

        <WellBox className={styles.footerWell}>
          <span className={styles.footerHint}>
            {activeUser
              ? `Aktif sekarang: ${activeUser.displayName} (${activeUser.role}).`
              : 'Saat ini berada dalam mode pembaca publik (belum masuk).'}
          </span>
          {activeUser ? (
            <Button
              variant="secondary"
              onClick={() => selectPersona(null, 'Keluar ke mode pembaca publik.')}
            >
              Keluar
            </Button>
          ) : null}
        </WellBox>
      </div>
    </div>
  );
}
