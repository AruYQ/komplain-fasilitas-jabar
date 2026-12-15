'use client';

import { useDummyUser } from '@/lib/dummy-auth';
import socketStyles from './CircularSocket.module.css';

interface AccountSocketProps {
  onOpenAuth: () => void;
  socketTestId?: string;
}

export function AccountSocket({ onOpenAuth, socketTestId }: AccountSocketProps) {
  const user = useDummyUser();

  return (
    <div className={socketStyles.socket} data-testid={socketTestId}>
      <button
        type="button"
        className={`${socketStyles.disc} ${user ? socketStyles.discAccent : ''}`}
        onClick={onOpenAuth}
        aria-label={
          user
            ? `Akun aktif: ${user.displayName} (mode dummy) — klik untuk ganti`
            : 'Masuk akun dummy'
        }
        title={user ? `${user.displayName} (${user.role})` : 'Masuk akun (dummy sementara)'}
      >
        {user ? (
          <span className="mono" style={{ fontSize: '0.72rem', fontWeight: 700, lineHeight: 1 }}>
            {user.initials}
          </span>
        ) : (
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="8.5" r="3.5" />
            <path d="M5.5 19.2c1.4-2.8 3.8-4.2 6.5-4.2s5.1 1.4 6.5 4.2" />
          </svg>
        )}
      </button>
    </div>
  );
}
