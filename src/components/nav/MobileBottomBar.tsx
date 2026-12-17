'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useI18n } from '@/lib/preferences-store';
import { NavSectionIcon } from './NavIcons';
import styles from './MobileBottomBar.module.css';

export function MobileBottomBar() {
  const pathname = usePathname();
  const { locale, t } = useI18n();

  const homeActive = pathname === '/';
  const mapActive = pathname.startsWith('/peta');
  const createActive = pathname.startsWith('/lapor');
  const statsActive = pathname.startsWith('/statistik');
  const accountActive = pathname.startsWith('/pengaturan');

  return (
    <nav
      className={styles.bar}
      aria-label={locale === 'en' ? 'Mobile navigation' : 'Navigasi mobile'}
    >
      <Link
        href="/"
        className={`${styles.item} ${homeActive ? styles.itemActive : ''}`}
        aria-current={homeActive ? 'page' : undefined}
      >
        <NavSectionIcon section="beranda" active={homeActive} className={styles.icon} />
        <span className={styles.label}>{t.nav.home}</span>
      </Link>

      <Link
        href="/peta"
        className={`${styles.item} ${mapActive ? styles.itemActive : ''}`}
        aria-current={mapActive ? 'page' : undefined}
      >
        <NavSectionIcon section="peta" active={mapActive} className={styles.icon} />
        <span className={styles.label}>{locale === 'en' ? 'Map' : 'Peta'}</span>
      </Link>

      <div className={styles.createSlot}>
        <Link
          href="/lapor"
          className={`${styles.createPill} ${createActive ? styles.createPillActive : ''}`}
          aria-label={t.nav.createReportCta}
          aria-current={createActive ? 'page' : undefined}
        >
          <NavSectionIcon section="lapor" className={styles.createIcon} />
        </Link>
      </div>

      <Link
        href="/statistik"
        className={`${styles.item} ${statsActive ? styles.itemActive : ''}`}
        aria-current={statsActive ? 'page' : undefined}
      >
        <NavSectionIcon section="statistik" active={statsActive} className={styles.icon} />
        <span className={styles.label}>{t.nav.stats}</span>
      </Link>

      <Link
        href="/pengaturan"
        className={`${styles.item} ${accountActive ? styles.itemActive : ''}`}
        aria-current={accountActive ? 'page' : undefined}
      >
        <NavSectionIcon section="akun" active={accountActive} className={styles.icon} />
        <span className={styles.label}>{locale === 'en' ? 'Account' : 'Akun'}</span>
      </Link>
    </nav>
  );
}
