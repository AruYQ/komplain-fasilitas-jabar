'use client';

import { useI18n } from '@/lib/preferences-store';
import authStyles from '@/features/auth/AuthPageView.module.css';
import styles from './Skeleton.module.css';

export function TrendingStripSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className={styles.trendingSection} aria-hidden="true">
      <div className={styles.trendingHeader}>
        <span className="skeletonBlock" style={{ width: 16, height: 16, borderRadius: 999 }} />
        <span className="skeletonBlock" style={{ width: 168, height: 16 }} />
      </div>
      <div className={styles.trendingRail}>
        {Array.from({ length: count }).map((_, idx) => (
          <div key={idx} className={styles.trendingCard}>
            <div className={`skeletonBlock ${styles.trendingBackdrop}`} />
            <div className={styles.trendingTopRow}>
              <span className={styles.trendingOverlayPill} style={{ width: 84, height: 22 }} />
              <span className={styles.trendingOverlayPill} style={{ width: 46, height: 22 }} />
            </div>
            <div className={styles.trendingBottom}>
              <span className={styles.trendingOverlayLine} style={{ width: '92%', height: 13 }} />
              <span className={styles.trendingOverlayLine} style={{ width: '66%', height: 13 }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function FeedCardSkeleton({ withMedia = true }: { withMedia?: boolean }) {
  return (
    <div className={styles.feedItem} aria-hidden="true">
      <div className={styles.metaRow}>
        <span className="skeletonBlock" style={{ width: 22, height: 22, borderRadius: 999 }} />
        <span className="skeletonBlock" style={{ width: 104, height: 13 }} />
        <span className="skeletonBlock" style={{ width: 30, height: 12 }} />
        <span className="skeletonBlock" style={{ width: 46, height: 19, borderRadius: 999 }} />
        <span
          className="skeletonBlock"
          style={{ width: 64, height: 28, borderRadius: 999, marginLeft: 'auto' }}
        />
      </div>
      <div className={styles.metaRow}>
        <span className="skeletonBlock" style={{ width: 16, height: 16, borderRadius: 999 }} />
        <span className="skeletonBlock" style={{ width: 118, height: 12 }} />
        <span className="skeletonBlock" style={{ width: 92, height: 12 }} />
      </div>
      <div className="skeletonBlock" style={{ width: '84%', height: 20 }} />
      {withMedia ? (
        <div className={`skeletonBlock ${styles.mediaBlock}`} />
      ) : (
        <>
          <div className="skeletonBlock" style={{ width: '96%', height: 14 }} />
          <div className="skeletonBlock" style={{ width: '68%', height: 14 }} />
        </>
      )}
      <div className={styles.actionRow}>
        <span className="skeletonBlock" style={{ width: 84, height: 32, borderRadius: 999 }} />
        <span className="skeletonBlock" style={{ width: 62, height: 32, borderRadius: 999 }} />
        <span className="skeletonBlock" style={{ width: 32, height: 32, borderRadius: 999 }} />
      </div>
    </div>
  );
}

export function FeedListSkeleton({
  count = 4,
  showTrending = false,
}: {
  count?: number;
  showTrending?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className={styles.stack} role="status" aria-label={t.common.loadingReports}>
      {showTrending ? <TrendingStripSkeleton /> : null}
      {Array.from({ length: count }).map((_, idx) => (
        <FeedCardSkeleton key={idx} withMedia />
      ))}
    </div>
  );
}

export function RegionalPageSkeleton() {
  const { t } = useI18n();
  return (
    <div className={styles.stack} role="status" aria-label={t.common.loadingRegion}>
      <div className={styles.regionalHeader} aria-hidden="true">
        <div className={styles.regionalTopRow}>
          <div className={styles.regionalIdentity}>
            <span className="skeletonBlock" style={{ width: 44, height: 44, borderRadius: 999 }} />
            <span className="skeletonBlock" style={{ width: 176, height: 24 }} />
          </div>
          <div className={styles.regionalActions}>
            <span className="skeletonBlock" style={{ width: 76, height: 32, borderRadius: 999 }} />
            <span className="skeletonBlock" style={{ width: 78, height: 32, borderRadius: 999 }} />
          </div>
        </div>
        <div className={styles.regionalMetrics}>
          <span className="skeletonBlock" style={{ width: 64, height: 14 }} />
          <span className="skeletonBlock" style={{ width: 68, height: 14 }} />
          <span className="skeletonBlock" style={{ width: 112, height: 14 }} />
        </div>
      </div>

      <div className={styles.chipRow} aria-hidden="true">
        {[64, 68, 72, 82, 74, 80].map((w, idx) => (
          <span
            key={idx}
            className="skeletonBlock"
            style={{ width: w, height: 32, borderRadius: 999, flexShrink: 0 }}
          />
        ))}
      </div>

      <FeedListSkeleton count={3} />
    </div>
  );
}

export function FormSkeleton() {
  const { t } = useI18n();
  return (
    <div className={styles.gapStack} role="status" aria-label={t.common.loadingReportForm}>
      <div className={styles.formHeader} aria-hidden="true">
        <div className="skeletonBlock" style={{ width: 180, height: 26 }} />
        <div className="skeletonBlock" style={{ width: '72%', height: 14 }} />
      </div>

      <div className={styles.fieldGroup} aria-hidden="true">
        <div className="skeletonBlock" style={{ width: 120, height: 14 }} />
        <div className={styles.pillWrap}>
          {[96, 86, 102, 78, 92, 84].map((w, idx) => (
            <span
              key={idx}
              className="skeletonBlock"
              style={{ width: w, height: 34, borderRadius: 999 }}
            />
          ))}
        </div>
      </div>

      <div className={styles.dropzone} aria-hidden="true">
        <span className="skeletonBlock" style={{ width: 34, height: 34, borderRadius: 999 }} />
        <span className="skeletonBlock" style={{ width: 196, height: 14 }} />
        <span className="skeletonBlock" style={{ width: 144, height: 12 }} />
      </div>

      <div className={styles.fieldGroup} aria-hidden="true">
        <div className="skeletonBlock" style={{ width: 88, height: 14 }} />
        <div className="skeletonBlock" style={{ width: '100%', height: 42, borderRadius: 12 }} />
      </div>

      <div className={styles.fieldGroup} aria-hidden="true">
        <div className="skeletonBlock" style={{ width: 96, height: 14 }} />
        <div className="skeletonBlock" style={{ width: '100%', height: 132, borderRadius: 12 }} />
      </div>

      <div className={styles.formFooter} aria-hidden="true">
        <span className="skeletonBlock" style={{ width: 142, height: 40, borderRadius: 999 }} />
      </div>
    </div>
  );
}

export function SettingsSkeleton() {
  const { t } = useI18n();
  return (
    <div className={styles.gapStack} role="status" aria-label={t.common.loadingSettings}>
      <div className="skeletonBlock" style={{ width: 148, height: 26 }} aria-hidden="true" />

      <div className={styles.settingsCard} aria-hidden="true">
        <div className={styles.settingsRow}>
          <div className={styles.settingsIdentity}>
            <span className="skeletonBlock" style={{ width: 44, height: 44, borderRadius: 999 }} />
            <div className={styles.fieldGroup}>
              <span className="skeletonBlock" style={{ width: 132, height: 16 }} />
              <span className="skeletonBlock" style={{ width: 94, height: 13 }} />
            </div>
          </div>
          <span className="skeletonBlock" style={{ width: 164, height: 36, borderRadius: 999 }} />
        </div>
        <div className={styles.settingsDivider} />
        <div className={styles.pillWrap}>
          {[96, 108, 100, 114].map((w, idx) => (
            <span
              key={idx}
              className="skeletonBlock"
              style={{ width: w, height: 32, borderRadius: 999 }}
            />
          ))}
        </div>
      </div>

      <div className={styles.settingsCard} aria-hidden="true">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className={styles.settingsRow}>
            <span className="skeletonBlock" style={{ width: 140, height: 15 }} />
            <span className="skeletonBlock" style={{ width: 126, height: 32, borderRadius: 999 }} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ModerationSkeleton() {
  const { t } = useI18n();
  return (
    <div className={styles.gapStack} role="status" aria-label={t.common.loadingModeration}>
      <div className={styles.formHeader} aria-hidden="true">
        <div className="skeletonBlock" style={{ width: 160, height: 26 }} />
        <div className="skeletonBlock" style={{ width: '65%', height: 14 }} />
      </div>

      <div className={styles.tabRow} aria-hidden="true">
        <span className="skeletonBlock" style={{ width: 92, height: 34, borderRadius: 999 }} />
        <span className="skeletonBlock" style={{ width: 84, height: 34, borderRadius: 999 }} />
        <span className="skeletonBlock" style={{ width: 108, height: 34, borderRadius: 999 }} />
      </div>

      {Array.from({ length: 4 }).map((_, idx) => (
        <div key={idx} className={styles.modCard} aria-hidden="true">
          <div className={styles.metaRow}>
            <span className="skeletonBlock" style={{ width: 96, height: 14 }} />
            <span className="skeletonBlock" style={{ width: 68, height: 20, borderRadius: 999 }} />
            <span className="skeletonBlock" style={{ width: 52, height: 13 }} />
          </div>
          <div className="skeletonBlock" style={{ width: '78%', height: 18 }} />
          <div className={styles.actionRow}>
            <span className="skeletonBlock" style={{ width: 92, height: 30, borderRadius: 999 }} />
            <span className="skeletonBlock" style={{ width: 92, height: 30, borderRadius: 999 }} />
            <span className="skeletonBlock" style={{ width: 88, height: 30, borderRadius: 999 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function MapSkeleton() {
  const { t } = useI18n();
  return (
    <div className={styles.surface} role="status" aria-label={t.common.loadingMap}>
      <div className="skeletonBlock" style={{ width: '40%', height: 20 }} />
      <div className="skeletonBlock" style={{ width: '100%', height: 360, borderRadius: 12 }} />
    </div>
  );
}

export function StatsSkeleton() {
  const { t } = useI18n();
  return (
    <div className={styles.stack} role="status" aria-label={t.common.loadingStats}>
      <div className={styles.kpiGrid}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className={styles.surface}>
            <span className="skeletonBlock" style={{ width: '60%', height: 13 }} />
            <span className="skeletonBlock" style={{ width: '40%', height: 28 }} />
          </div>
        ))}
      </div>
      <div className={styles.surface}>
        <div className="skeletonBlock" style={{ width: '35%', height: 18 }} />
        <div className="skeletonBlock" style={{ width: '100%', height: 220 }} />
      </div>
    </div>
  );
}

function AuthFieldSkeleton({ chips = false }: { chips?: boolean }) {
  return (
    <div className={authStyles.fieldGroup}>
      <span className="skeletonBlock" style={{ width: 92, height: 16 }} />
      <span className="skeletonBlock" style={{ width: '100%', height: 40, borderRadius: 10 }} />
      {chips ? (
        <>
          <div className={authStyles.emailPresetRow}>
            {[0.75, 0.95, 1.1, 1.45].map((grow, idx) => (
              <span
                key={idx}
                className="skeletonBlock"
                style={{ flex: `${grow} 1 0`, height: 40, borderRadius: 999 }}
              />
            ))}
          </div>
          <span className="skeletonBlock" style={{ width: '72%', height: 14 }} />
        </>
      ) : null}
    </div>
  );
}

/**
 * Geometry-matched auth skeleton: reuses the real AuthPageView layout
 * classes (standalone top bar, split card, showcase column, form column,
 * legal footer) so nothing shifts when the form lands. Mode-specific:
 * login has email+password+2FA checkbox, register has name/username,
 * email+region, password strength, terms checkbox. Mobile collapses to
 * the single form column via the same media queries as the real page.
 */
export function AuthSkeleton({ mode }: { mode: 'login' | 'register' }) {
  const { t } = useI18n();
  const isLogin = mode === 'login';
  return (
    <div
      className={authStyles.standaloneViewport}
      role="status"
      aria-busy="true"
      aria-label={t.common.loadingAuth}
    >
      <header className={authStyles.standaloneTopBar} aria-hidden="true">
        <span className="skeletonBlock" style={{ width: 168, height: 40, borderRadius: 999 }} />
        <span className={authStyles.standaloneControls}>
          <span className="skeletonBlock" style={{ width: 52, height: 40, borderRadius: 999 }} />
          <span className="skeletonBlock" style={{ width: 76, height: 40, borderRadius: 999 }} />
        </span>
      </header>

      <main className={authStyles.pageWrap} aria-hidden="true">
        <section className={authStyles.splitCard}>
          <div className={authStyles.formCol}>
            <header className={authStyles.cardHeader}>
              <span
                className={`skeletonBlock ${authStyles.mobileBrandMark}`}
                style={{ width: 34, height: 34, borderRadius: 10 }}
              />
              <span className="skeletonBlock" style={{ width: isLogin ? 210 : 190, height: 26 }} />
              <span className="skeletonBlock" style={{ width: '82%', height: 19 }} />
            </header>

            <div className={authStyles.modeTabs}>
              <span className="skeletonBlock" style={{ height: 38, borderRadius: 999 }} />
              <span className="skeletonBlock" style={{ height: 38, borderRadius: 999 }} />
            </div>

            <span
              className="skeletonBlock"
              style={{ width: '100%', height: 42, borderRadius: 999 }}
            />

            <div className={authStyles.dividerRow}>
              <span className={authStyles.dividerLine} />
              <span className="skeletonBlock" style={{ width: 150, height: 15 }} />
              <span className={authStyles.dividerLine} />
            </div>

            <div className={authStyles.form}>
              {isLogin ? (
                <>
                  <AuthFieldSkeleton chips />
                  <AuthFieldSkeleton />
                </>
              ) : (
                <>
                  <div className={authStyles.twoColFields}>
                    <AuthFieldSkeleton />
                    <AuthFieldSkeleton />
                  </div>
                  <div className={`${authStyles.twoColFields} ${authStyles.emailRegionFields}`}>
                    <AuthFieldSkeleton chips />
                    <AuthFieldSkeleton />
                  </div>
                  <div className={authStyles.fieldGroup}>
                    <span className="skeletonBlock" style={{ width: 92, height: 16 }} />
                    <span
                      className="skeletonBlock"
                      style={{ width: '100%', height: 40, borderRadius: 10 }}
                    />
                    <div className={authStyles.strengthBox}>
                      <div className={authStyles.strengthRow}>
                        <div className={authStyles.strengthBars}>
                          {[0, 1, 2, 3].map((idx) => (
                            <span key={idx} className="skeletonBlock" style={{ height: 4 }} />
                          ))}
                        </div>
                        <span className="skeletonBlock" style={{ width: 64, height: 15 }} />
                      </div>
                      <span className="skeletonBlock" style={{ width: '78%', height: 14 }} />
                    </div>
                  </div>
                </>
              )}

              <div className={authStyles.checkboxRow}>
                <span
                  className="skeletonBlock"
                  style={{ width: 18, height: 18, borderRadius: 4, flexShrink: 0 }}
                />
                <span className="skeletonBlock" style={{ width: '68%', height: 16 }} />
              </div>

              <span
                className="skeletonBlock"
                style={{ width: '100%', height: 44, borderRadius: 999 }}
              />
            </div>
          </div>

          <aside className={authStyles.mapCol}>
            <div className={authStyles.showcaseTop}>
              <div className={authStyles.showcaseBrand}>
                <span
                  className="skeletonBlock"
                  style={{ width: 36, height: 36, borderRadius: 10 }}
                />
                <span className={authStyles.showcaseBrandText} style={{ gap: 5 }}>
                  <span className="skeletonBlock" style={{ width: 132, height: 19 }} />
                  <span className="skeletonBlock" style={{ width: 168, height: 14 }} />
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                <span className="skeletonBlock" style={{ width: '88%', height: 29 }} />
                <span className="skeletonBlock" style={{ width: '64%', height: 29 }} />
              </div>
              <div className={authStyles.featureList}>
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className={authStyles.featureItem}>
                    <span
                      className="skeletonBlock"
                      style={{ width: 34, height: 34, borderRadius: 999, flexShrink: 0 }}
                    />
                    <span style={{ display: 'flex', flexDirection: 'column', gap: 5, flex: 1 }}>
                      <span className="skeletonBlock" style={{ width: '62%', height: 17 }} />
                      <span className="skeletonBlock" style={{ width: '84%', height: 15 }} />
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <div className={`skeletonBlock ${authStyles.mapBand}`} />
          </aside>
        </section>

        <footer className={authStyles.legalFooter}>
          <span className="skeletonBlock" style={{ width: 300, maxWidth: '80%', height: 16 }} />
          <span className="skeletonBlock" style={{ width: 240, maxWidth: '70%', height: 15 }} />
        </footer>
      </main>
    </div>
  );
}
