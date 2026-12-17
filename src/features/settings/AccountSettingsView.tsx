'use client';

import Link from 'next/link';
import { useState } from 'react';
import { StatusBadge } from '@/components/ui/Primitives';
import type { ReportFeedItem } from '@/features/reports/types';
import { WEST_JAVA_REGIONS } from '@/lib/constants';
import { DUMMY_PERSONAS, setDummyUser, signOutEverywhere, useDummyUser } from '@/lib/dummy-auth';
import { formatRelativeTime, getRegionBySlug } from '@/lib/format';
import {
  togglePinnedRegion,
  updatePreferences,
  useI18n,
  usePreferences,
} from '@/lib/preferences-store';
import { applyTheme, useTheme } from '@/lib/theme-store';
import { pushToast } from '@/lib/toast-store';
import styles from './AccountSettingsView.module.css';

function GoogleMark() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={styles.googleIcon}
    >
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.94-2.86l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.96H1.28v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.33A7.2 7.2 0 0 1 4.9 12c0-.81.14-1.6.38-2.33v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.43l4-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.71c1.76 0 3.35.61 4.6 1.8l3.44-3.44C17.95 1.14 15.24 0 12 0A12 12 0 0 0 1.28 6.57l4 3.1C6.23 6.82 8.88 4.71 12 4.71Z"
      />
    </svg>
  );
}

