'use client';

import { useI18n } from '@/lib/preferences-store';
import styles from './RulesPageView.module.css';

export function RulesPageView() {
  const { t } = useI18n();

  return (
    <div className={styles.stack}>
      <header className={styles.header}>
        <h1 className={styles.title}>{t.rules.pageTitle}</h1>
      </header>

      <ol className={styles.list}>
        {t.rules.items.map((rule, idx) => {
          const cleanTitle = rule.title.replace(/^\d+\.\s*/, '');
          return (
            <li key={rule.title} className={styles.ruleRow}>
              <span className={`${styles.ruleIndex} mono`}>{String(idx + 1).padStart(2, '0')}</span>
              <div className={styles.ruleContent}>
                <h2 className={styles.ruleTitle}>{cleanTitle}</h2>
                <p className={styles.ruleBody}>{rule.body}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
