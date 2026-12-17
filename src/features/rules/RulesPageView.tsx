'use client';

import Link from 'next/link';
import { StatusBadge } from '@/components/ui/Primitives';
import type { ReportStatus } from '@/lib/constants';
import { useI18n } from '@/lib/preferences-store';
import styles from './RulesPageView.module.css';

export function RulesPageView() {
  const { locale, t } = useI18n();

  const statusGuide: Array<{ key: ReportStatus; label: string; desc: string }> =
    locale === 'en'
      ? [
          {
            key: 'baru',
            label: t.status.baru,
            desc: 'Newly published by a citizen. Open for community upvotes and duplicate checks.',
          },
          {
            key: 'terverifikasi',
            label: t.status.terverifikasi,
            desc: 'Checked by a moderator: location is clear, photos show no exposed faces/plates, not spam.',
          },
          {
            key: 'ditangani',
            label: t.status.ditangani,
            desc: 'Field follow-up or repair work has been observed by citizens or moderators.',
          },
          {
            key: 'selesai',
            label: t.status.selesai,
            desc: 'Citizen/moderator claim accompanied by mandatory after-photo proof (not an official government sign-off).',
          },
          {
            key: 'disembunyikan',
            label: t.status.disembunyikan,
            desc: 'Hidden by a moderator for rule or privacy reasons, with a mandatory audit note.',
          },
        ]
      : [
          {
            key: 'baru',
            label: t.status.baru,
            desc: 'Baru diterbitkan warga. Terbuka untuk dukungan suara agar cepat naik menjadi sorotan publik.',
          },
          {
            key: 'terverifikasi',
            label: t.status.terverifikasi,
            desc: 'Sudah dicek moderator: lokasi masuk akal, bebas wajah/plat nomor terbuka, dan bukan spam.',
          },
          {
            key: 'ditangani',
            label: t.status.ditangani,
            desc: 'Terpantau ada penanganan atau pengerjaan lapangan oleh petugas daerah maupun swadaya warga.',
          },
          {
            key: 'selesai',
            label: t.status.selesai,
            desc: 'Klaim komunitas/moderator dengan wajib bukti foto sesudah perbaikan (bukan verifikasi resmi instansi).',
          },
          {
            key: 'disembunyikan',
            label: t.status.disembunyikan,
            desc: 'Disembunyikan moderator karena alasan aturan atau privasi, dengan catatan audit wajib.',
          },
        ];

  const modDuties =
    locale === 'en'
      ? [
          'Verify valid citizen reports and filter duplicate/hoax submissions.',
          'Hide comments or reports containing personal data (faces, license plates, phone numbers) with mandatory audit notes.',
          'Review community abuse flags and keep discussions civil so officials focus on the issue.',
          'Require verified after-photo proof before marking any complaint as Resolved.',
        ]
      : [
          'Memverifikasi laporan valid warga dan menyaring aduan spam, duplikat, atau hoaks.',
          'Menyembunyikan laporan/komentar yang memuat data pribadi (KTP, wajah, plat nomor, no. HP) dengan catatan alasan wajib di jejak audit.',
          'Menindaklanjuti laporan pelanggaran dari warga agar diskusi tetap aman dan faktual untuk dilihat pejabat setempat.',
          'Mewajibkan unggahan foto bukti sesudah sebelum status laporan boleh diubah menjadi Selesai.',
        ];

  return (
    <div className={styles.stack}>
      <header className={styles.header}>
        <h1 className={styles.title}>{t.rules.pageTitle}</h1>
      </header>

      <ol className={styles.list}>
        {t.rules.items.map((rule, idx) => {
          const cleanTitle = rule.title.replace(/^\d+\.\s*/, '');
          return (
            <li key={rule.title} className={styles.ruleRow}>
              <span className={`${styles.ruleIndex} mono`}>{String(idx + 1).padStart(2, '0')}</span>
              <div className={styles.ruleContent}>
                <h2 className={styles.ruleTitle}>{cleanTitle}</h2>
                <p className={styles.ruleBody}>{rule.body}</p>
              </div>
            </li>
          );
        })}
      </ol>

      <section className={styles.guideCard} aria-labelledby="status-guide-heading">
        <h2 id="status-guide-heading" className={styles.sectionTitle}>
          {locale === 'en' ? 'Report Status Flow' : 'Alur & Makna Status Laporan'}
        </h2>
        <div className={styles.statusGrid}>
          {statusGuide.map((item) => (
            <div key={item.key} className={styles.statusCard}>
              <StatusBadge status={item.key} label={item.label} />
              <p className={styles.statusDesc}>{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className={styles.guideCard} aria-labelledby="moderator-duties-heading">
        <h2 id="moderator-duties-heading" className={styles.sectionTitle}>
          {locale === 'en' ? 'Moderator Responsibilities' : 'Tugas Moderator Komunitas'}
        </h2>
        <ul className={styles.dutyList}>
          {modDuties.map((duty) => (
            <li key={duty} className={styles.dutyItem}>
              {duty}
            </li>
          ))}
        </ul>
      </section>

      <footer className={styles.legalCard} aria-labelledby="legal-docs-heading">
        <div className={styles.legalHeader}>
          <h2 id="legal-docs-heading" className={styles.sectionTitle}>
            {locale === 'en' ? 'Legal & Privacy Documents' : 'Dokumen Legal & Privasi'}
          </h2>
          <p className={styles.legalSubtitle}>
            {locale === 'en'
              ? 'Review full service terms, public photo licensing, and UU PDP privacy protections.'
              : 'Pelajari ketentuan layanan lengkap, lisensi publik foto warga, dan perlindungan privasi sesuai UU PDP.'}
          </p>
        </div>

        <div className={styles.legalLinksRow}>
          <Link href="/syarat" className={styles.legalLinkCard}>
            <span className={styles.legalLinkTitle}>{t.common.termsAndConditions}</span>
            <span className={styles.legalLinkDesc}>
              {locale === 'en'
                ? 'Scope, content integrity, status disclaimers & copyright'
                : 'Cakupan 27 daerah, aturan konten, disclaimer & hak cipta'}
            </span>
          </Link>

          <Link href="/privasi" className={styles.legalLinkCard}>
            <span className={styles.legalLinkTitle}>{t.common.privacyPolicy}</span>
            <span className={styles.legalLinkDesc}>
              {locale === 'en'
                ? 'UU PDP data minimization, EXIF stripping & account rights'
                : 'Minimisasi data UU PDP, hapus EXIF otomatis & hak akun'}
            </span>
          </Link>
        </div>

        <p className={`${styles.copyrightNotice} mono`}>
          {locale === 'en'
            ? '© 2026 Komplain Jabar · All rights reserved.'
            : '© 2026 Komplain Jabar · Seluruh hak cipta dilindungi.'}
        </p>
      </footer>
    </div>
  );
}
