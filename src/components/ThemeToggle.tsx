'use client';

import { toggleTheme, useTheme } from '@/lib/theme-store';
import socketStyles from './nav/CircularSocket.module.css';
import styles from './ThemeToggle.module.css';

interface ThemeToggleProps {
  showLabel?: boolean;
  socketTestId?: string;
}

export function ThemeToggle({ showLabel = false, socketTestId }: ThemeToggleProps) {
  const theme = useTheme();
  const isBraun = theme === 'braun';
  const nextThemeLabel = isBraun ? 'Obsidian (gelap)' : 'Braun (terang)';

  return (
    <div className={styles.wrapper}>
      <div className={socketStyles.socket} data-testid={socketTestId}>
        <button
          type="button"
          className={socketStyles.disc}
          onClick={toggleTheme}
          aria-label={`Ganti tema ke ${nextThemeLabel}`}
          aria-pressed={isBraun}
          title={`Tema aktif: ${isBraun ? 'Braun' : 'Obsidian'} — klik untuk ganti`}
        >
          <span className={styles.iconStack} aria-hidden="true">
            <svg
              className={`${styles.icon} ${!isBraun ? styles.iconActive : styles.iconHidden}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />
            </svg>

            <svg
              className={`${styles.icon} ${isBraun ? styles.iconActive : styles.iconHidden}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="4.2" />
              <path d="M12 2.8v2.1M12 19.1v2.1M4.9 4.9l1.5 1.5M17.6 17.6l1.5 1.5M2.8 12h2.1M19.1 12h2.1M4.9 19.1l1.5-1.5M17.6 6.4l1.5-1.5" />
            </svg>
          </span>
        </button>
      </div>
      {showLabel ? (
        <span className={`${styles.label} mono`} aria-live="polite">
          {isBraun ? 'Braun' : 'Obsidian'}
        </span>
      ) : null}
    </div>
  );
}
