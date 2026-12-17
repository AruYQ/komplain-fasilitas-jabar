'use client';

import Link from 'next/link';
import { WestJavaTileMap3D } from '@/features/map3d/WestJavaTileMap3D';
import type { ProvinceStatsSummary, RegionStatsItem } from '@/features/reports/types';
import { SectionErrorBoundary } from '@/components/ui/SectionErrorBoundary';
import { useI18n } from '@/lib/preferences-store';
import { clearRecentPosts, useRecentPosts } from '@/lib/recent-posts-store';
import styles from './RightSidebar.module.css';

interface RightSidebarProps {
  regions: RegionStatsItem[];
  summary: ProvinceStatsSummary;
}

export function RightSidebar({ regions, summary }: RightSidebarProps) {
  const { locale, t } = useI18n();
  const recentPosts = useRecentPosts();

  return (
    <aside
      className={styles.aside}
      aria-label={
        locale === 'en' ? 'West Java map and statistics' : 'Peta dan statistik Jawa Barat'
      }
    >
      {recentPosts.length > 0 ? (
        <section className={styles.widget} aria-label={t.feed.recentPosts}>
          <div className={styles.widgetHead}>
            <h2 className={styles.recentHeading}>{t.feed.recentPosts}</h2>
            <button
              type="button"
              className={styles.clearRecentBtn}
              onClick={() => clearRecentPosts()}
            >
              {t.feed.clearRecent}
            </button>
          </div>

          <ul className={styles.recentList}>
            {recentPosts.map((post) => (
              <li key={post.id} className={styles.recentItem}>
                <Link href={`/laporan/${post.id}`} className={styles.recentLink}>
                  <div className={styles.recentContent}>
                    <span className={styles.recentRegion}>j/{post.regionDisplayName}</span>
                    <span className={styles.recentTitle}>{post.title}</span>
                    <span className={`${styles.recentMeta} mono`}>
                      <span>▲ {post.voteCount}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {post.commentCount} {t.feed.commentsUnit}
                      </span>
                    </span>
                  </div>
                  {post.thumbPath ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={post.thumbPath}
                      alt=""
                      className={styles.recentThumb}
                      loading="lazy"
                      decoding="async"
                    />
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <SectionErrorBoundary
        title={t.errors.genericTitle}
        description={t.errors.genericBody}
        retryLabel={t.errors.retry}
      >
        <section className={styles.widget}>
          <div className={styles.widgetHead}>
            <h2 className={styles.widgetTitle}>{t.map.miniTitle}</h2>
            <Link href="/peta" className={styles.widgetLink}>
              {t.map.viewFullMap} →
            </Link>
          </div>
          <WestJavaTileMap3D regions={regions} variant="mini" />
        </section>
      </SectionErrorBoundary>

      <section className={styles.widget}>
        <div className={styles.widgetHead}>
          <h2 className={styles.widgetTitle}>{t.nav.stats}</h2>
          <Link href="/statistik" className={styles.widgetLink}>
            {t.map.viewFullMap} →
          </Link>
        </div>

        <div className={styles.statGrid}>
          <div className={styles.statItem}>
            <span className={`${styles.statNum} mono`}>{summary.totalReports}</span>
            <span className={styles.statLabel}>{t.stats.kpiTotal}</span>
          </div>
          <div className={styles.statItem}>
            <span className={`${styles.statNum} mono`}>{summary.activeReports}</span>
            <span className={styles.statLabel}>{t.stats.kpiActive}</span>
          </div>
          <div className={styles.statItem}>
            <span className={`${styles.statNum} mono`}>{summary.resolvedReports}</span>
            <span className={styles.statLabel}>{t.stats.kpiResolved}</span>
          </div>
          <div className={styles.statItem}>
            <span className={`${styles.statNum} mono`}>
              {summary.regionsWithData}/{summary.totalRegions}
            </span>
            <span className={styles.statLabel}>{t.scopeBadge}</span>
          </div>
        </div>

        <p className={styles.honestNote}>{t.stats.realDataOnlyNote}</p>
      </section>

      <footer
        className={styles.footer}
        aria-label={locale === 'en' ? 'Legal and settings links' : 'Tautan legal dan pengaturan'}
      >
        <div className={styles.footerLinks}>
          <Link href="/aturan" className={styles.footerLink}>
            {locale === 'en' ? 'Community Rules' : 'Aturan Komunitas'}
          </Link>
          <span aria-hidden="true">·</span>
          <Link href="/syarat" className={styles.footerLink}>
            {locale === 'en' ? 'Terms & Conditions' : 'Syarat & Ketentuan'}
          </Link>
          <span aria-hidden="true">·</span>
          <Link href="/privasi" className={styles.footerLink}>
            {locale === 'en' ? 'Privacy Policy' : 'Kebijakan Privasi'}
          </Link>
          <span aria-hidden="true">·</span>
          <Link href="/pengaturan" className={styles.footerLink}>
            {t.nav.settings}
          </Link>
        </div>
        <p className={styles.footerCopyright}>
          {locale === 'en'
            ? `© 2026 ${t.appName} · All rights reserved.`
            : `© 2026 ${t.appName} · Semua hak dilindungi.`}
        </p>
      </footer>
    </aside>
  );
}
