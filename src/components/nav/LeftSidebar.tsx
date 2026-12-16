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
import {
  CategoryIcon,
  ChevronIcon,
  NavSectionIcon,
  PinIcon,
  getRegionDotColor,
  getRegionMonogram,
  type NavSectionKey,
} from './NavIcons';
import styles from './LeftSidebar.module.css';

interface LeftSidebarProps {
  regions: RegionStatsItem[];
  onNavigate?: () => void;
}

export function LeftSidebar({ regions, onNavigate }: LeftSidebarProps) {
  const pathname = usePathname();
  const user = useDummyUser();
  const prefs = usePreferences();
  const { locale, t } = useI18n();
  const [regionFilter, setRegionFilter] = useState('');
  const [showAllRegions, setShowAllRegions] = useState(false);
  const [pinnedOpen, setPinnedOpen] = useState(true);
  const [regionsOpen, setRegionsOpen] = useState(true);
  const [categoriesOpen, setCategoriesOpen] = useState(false);

  const isMod = isModeratorRole(user?.role);

  const pinnedList = useMemo(
    () => regions.filter((r) => prefs.pinnedRegions.includes(r.regionSlug)),
    [prefs.pinnedRegions, regions],
  );

  const filteredRegions = useMemo(() => {
    const q = regionFilter.trim().toLowerCase();
    const list = q ? regions.filter((r) => r.regionDisplayName.toLowerCase().includes(q)) : regions;
    return q || showAllRegions ? list : list.slice(0, 8);
  }, [regionFilter, regions, showAllRegions]);

  const primaryLinks: Array<{
    key: NavSectionKey;
    href: string;
    label: string;
    active: boolean;
  }> = [
    { key: 'beranda', href: '/', label: t.nav.home, active: pathname === '/' },
    { key: 'peta', href: '/peta', label: t.nav.map, active: pathname.startsWith('/peta') },
    {
      key: 'statistik',
      href: '/statistik',
      label: t.nav.stats,
      active: pathname.startsWith('/statistik'),
    },
    ...(isMod
      ? [
          {
            key: 'moderasi' as const,
            href: '/admin',
            label: t.nav.moderation,
            active: pathname.startsWith('/admin'),
          },
        ]
      : []),
  ];

  const handlePinToggle = (slug: string, name: string) => {
    if (!user) {
      pushToast(
        locale === 'en'
          ? 'Sign in first to pin regions to your sidebar.'
          : 'Masuk terlebih dahulu untuk menyematkan wilayah.',
        'accent',
      );
      window.dispatchEvent(new Event('kfj-open-auth'));
      return;
    }
    const added = togglePinnedRegion(slug);
    pushToast(
      added
        ? locale === 'en'
          ? `Pinned ${name}`
          : `${name} dipantau`
        : locale === 'en'
          ? `Unpinned ${name}`
          : `${name} dilepas`,
    );
  };

  return (
    <nav
      className={styles.sidebar}
      aria-label={locale === 'en' ? 'Sidebar navigation' : 'Navigasi utama'}
    >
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
                <NavSectionIcon
                  section={item.key}
                  active={item.active}
                  className={styles.navIcon}
                />
                <span>{item.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      {pinnedList.length > 0 ? (
        <>
          <div className={styles.divider} />
          <div className={styles.section}>
            <button
              type="button"
              className={styles.accordionTrigger}
              onClick={() => setPinnedOpen((prev) => !prev)}
              aria-expanded={pinnedOpen}
            >
              <span>{t.nav.myRegions}</span>
              <ChevronIcon open={pinnedOpen} />
            </button>
            {pinnedOpen ? (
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
                        <span
                          className={`${styles.regionDot} mono`}
                          style={{ backgroundColor: getRegionDotColor(reg.regionSlug) }}
                          aria-hidden="true"
                        >
                          {getRegionMonogram(reg.regionDisplayName)}
                        </span>
                        <span className={styles.regionName}>{reg.regionDisplayName}</span>
                        {reg.activeReports > 0 ? (
                          <span className={`${styles.countPill} mono`}>{reg.activeReports}</span>
                        ) : null}
                      </Link>
                      <button
                        type="button"
                        className={styles.pinBtnActive}
                        onClick={() => handlePinToggle(reg.regionSlug, reg.regionDisplayName)}
                        aria-label={`${t.nav.unpinRegion} ${reg.regionDisplayName}`}
                        title={t.nav.unpinRegion}
                      >
                        <PinIcon pinned />
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        </>
      ) : null}

      <div className={styles.divider} />

      <div className={styles.section}>
        <button
          type="button"
          className={styles.accordionTrigger}
          onClick={() => setRegionsOpen((prev) => !prev)}
          aria-expanded={regionsOpen}
        >
          <span>{t.nav.allRegions}</span>
          <ChevronIcon open={regionsOpen} />
        </button>

        {regionsOpen ? (
          <>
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
                      <span
                        className={`${styles.regionDot} mono`}
                        style={{ backgroundColor: getRegionDotColor(reg.regionSlug) }}
                        aria-hidden="true"
                      >
                        {getRegionMonogram(reg.regionDisplayName)}
                      </span>
                      <span className={styles.regionName}>{reg.regionDisplayName}</span>
                      {reg.activeReports > 0 ? (
                        <span className={`${styles.countPill} mono`}>{reg.activeReports}</span>
                      ) : null}
                    </Link>
                    <button
                      type="button"
                      className={pinned ? styles.pinBtnActive : styles.pinBtn}
                      onClick={() => handlePinToggle(reg.regionSlug, reg.regionDisplayName)}
                      aria-label={`${pinned ? t.nav.unpinRegion : t.nav.pinRegion} ${reg.regionDisplayName}`}
                      title={pinned ? t.nav.unpinRegion : t.nav.pinRegion}
                    >
                      <PinIcon pinned={pinned} />
                    </button>
                  </li>
                );
              })}
            </ul>
            {!regionFilter.trim() && regions.length > 8 ? (
              <button
                type="button"
                className={styles.expandBtn}
                onClick={() => setShowAllRegions((prev) => !prev)}
              >
                {showAllRegions
                  ? locale === 'en'
                    ? 'Show less'
                    : 'Ringkas'
                  : locale === 'en'
                    ? `Show all (${regions.length})`
                    : `Semua (${regions.length})`}
              </button>
            ) : null}
          </>
        ) : null}
      </div>

      <div className={styles.divider} />

      <div className={styles.section}>
        <button
          type="button"
          className={styles.accordionTrigger}
          onClick={() => setCategoriesOpen((prev) => !prev)}
          aria-expanded={categoriesOpen}
        >
          <span>{t.nav.categories}</span>
          <ChevronIcon open={categoriesOpen} />
        </button>

        {categoriesOpen ? (
          <ul className={styles.navList}>
            {FACILITY_CATEGORIES.map((cat) => (
              <li key={cat.slug}>
                <Link
                  href={`/?kategori=${cat.slug}`}
                  className={styles.catLink}
                  onClick={onNavigate}
                >
                  <CategoryIcon slug={cat.slug} className={styles.catIcon} />
                  <span>{t.categories[cat.slug]}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </nav>
  );
}
