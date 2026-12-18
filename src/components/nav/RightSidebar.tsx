'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { WestJavaTileMap3D } from '@/features/map3d/WestJavaTileMap3D';
import type { ProvinceStatsSummary, RegionStatsItem } from '@/features/reports/types';
import { SectionErrorBoundary } from '@/components/ui/SectionErrorBoundary';
import { SkeletonImage } from '@/components/ui/SkeletonImage';
import { useI18n } from '@/lib/preferences-store';
import { clearRecentPosts, useRecentPosts } from '@/lib/recent-posts-store';
import styles from './RightSidebar.module.css';

interface RightSidebarProps {
  regions: RegionStatsItem[];
  summary: ProvinceStatsSummary;
}

const REGION_RULES_ID = [
  {
    id: 'privacy',
    title: '1. Jaga privasi wajah & plat nomor',
    body: 'Sensor wajah warga, plat nomor kendaraan, dan hindari menulis nomor HP atau alamat rumah persis.',
  },
  {
    id: 'location',
    title: '2. Sebutkan lokasi & kecamatan jelas',
    body: 'Cantumkan nama kecamatan dan patokan fasilitas umum agar warga dan petugas mudah memverifikasi.',
  },
  {
    id: 'photo',
    title: '3. Unggah foto kondisi nyata',
    body: 'Gunakan foto langsung dari lapangan tanpa rekayasa. Metadata GPS (EXIF) dihapus otomatis.',
  },
  {
    id: 'duplicate',
    title: '4. Tidak spam / laporan duplikat',
    body: 'Periksa laporan serupa terlebih dahulu dan gunakan tombol dukung jika masalahnya sama.',
  },
] as const;

const REGION_RULES_EN = [
  {
    id: 'privacy',
    title: '1. Protect faces & license plates',
    body: 'Avoid exposing bystanders’ faces, license plates, phone numbers, or exact home addresses.',
  },
  {
    id: 'location',
    title: '2. Specify district & landmark',
    body: 'Include the district name and a public landmark so residents and responders can locate the issue.',
  },
  {
    id: 'photo',
    title: '3. Upload real on-site photos',
    body: 'Attach genuine photos of the facility condition. Photo GPS/EXIF metadata is stripped automatically.',
  },
  {
    id: 'duplicate',
    title: '4. No spam or duplicate reports',
    body: 'Check existing reports first and upvote an existing thread if the same issue is already listed.',
  },
] as const;

export function RightSidebar({ regions, summary }: RightSidebarProps) {
  const pathname = usePathname();
  const { locale, t } = useI18n();
  const recentPosts = useRecentPosts();
  const [openRuleId, setOpenRuleId] = useState<string | null>('privacy');

  const activeRegionSlug = pathname.startsWith('/daerah/')
    ? pathname.slice('/daerah/'.length).split('/')[0] || null
    : null;
  const activeRegion = activeRegionSlug
    ? (regions.find((r) => r.regionSlug === activeRegionSlug) ?? null)
    : null;

  // Don't repeat the page the user is already on in the right rail:
  // no mini map on /peta, no stats widget on /statistik, no rules
  // widget on /aturan. Recent posts and the other widgets stay.
  const isMapPage = pathname === '/peta' || pathname.startsWith('/peta/');
  const isStatsPage = pathname === '/statistik' || pathname.startsWith('/statistik/');
  const isRulesPage = pathname === '/aturan' || pathname.startsWith('/aturan/');

  const rules = locale === 'en' ? REGION_RULES_EN : REGION_RULES_ID;
  const rulesHeading = activeRegion
    ? locale === 'en'
      ? `j/${activeRegion.regionName} Rules`
      : `Aturan j/${activeRegion.regionName}`
    : locale === 'en'
      ? 'Reporting Rules'
      : 'Aturan Laporan';

  const rulesSection = (
    <section className={styles.widget} aria-label={rulesHeading}>
      <div className={styles.widgetHead}>
        <h2 className={styles.widgetTitle}>{rulesHeading}</h2>
        <Link href="/aturan" className={styles.widgetLink}>
          {t.nav.rules} →
        </Link>
      </div>

      <div className={styles.rulesList}>
        {rules.map((rule) => {
          const isOpen = openRuleId === rule.id;
          return (
            <div key={rule.id} className={styles.ruleItem}>
              <button
                type="button"
                className={styles.ruleTrigger}
                aria-expanded={isOpen}
                onClick={() => setOpenRuleId((prev) => (prev === rule.id ? null : rule.id))}
              >
                <span className={styles.ruleTitle}>{rule.title}</span>
                <svg
                  viewBox="0 0 24 24"
                  width="14"
                  height="14"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={`${styles.ruleChevron} ${isOpen ? styles.ruleChevronOpen : ''}`}
                  aria-hidden="true"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
              {isOpen ? <p className={styles.ruleBody}>{rule.body}</p> : null}
            </div>
          );
        })}
      </div>
    </section>
  );

  return (
    <aside
      className={styles.aside}
      aria-label={
        locale === 'en' ? 'West Java map and statistics' : 'Peta dan statistik Jawa Barat'
      }
    >
      {activeRegion ? rulesSection : null}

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
                    <span className={styles.recentRegion}>
                      j/{post.regionDisplayName}
                      {post.isSeed ? ` · ${t.feed.seedExample}` : ''}
                    </span>
                    <span className={styles.recentTitle} style={{ overflowWrap: 'anywhere' }}>
                      {post.title}
                    </span>
                    <span className={`${styles.recentMeta} mono`}>
                      <span>▲ {post.voteCount}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {post.commentCount} {t.feed.commentsUnit}
                      </span>
                    </span>
                  </div>
                  {post.thumbPath ? (
                    <SkeletonImage src={post.thumbPath} alt="" className={styles.recentThumb} />
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!isMapPage ? (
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
      ) : null}

      {!isStatsPage ? (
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
      ) : null}

      {!activeRegion && !isRulesPage ? rulesSection : null}

      <footer
        className={styles.footer}
        aria-label={locale === 'en' ? 'Legal and settings links' : 'Tautan legal dan pengaturan'}
      >
        <div className={styles.footerLinks}>
          <Link href="/aturan" className={styles.footerLink}>
            {t.common.communityRules}
          </Link>
          <span aria-hidden="true">·</span>
          <Link href="/syarat" className={styles.footerLink}>
            {t.common.termsAndConditions}
          </Link>
          <span aria-hidden="true">·</span>
          <Link href="/privasi" className={styles.footerLink}>
            {t.common.privacyPolicy}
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
