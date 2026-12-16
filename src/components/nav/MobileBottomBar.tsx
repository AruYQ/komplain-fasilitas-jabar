'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useI18n } from '@/lib/preferences-store';
import { NavSectionIcon, type NavSectionKey } from './NavIcons';
import styles from './MobileBottomBar.module.css';

export function MobileBottomBar() {
  const pathname = usePathname();
  const { t } = useI18n();

  const items: Array<{ key: NavSectionKey; href: string; label: string; active: boolean }> = [
    { key: 'beranda', href: '/', label: t.nav.home, active: pathname === '/' },
    { key: 'peta', href: '/peta', label: t.nav.map, active: pathname.startsWith('/peta') },
    {
      key: 'statistik',
      href: '/statistik',
      label: t.nav.stats,
      active: pathname.startsWith('/statistik'),
    },
    { key: 'lapor', href: '/lapor', label: t.nav.report, active: pathname.startsWith('/lapor') },
  ];

  return (
    <nav className={styles.bar} aria-label="Navigasi mobile">
      {items.map((item) => (
        <Link
          key={item.key}
          href={item.href}
          className={`${styles.item} ${item.active ? styles.itemActive : ''}`}
          aria-current={item.active ? 'page' : undefined}
        >
          <NavSectionIcon section={item.key} className={styles.icon} />
          <span className={styles.label}>{item.label}</span>
        </Link>
      ))}
    </nav>
  );
}