export function AccountSettingsView({
  initialMyReports = [],
}: {
  initialMyReports?: ReportFeedItem[];
}) {
  const user = useDummyUser();
  const theme = useTheme();
  const prefs = usePreferences();
  const { locale, t, setLocale } = useI18n();
  const showDemoPersonas =
    process.env.NEXT_PUBLIC_DISABLE_DEMO_PERSONAS !== 'true' &&
    (process.env.NODE_ENV !== 'production' ||
      process.env.NEXT_PUBLIC_ENABLE_DEMO_PERSONAS === 'true');
  const myReports = user ? initialMyReports.filter((r) => r.authorId === user.id) : [];
  const [brokenAvatarSrc, setBrokenAvatarSrc] = useState<string | null>(null);

  const roleLabel = user
    ? user.role === 'moderator' || user.role === 'admin'
      ? user.role === 'admin'
        ? 'Admin'
        : 'Moderator'
      : locale === 'en'
        ? 'Citizen'
        : 'Warga'
    : t.auth.guestMode;

  const providerLabel = user
    ? user.provider === 'google'
      ? 'Google'
      : user.provider === 'website'
        ? locale === 'en'
          ? 'Website Account'
          : 'Akun Website'
        : 'Demo'
    : null;

  return (
    <div className={styles.stack}>
      <header className={styles.header}>
        <h1 className={styles.title}>{t.nav.settings}</h1>
      </header>

      {/* Top Compact Account Card */}
      <section className={styles.groupSection} aria-label={t.settings.accountSection}>
        <h2 className={styles.groupHeading}>{t.settings.accountSection}</h2>

        <div className={styles.groupCard}>
          <div className={styles.accountRow}>
            <div className={styles.accountIdentity}>
              {user?.avatarUrl && brokenAvatarSrc !== user.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.avatarUrl}
                  alt={user.displayName}
                  className={styles.avatarImg}
                  onError={() => setBrokenAvatarSrc(user.avatarUrl ?? null)}
                />
              ) : (
                <span
                  className={`${styles.avatar} ${user ? styles.avatarActive : ''} mono`}
                  aria-hidden="true"
                >
                  {user ? user.initials : '—'}
                </span>
              )}
              <div className={styles.accountMeta}>
                <div className={styles.nameLine}>
                  <strong className={styles.displayName}>
                    {user ? user.displayName : t.auth.guestMode}
                  </strong>
                  <span
                    className={`${styles.rolePill} ${user?.role === 'moderator' || user?.role === 'admin' ? styles.roleMod : ''}`}
                  >
                    {roleLabel}
                  </span>
                  {providerLabel ? <span className={styles.rolePill}>{providerLabel}</span> : null}
                </div>
                <span className={`${styles.handle} mono`}>
                  {user ? `u/${user.username}` : locale === 'en' ? 'Not signed in' : 'Belum masuk'}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
              {user ? (
                <Link href={`/u/${encodeURIComponent(user.username)}`} className={styles.googleBtn}>
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                  <span>{locale === 'en' ? 'Edit Profile & Photo' : 'Edit Profil & Foto'}</span>
                </Link>
              ) : null}
              <Link href="/masuk" className={styles.googleBtn}>
                <GoogleMark />
                <span>
                  {user
                    ? locale === 'en'
                      ? 'Manage Account / Google'
                      : 'Kelola Akun / Google'
                    : locale === 'en'
                      ? 'Sign in with Google / Email'
                      : 'Masuk dengan Google / Email'}
                </span>
              </Link>
              <Link href="/daftar" className={styles.googleBtn}>
                <span>{locale === 'en' ? 'Create Account' : 'Daftar Akun'}</span>
              </Link>
            </div>
          </div>

          {showDemoPersonas || user ? (
            <div className={styles.personaBar}>
              {showDemoPersonas ? (
                <span className={styles.personaBarLabel}>
                  {locale === 'en' ? 'Demo accounts' : 'Akun demo'}
                </span>
              ) : null}
              <div className={styles.personaPills}>
                {showDemoPersonas
                  ? DUMMY_PERSONAS.map((persona) => {
                      const active = user?.id === persona.id;
                      return (
                        <button
                          key={persona.id}
                          type="button"
                          className={`${styles.personaPill} ${active ? styles.personaPillActive : ''}`}
                          aria-pressed={active}
                          onClick={() => {
                            void setDummyUser(persona.id).then((applied) => {
                              if (applied) {
                                pushToast(`${persona.displayName} (${persona.role}) aktif.`);
                              }
                            });
                          }}
                        >
                          <span className={`${styles.miniAvatar} mono`}>{persona.initials}</span>
                          <span>{persona.displayName}</span>
                        </button>
                      );
                    })
                  : null}

                {user ? (
                  <button
                    type="button"
                    className={styles.signOutPill}
                    onClick={() => {
                      void signOutEverywhere().then((ok) => {
                        pushToast(
                          ok
                            ? `${t.auth.guestMode} aktif.`
                            : locale === 'en'
                              ? 'Signed out on this device; server session could not be confirmed.'
                              : 'Keluar di perangkat ini; sesi server belum terkonfirmasi.',
                          ok ? 'neutral' : 'accent',
                        );
                      });
                    }}
                  >
                    {t.auth.signOut}
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {/* Grouped Appearance & Feed Preferences */}
      <section className={styles.groupSection} aria-label={t.settings.appearanceSection}>
        <h2 className={styles.groupHeading}>{t.settings.appearanceSection}</h2>

        <div className={styles.groupCard}>
          {/* Language */}
          <div className={styles.prefRow}>
            <span className={styles.prefLabel}>{t.settings.languageLabel}</span>
            <div className={styles.segmented} role="group" aria-label={t.settings.languageLabel}>
              <button
                type="button"
                className={`${styles.segBtn} ${locale === 'id' ? styles.segBtnActive : ''}`}
                aria-pressed={locale === 'id'}
                onClick={() => {
                  setLocale('id');
                  pushToast('Bahasa Indonesia aktif.');
                }}
              >
                ID
              </button>
              <button
                type="button"
                className={`${styles.segBtn} ${locale === 'en' ? styles.segBtnActive : ''}`}
                aria-pressed={locale === 'en'}
                onClick={() => {
                  setLocale('en');
                  pushToast('English interface enabled.');
                }}
              >
                EN
              </button>
            </div>
          </div>

          {/* Theme */}
          <div className={styles.prefRow}>
            <span className={styles.prefLabel}>{t.settings.themeLabel}</span>
            <div className={styles.segmented} role="group" aria-label={t.settings.themeLabel}>
              <button
                type="button"
                className={`${styles.segBtn} ${theme === 'light' ? styles.segBtnActive : ''}`}
                aria-pressed={theme === 'light'}
                onClick={() => {
                  applyTheme('light');
                  pushToast(t.settings.savedToast);
                }}
              >
                {t.theme.light}
              </button>
              <button
                type="button"
                className={`${styles.segBtn} ${theme === 'dark' ? styles.segBtnActive : ''}`}
                aria-pressed={theme === 'dark'}
                onClick={() => {
                  applyTheme('dark');
                  pushToast(t.settings.savedToast);
                }}
              >
                {t.theme.dark}
              </button>
            </div>
          </div>

          {/* Feed Density */}
          <div className={styles.prefRow}>
            <span className={styles.prefLabel}>{t.settings.densityLabel}</span>
            <div className={styles.segmented} role="group" aria-label={t.settings.densityLabel}>
              <button
                type="button"
                className={`${styles.segBtn} ${prefs.density === 'card' ? styles.segBtnActive : ''}`}
                aria-pressed={prefs.density === 'card'}
                onClick={() => {
                  updatePreferences({ density: 'card' });
                  pushToast(t.settings.savedToast);
                }}
              >
                {t.feed.densityCard}
              </button>
              <button
                type="button"
                className={`${styles.segBtn} ${prefs.density === 'compact' ? styles.segBtnActive : ''}`}
                aria-pressed={prefs.density === 'compact'}
                onClick={() => {
                  updatePreferences({ density: 'compact' });
                  pushToast(t.settings.savedToast);
                }}
              >
                {t.feed.densityCompact}
              </button>
            </div>
          </div>

          {/* Show Examples Toggle Switch */}
          <div className={styles.prefRow}>
            <span id="seed-toggle-label" className={styles.prefLabel}>
              {t.feed.includeSeed}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.showSeedInFeed}
              aria-labelledby="seed-toggle-label"
              className={`${styles.switch} ${prefs.showSeedInFeed ? styles.switchOn : ''}`}
              onClick={() => {
                updatePreferences({ showSeedInFeed: !prefs.showSeedInFeed });
                pushToast(t.settings.savedToast);
              }}
            >
              <span className={styles.switchThumb} />
            </button>
          </div>
        </div>
      </section>

      {/* Grouped Regions Preferences */}
      <section className={styles.groupSection} aria-label={t.nav.myRegions}>
        <h2 className={styles.groupHeading}>{t.nav.myRegions}</h2>

        <div className={styles.groupCard}>
          <div className={styles.prefRow}>
            <label htmlFor="settings-home-region" className={styles.prefLabel}>
              {t.settings.homeRegionLabel}
            </label>
            <select
              id="settings-home-region"
              className={styles.regionSelect}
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
            </select>
          </div>

          <div className={styles.pinnedRow}>
            <span className={styles.prefLabel}>{t.settings.pinnedRegionsTitle}</span>
            {prefs.pinnedRegions.length === 0 ? (
              <p className={styles.mutedNote}>{t.nav.noPinnedRegions}</p>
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
                      <span>{reg?.displayName ?? slug}</span>
                      <span className={styles.chipRemove} aria-hidden="true">
                        ×
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Citizen Activity: My Submitted Reports */}
      <section
        className={styles.groupSection}
        aria-label={locale === 'en' ? 'My Reports' : 'Laporan Saya'}
      >
        <div className={styles.sectionHeadRow}>
          <h2 className={styles.groupHeading}>
            {locale === 'en' ? 'My Submitted Reports' : 'Laporan Saya'}
          </h2>
          <Link href="/lapor" className={styles.newReportLink}>
            + {t.nav.createReportCta}
          </Link>
        </div>

        <div className={styles.groupCard}>
          {!user ? (
            <div className={styles.emptyReportsRow}>
              <p className={styles.mutedNote}>
                {locale === 'en'
                  ? 'Sign in to view and track the status of reports you have submitted.'
                  : 'Masuk terlebih dahulu untuk melihat dan memantau progres laporan yang pernah Anda kirim.'}
              </p>
              <Link href="/masuk" className={styles.googleBtn}>
                {t.auth.signIn}
              </Link>
            </div>
          ) : myReports.length === 0 ? (
            <div className={styles.emptyReportsRow}>
              <p className={styles.mutedNote}>
                {locale === 'en'
                  ? 'You have not submitted any reports with this account yet.'
                  : 'Anda belum menerbitkan laporan dengan akun ini.'}
              </p>
              <Link href="/lapor" className={styles.googleBtn}>
                + {t.nav.createReportCta}
              </Link>
            </div>
          ) : (
            <ul className={styles.myReportsList}>
              {myReports.map((item) => (
                <li key={item.id} className={styles.myReportRow}>
                  <Link href={`/laporan/${item.id}`} className={styles.myReportLink}>
                    <div className={styles.myReportTop}>
                      <span className={styles.myReportRegion}>{item.regionDisplayName}</span>
                      <StatusBadge status={item.status} label={t.status[item.status]} />
                      {item.isSeed ? (
                        <span className={styles.rolePill}>{t.feed.seedExample}</span>
                      ) : null}
                      <span className={`${styles.myReportMeta} mono`}>
                        ▲ {item.voteCount} · {formatRelativeTime(item.createdAt, locale)}
                      </span>
                    </div>
                    <strong className={styles.myReportTitle} style={{ overflowWrap: 'anywhere' }}>
                      {item.title}
                    </strong>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
