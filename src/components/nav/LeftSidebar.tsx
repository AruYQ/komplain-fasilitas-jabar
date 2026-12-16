'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useMemo, useState } from 'react';
import type { RegionStatsItem } from '@/features/reports/types';
import { FACILITY_CATEGORIES } from '@/lib/constants';
import { useDummyUser } from '@/lib/dummy-auth';
import { isModeratorRole } from '@/lib/dummy-personas-utils';
import { togglePinnedRegion, useI18n, usePreferences } from '@/lib/preferences-store';
import { pushToast } from '@/lib/toast-store';
import styles from './LeftSidebar.module.css';

interface LeftSidebarProps {
  regions: RegionStatsItem[];
  onNavigate?: () => void;
}

export function LeftSidebar({ regions, onNavigate }: LeftSidebarProps) {
  const pathname = usePathname();
  const user = useDummyUser();
  const prefs = usePreferences();
  const { t } = useI18n();
  const [regionFilter, setRegionFilter] = useState('');
  const [showAllRegions, setShowAllRegions] = useState(false);

  const isMod = isModeratorRole(user?.role);

  const pinnedList = useMemo(
    () => regions.filter((r) => prefs.pinnedRegions.includes(r.regionSlug)),
    [prefs.pinnedRegions, regions],
  );

  const filteredRegions = useMemo(() => {
    const q = regionFilter.trim().toLowerCase();
    const list = q ? regions.filter((r) => r.regionDisplayName.toLowerCase().includes(q)) : regions;
    return q || showAllRegions ? list : list.slice(0, 10);
  }, [regionFilter, regions, showAllRegions]);

  const primaryLinks = [
    { href: '/', label: t.nav.home, active: pathname === '/' },
    { href: '/peta', label: t.nav.map, active: pathname.startsWith('/peta') },
    { href: '/statistik', label: t.nav.stats, active: pathname.startsWith('/statistik') },
    { href: '/lapor', label: t.nav.report, active: pathname.startsWith('/lapor') },
    ...(isMod
      ? [{ href: '/admin', label: t.nav.moderation, active: pathname.startsWith('/admin') }]
      : []),
    { href: '/pengaturan', label: t.nav.settings, active: pathname.startsWith('/pengaturan') },
    { href: '/aturan', label: t.nav.rules, active: pathname.startsWith('/aturan') },
  ];

  const handlePinToggle = (slug: string, name: string) => {
    const added = togglePinnedRegion(slug);
    pushToast(
      added ? `${name} ditambahkan ke ${t.nav.myRegions}.` : `${name} dilepas dari pantauan.`,
    );
  };

  return (
    <nav className={styles.sidebar} aria-label="Navigasi samping">
      <div className={styles.section}>
        <ul className={styles.navList}>
          {primaryLinks.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                className={`${styles.navLink} ${item.active ? styles.navLinkActive : ''}`}
                aria-current={item.active ? 'page' : undefined}
                onClick={onNavigate}
              >
                <span>{item.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <div className={styles.divider} />

      {/* Pinned Regions ("Wilayah Saya" — Reddit Custom Feeds / Joined Subreddits feel) */}
      <div className={styles.section}>
        <p className={styles.sectionTitle}>{t.nav.myRegions}</p>
        {pinnedList.length === 0 ? (
          <p className={styles.emptyHint}>{t.nav.noPinnedRegions}</p>
        ) : (
          <ul className={styles.regionList}>
            {pinnedList.map((reg) => {
              const active = pathname === `/daerah/${reg.regionSlug}`;
              return (
                <li key={reg.regionSlug} className={styles.regionRow}>
                  <Link
                    href={`/daerah/${reg.regionSlug}`}
                    className={`${styles.regionLink} ${active ? styles.navLinkActive : ''}`}
                    onClick={onNavigate}
                  >
                    <span className={styles.regionName}>{reg.regionDisplayName}</span>
                    <span className={`${styles.regionCount} mono`}>
                      {reg.activeReports > 0 ? reg.activeReports : '—'}
                    </span>
                  </Link>
                  <button
                    type="button"
                    className={styles.pinBtnActive}
                    onClick={() => handlePinToggle(reg.regionSlug, reg.regionDisplayName)}
                    aria-label={`${t.nav.unpinRegion} ${reg.regionDisplayName}`}
                    title={t.nav.unpinRegion}
                  >
                    ★
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className={styles.divider} />

      {/* All 27 West Java Regions */}
      <div className={styles.section}>
        <p className={styles.sectionTitle}>{t.nav.allRegions}</p>
        <input
          type="search"
          className={styles.miniInput}
          placeholder={t.nav.filterRegionsPlaceholder}
          value={regionFilter}
          onChange={(event) => setRegionFilter(event.target.value)}
          aria-label={t.nav.filterRegionsPlaceholder}
        />
        <ul className={styles.regionList}>
          {filteredRegions.map((reg) => {
            const active = pathname === `/daerah/${reg.regionSlug}`;
            const pinned = prefs.pinnedRegions.includes(reg.regionSlug);
            return (
              <li key={reg.regionSlug} className={styles.regionRow}>
                <Link
                  href={`/daerah/${reg.regionSlug}`}
                  className={`${styles.regionLink} ${active ? styles.navLinkActive : ''}`}
                  onClick={onNavigate}
                >
                  <span className={styles.regionName}>{reg.regionDisplayName}</span>
                  <span className={`${styles.regionCount} mono`}>
                    {reg.activeReports > 0 ? reg.activeReports : '—'}
                  </span>
                </Link>
                <button
                  type="button"
                  className={pinned ? styles.pinBtnActive : styles.pinBtn}
                  onClick={() => handlePinToggle(reg.regionSlug, reg.regionDisplayName)}
                  aria-label={`${pinned ? t.nav.unpinRegion : t.nav.pinRegion} ${reg.regionDisplayName}`}
                  title={pinned ? t.nav.unpinRegion : t.nav.pinRegion}
                >
                  {pinned ? '★' : '☆'}
                </button>
              </li>
            );
          })}
        </ul>
        {!regionFilter.trim() && regions.length > 10 ? (
          <button
            type="button"
            className={styles.expandBtn}
            onClick={() => setShowAllRegions((prev) => !prev)}
          >
            {showAllRegions ? 'Ringkas daftar' : `Lihat semua 27 kab/kota`}
          </button>
        ) : null}
      </div>

      <div className={styles.divider} />

      {/* 9 Facility Categories */}
      <div className={styles.section}>
        <p className={styles.sectionTitle}>{t.nav.categories}</p>
        <ul className={styles.navList}>
          {FACILITY_CATEGORIES.map((cat) => (
            <li key={cat.slug}>
              <Link href={`/?kategori=${cat.slug}`} className={styles.catLink} onClick={onNavigate}>
                {t.categories[cat.slug]}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}
