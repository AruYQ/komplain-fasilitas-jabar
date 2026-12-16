'use client';

import { Card } from '@/components/ui/Primitives';
import { useI18n } from '@/lib/preferences-store';
import styles from './RulesPageView.module.css';

export function RulesPageView() {
  const { t } = useI18n();

  return (
    <div className={styles.stack}>
      <header className={styles.header}>
        <h1 className={styles.title}>{t.rules.pageTitle}</h1>
        <p className={styles.subtitle}>{t.rules.pageSubtitle}</p>
      </header>

      <div className={styles.list}>
        {t.rules.items.map((rule) => (
          <Card key={rule.title} className={styles.ruleCard}>
            <h2 className={styles.ruleTitle}>{rule.title}</h2>
            <p className={styles.ruleBody}>{rule.body}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
