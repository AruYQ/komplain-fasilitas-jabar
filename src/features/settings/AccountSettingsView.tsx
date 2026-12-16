'use client';

import { Button, Card, SelectField, SubtleBox } from '@/components/ui/Primitives';
import { WEST_JAVA_REGIONS } from '@/lib/constants';
import { DUMMY_PERSONAS, setDummyUser, useDummyUser } from '@/lib/dummy-auth';
import { getRegionBySlug } from '@/lib/format';
import {
  togglePinnedRegion,
  updatePreferences,
  useI18n,
  usePreferences,
} from '@/lib/preferences-store';
import { applyTheme, useTheme } from '@/lib/theme-store';
import { pushToast } from '@/lib/toast-store';
import styles from './AccountSettingsView.module.css';

export function AccountSettingsView() {
  const user = useDummyUser();
  const theme = useTheme();
  const prefs = usePreferences();
  const { locale, t, setLocale } = useI18n();

  return (
    <div className={styles.stack}>
      <header className={styles.header}>
        <h1 className={styles.title}>{t.settings.pageTitle}</h1>
        <p className={styles.subtitle}>{t.settings.pageSubtitle}</p>
      </header>

      {/* Account & Google OAuth section */}
      <Card className={styles.sectionCard}>
        <h2 className={styles.sectionTitle}>{t.settings.accountSection}</h2>

        <SubtleBox className={styles.googleCard}>
          <div className={styles.googleCopy}>
            <strong className={styles.subHeading}>{t.settings.googleSectionTitle}</strong>
            <p className={styles.subText}>{t.settings.googleSectionDesc}</p>
            <span className={`${styles.statusMono} mono`}>{t.settings.googleStatusReady}</span>
          </div>
          <Button variant="secondary" onClick={() => pushToast(t.auth.googlePendingNote)}>
            {t.auth.googleButton}
          </Button>
        </SubtleBox>

        <div className={styles.dummyBlock}>
          <strong className={styles.subHeading}>{t.settings.dummySectionTitle}</strong>
          <p className={styles.subText}>{t.settings.dummySectionDesc}</p>

          <div className={styles.personaGrid}>
            {DUMMY_PERSONAS.map((persona) => {
              const active = user?.id === persona.id;
              return (
                <button
                  key={persona.id}
                  type="button"
                  className={`${styles.personaTile} ${active ? styles.personaTileActive : ''}`}
                  onClick={() => {
                    setDummyUser(persona.id);
                    pushToast(`${persona.displayName} (${persona.role}) aktif.`);
                  }}
                >
                  <span className={`${styles.avatar} mono`}>{persona.initials}</span>
                  <div className={styles.personaMeta}>
                    <strong className={styles.personaName}>{persona.displayName}</strong>
                    <span className="mono">
                      @{persona.username} · {persona.role}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {user ? (
            <div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setDummyUser(null);
                  pushToast(`${t.auth.guestMode} aktif.`);
                }}
              >
                {t.auth.signOut} ({user.displayName})
              </Button>
            </div>
          ) : null}
        </div>
      </Card>

      {/* Appearance, Language & Feed Preferences */}
      <Card className={styles.sectionCard}>
        <h2 className={styles.sectionTitle}>{t.settings.appearanceSection}</h2>

        <div className={styles.prefRow}>
          <span className={styles.prefLabel}>{t.settings.languageLabel}</span>
          <div className={styles.btnGroup}>
            <Button
              size="sm"
              variant={locale === 'id' ? 'brand' : 'secondary'}
              onClick={() => {
                setLocale('id');
                pushToast('Bahasa Indonesia aktif.');
              }}
            >
              Bahasa Indonesia (ID)
            </Button>
            <Button
              size="sm"
              variant={locale === 'en' ? 'brand' : 'secondary'}
              onClick={() => {
                setLocale('en');
                pushToast('English interface enabled.');
              }}
            >
              English (EN)
            </Button>
          </div>
        </div>

        <div className={styles.prefRow}>
          <span className={styles.prefLabel}>{t.settings.themeLabel}</span>
          <div className={styles.btnGroup}>
            <Button
              size="sm"
              variant={theme === 'light' ? 'brand' : 'secondary'}
              onClick={() => {
                applyTheme('light');
                pushToast(t.settings.savedToast);
              }}
            >
              {t.theme.light}
            </Button>
            <Button
              size="sm"
              variant={theme === 'dark' ? 'brand' : 'secondary'}
              onClick={() => {
                applyTheme('dark');
                pushToast(t.settings.savedToast);
              }}
            >
              {t.theme.dark}
            </Button>
          </div>
        </div>

        <div className={styles.prefRow}>
          <span className={styles.prefLabel}>{t.settings.densityLabel}</span>
          <div className={styles.btnGroup}>
            <Button
              size="sm"
              variant={prefs.density === 'card' ? 'brand' : 'secondary'}
              onClick={() => {
                updatePreferences({ density: 'card' });
                pushToast(t.settings.savedToast);
              }}
            >
              {t.feed.densityCard}
            </Button>
            <Button
              size="sm"
              variant={prefs.density === 'compact' ? 'brand' : 'secondary'}
              onClick={() => {
                updatePreferences({ density: 'compact' });
                pushToast(t.settings.savedToast);
              }}
            >
              {t.feed.densityCompact}
            </Button>
          </div>
        </div>

        <label className={styles.checkboxRow}>
          <input
            type="checkbox"
            checked={prefs.showSeedInFeed}
            onChange={(event) => {
              updatePreferences({ showSeedInFeed: event.target.checked });
              pushToast(t.settings.savedToast);
            }}
          />
          <span>{t.settings.seedVisibilityLabel}</span>
        </label>

        <SelectField
          id="settings-home-region"
          label={t.settings.homeRegionLabel}
          value={prefs.homeRegionSlug}
          onChange={(event) => {
            updatePreferences({ homeRegionSlug: event.target.value });
            pushToast(t.settings.savedToast);
          }}
        >
          {WEST_JAVA_REGIONS.map((region) => (
            <option key={region.slug} value={region.slug}>
              {region.displayName}
            </option>
          ))}
        </SelectField>

        <div className={styles.pinnedBlock}>
          <span className={styles.prefLabel}>{t.settings.pinnedRegionsTitle}</span>
          {prefs.pinnedRegions.length === 0 ? (
            <p className={styles.subText}>{t.nav.noPinnedRegions}</p>
          ) : (
            <div className={styles.pinnedChips}>
              {prefs.pinnedRegions.map((slug) => {
                const reg = getRegionBySlug(slug);
                return (
                  <button
                    key={slug}
                    type="button"
                    className={styles.pinnedChip}
                    onClick={() => togglePinnedRegion(slug)}
                    title={t.nav.unpinRegion}
                  >
                    <span>★ {reg?.displayName ?? slug}</span>
                    <span>✕</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
