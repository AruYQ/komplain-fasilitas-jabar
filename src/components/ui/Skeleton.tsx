'use client';

import { useI18n } from '@/lib/preferences-store';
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
