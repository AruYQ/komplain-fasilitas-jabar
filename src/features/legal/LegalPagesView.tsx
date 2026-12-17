'use client';

import Link from 'next/link';
import { useI18n } from '@/lib/preferences-store';
import styles from './LegalPagesView.module.css';

interface LegalArticle {
  title: string;
  body: string;
}

function LegalCrossNav({ active }: { active: 'syarat' | 'privasi' }) {
  const { locale } = useI18n();

  const items: Array<{ href: string; label: string; isActive: boolean }> = [
    {
      href: '/aturan',
      label: locale === 'en' ? 'Community Rules' : 'Aturan Komunitas',
      isActive: false,
    },
    {
      href: '/syarat',
      label: locale === 'en' ? 'Terms & Conditions' : 'Syarat & Ketentuan',
      isActive: active === 'syarat',
    },
    {
      href: '/privasi',
      label: locale === 'en' ? 'Privacy Policy' : 'Kebijakan Privasi',
      isActive: active === 'privasi',
    },
  ];

  return (
    <nav
      className={styles.crossNav}
      aria-label={
        locale === 'en' ? 'Legal and rules navigation' : 'Navigasi dokumen legal dan aturan'
      }
    >
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.isActive ? 'page' : undefined}
          className={`${styles.navPill} ${item.isActive ? styles.navPillActive : ''}`}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

function LegalCopyrightSection({ current }: { current: 'syarat' | 'privasi' }) {
  const { locale } = useI18n();

  const copyrightLine =
    locale === 'en'
      ? '© 2026 Komplain Jabar · All rights reserved'
      : '© 2026 Komplain Jabar · Seluruh hak cipta dilindungi';

  const ownershipSummary =
    locale === 'en'
      ? 'Platform source code, interface design, and the custom 27-region isometric 3D tile map belong to Komplain Jabar. Citizen reporters retain copyright over their submitted photos and text while granting Komplain Jabar a non-exclusive public display license for civic advocacy. Takedown requests for personal data or copyright concerns can be submitted via the report flag menu or moderation channels.'
      : 'Kode sumber platform, desain antarmuka, dan peta tile 3D isometrik 27 daerah merupakan milik Komplain Jabar. Warga pelapor tetap memegang hak cipta atas foto serta narasi laporan yang diunggah, sambil memberikan lisensi tampil publik non-eksklusif kepada Komplain Jabar untuk advokasi fasilitas publik. Permintaan penghapusan (takedown) dapat diajukan melalui tombol lapor konten atau saluran moderasi.';

  return (
    <section
      className={styles.copyrightCard}
      aria-label={
        locale === 'en' ? 'Copyright and licensing notice' : 'Pemberitahuan hak cipta dan lisensi'
      }
    >
      <h2 className={styles.copyrightHeading}>{copyrightLine}</h2>
      <p className={styles.copyrightText}>{ownershipSummary}</p>
      <div className={styles.copyrightMeta}>
        <span className="mono">{copyrightLine}</span>
        <div className={styles.copyrightLinks}>
          <Link href="/aturan" className={styles.inlineLink}>
            {locale === 'en' ? 'Community Rules' : 'Aturan Komunitas'}
          </Link>
          <span aria-hidden="true">·</span>
          {current === 'syarat' ? (
            <Link href="/privasi" className={styles.inlineLink}>
              {locale === 'en' ? 'Privacy Policy' : 'Kebijakan Privasi'}
            </Link>
          ) : (
            <Link href="/syarat" className={styles.inlineLink}>
              {locale === 'en' ? 'Terms & Conditions' : 'Syarat & Ketentuan'}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

export function TermsPageView() {
  const { locale } = useI18n();

  const articles: LegalArticle[] =
    locale === 'en'
      ? [
          {
            title: 'Scope Across 27 Regencies & Cities in West Java',
            body: 'Komplain Jabar is a civic forum specifically scoped to public facility complaints across the 27 regencies and cities (kabupaten/kota) of West Java Province. Reports outside West Java, commercial advertisements, or private household disputes fall outside the platform scope and may be declined or archived.',
          },
          {
            title: 'Truthful Reporting & Anti-Defamation Policy',
            body: 'Reporters must submit factual, observable conditions of public facilities in good faith. Fabricated claims, hoaxes, spam, hate speech, and defamatory accusations targeting private individuals or unrelated parties are strictly prohibited.',
          },
          {
            title: 'Prohibition of Doxxing, ID Numbers (NIK/KTP) & License Plates',
            body: 'To protect citizen safety, users must not publish National ID numbers (NIK), KTP/driver license photos, clearly identifiable faces of bystanders or minors, vehicle license plates, personal phone numbers, or exact residential addresses in report text, comments, or uploaded photos.',
          },
          {
            title: 'Verification Workflow & Transparent Moderation',
            body: 'Every report starts as Baru (New) and may be reviewed by community moderators, verified, or hidden if it violates platform rules or contains personal data. Moderation actions require a recorded reason in the moderation audit log and may be triggered by citizen abuse flags.',
          },
          {
            title: 'Disclaimer on "Selesai" (Resolved) Status',
            body: 'Marking a report as Selesai (Resolved) requires uploaded after-repair photo evidence and represents a community or moderator claim based on visible field conditions. It does not constitute an official government audit, legal certification, or formal agency sign-off.',
          },
          {
            title: 'Copyright, Public Advocacy License & Takedown Flow',
            body: '© 2026 Komplain Jabar · All rights reserved. The platform codebase, design tokens, and custom 27-region 3D tile map belong to Komplain Jabar. Reporters retain ownership of their original photos and descriptions, and grant Komplain Jabar a non-exclusive, royalty-free license to display, resize, and archive those submissions publicly for civic advocacy. If a photo inadvertently exposes personal data or infringes copyright, affected parties may request removal via the report flag button or moderation contact for prompt takedown.',
          },
          {
            title: 'Changes to These Terms',
            body: 'Komplain Jabar may update these Terms & Conditions to reflect legal compliance, security improvements, or community governance updates. Material revisions will be published on /syarat, and continued use of the platform signifies acceptance of the updated terms.',
          },
        ]
      : [
          {
            title: 'Ruang Lingkup 27 Kabupaten/Kota Jawa Barat',
            body: 'Komplain Jabar merupakan forum warga yang dibatasi secara khusus untuk laporan kondisi fasilitas publik di 27 kabupaten/kota Provinsi Jawa Barat. Aduan di luar wilayah Jawa Barat, promosi komersial, atau sengketa privat non-fasilitas publik berada di luar cakupan platform.',
          },
          {
            title: 'Ketentuan Konten Jujur & Anti-Fitnah',
            body: 'Pelapor wajib menyampaikan kondisi faktual fasilitas publik secara jujur dan beritikad baik. Konten rekayasa, hoaks, spam berulang, ujaran kebencian, serta tuduhan pencemaran nama baik terhadap individu pribadi dilarang keras di platform ini.',
          },
          {
            title: 'Larangan Doxxing, NIK/KTP & Plat Nomor',
            body: 'Demi melindungi keselamatan warga, pengguna dilarang mengunggah atau menuliskan Nomor Induk Kependudukan (NIK), foto KTP/SIM, wajah orang lain secara jelas, plat nomor kendaraan, nomor telepon pribadi, maupun alamat persis rumah pelapor di judul, deskripsi, komentar, atau foto laporan.',
          },
          {
            title: 'Otomatisasi Verifikasi & Moderasi',
            body: 'Setiap laporan berstatus awal Baru dan dapat ditinjau oleh moderator komunitas, diverifikasi, atau disembunyikan apabila melanggar aturan maupun memuat data pribadi. Seluruh tindakan moderasi wajib disertai alasan tertulis pada log audit serta dapat dipicu melalui fitur lapor pelanggaran warga.',
          },
          {
            title: 'Disclaimer Status "Selesai"',
            body: 'Status Selesai pada laporan wajib disertai bukti foto sesudah perbaikan dan merupakan klaim komunitas atau moderator berdasarkan kondisi lapangan yang teramati. Status ini bukan pernyataan resmi, sertifikasi teknis, ataupun pengakuan hukum dari instansi pemerintah terkait.',
          },
          {
            title: 'Hak Cipta, Lisensi Publik & Alur Takedown',
            body: '© 2026 Komplain Jabar · Seluruh hak cipta dilindungi. Kode sumber platform, sistem desain, dan peta tile 3D isometrik 27 daerah adalah milik Komplain Jabar. Pelapor tetap memiliki hak cipta atas foto dan narasi asli yang diunggah, serta memberikan lisensi non-eksklusif bebas royalti kepada Komplain Jabar untuk menayangkan, mengoptimalkan ukuran, dan mengarsipkan materi tersebut demi advokasi publik. Pemilik hak atau pihak terdampak dapat mengajukan penghapusan (takedown) melalui tombol lapor konten atau saluran moderasi.',
          },
          {
            title: 'Perubahan Ketentuan',
            body: 'Komplain Jabar dapat memperbarui Syarat & Ketentuan ini sewaktu-waktu seiring penyesuaian regulasi, keamanan sistem, atau tata kelola komunitas. Pembaruan akan dipublikasikan pada halaman /syarat dan penggunaan berkelanjutan dianggap sebagai persetujuan atas ketentuan terbaru.',
          },
        ];

  return (
    <div className={styles.stack}>
      <header className={styles.header}>
        <div className={styles.headerTop}>
          <h1 className={styles.title}>
            {locale === 'en' ? 'Terms & Conditions' : 'Syarat & Ketentuan'}
          </h1>
          <span className={`${styles.metaBadge} mono`}>
            {locale === 'en' ? 'Effective · 2026' : 'Berlaku · 2026'}
          </span>
        </div>
        <p className={styles.subtitle}>
          {locale === 'en'
            ? 'Rules of use, content responsibility, status disclaimers, and intellectual property licensing for Komplain Jabar.'
            : 'Ketentuan penggunaan layanan, tanggung jawab konten, disclaimer status laporan, dan lisensi hak cipta di Komplain Jabar.'}
        </p>
      </header>

      <LegalCrossNav active="syarat" />

      <ol className={styles.list}>
        {articles.map((article, idx) => (
          <li key={article.title} className={styles.articleRow}>
            <span className={`${styles.articleIndex} mono`}>
              {String(idx + 1).padStart(2, '0')}
            </span>
            <div className={styles.articleContent}>
              <h2 className={styles.articleTitle}>{article.title}</h2>
              <p className={styles.articleBody}>{article.body}</p>
            </div>
          </li>
        ))}
      </ol>

      <LegalCopyrightSection current="syarat" />
    </div>
  );
}

export function PrivacyPageView() {
  const { locale } = useI18n();

  const articles: LegalArticle[] =
    locale === 'en'
      ? [
          {
            title: 'Data Minimization Principle (UU No. 27/2022 · UU PDP)',
            body: 'In alignment with Indonesia’s Personal Data Protection Law (UU PDP No. 27 Tahun 2022), Komplain Jabar applies strict data minimization. We only process account display names, authentication identifiers, chosen region preferences, and civic report submissions—never requesting NIK, KTP scans, or personal phone numbers.',
          },
          {
            title: 'Automatic EXIF & GPS Photo Stripping (sharp)',
            body: 'All uploaded report photos and completion proof images are sanitized server-side using sharp before permanent storage. Embedded EXIF metadata—including GPS latitude/longitude coordinates, device model, and capture timestamps—is automatically stripped to protect reporter privacy.',
          },
          {
            title: 'Password Security (scrypt), OTP Hashing & Signed Session Cookies',
            body: 'Account passwords are salted and hashed with scrypt, one-time verification codes (OTP) are stored using SHA-256 hashes, and active browser sessions use HttpOnly cookies signed with HMAC to guard against client-side script access and token forgery.',
          },
          {
            title: 'Prohibited Personal Data in Public Uploads',
            body: 'Users must never include KTP/ID cards, personal phone numbers, exact residential street numbers, identifiable faces, or vehicle license plates in public reports, comments, or photos. Moderators are authorized to hide or redact submissions that expose private personal data.',
          },
          {
            title: 'Right to Access, Rectify & Delete Your Account',
            body: 'Under UU PDP data subject rights, you may inspect and update your profile preferences at /pengaturan, request takedown of specific photos or reports containing personal data, or request account deletion/anonymization so your identity is dissociated from historical public facility metrics.',
          },
          {
            title: 'Audit Log & Anti-Abuse Data Retention',
            body: 'Public facility reports, anonymized regional statistics, and moderation audit logs (recording moderator status changes, hide reasons, and timestamps without exposing private user credentials) are retained for civic transparency, dispute resolution, and rate-limit anti-spam enforcement.',
          },
        ]
      : [
          {
            title: 'Prinsip Minimisasi Data (UU No. 27 Tahun 2022 / UU PDP)',
            body: 'Selaras dengan Undang-Undang Pelindungan Data Pribadi (UU PDP No. 27 Tahun 2022), Komplain Jabar menerapkan prinsip minimisasi data secara ketat. Platform hanya memproses nama tampilan, identitas autentikasi, preferensi wilayah, serta laporan fasilitas publik—tanpa pernah meminta NIK, pindaian KTP, maupun nomor telepon pribadi.',
          },
          {
            title: 'Penghapusan EXIF & GPS Foto Otomatis (sharp)',
            body: 'Seluruh foto laporan awal maupun foto bukti perbaikan diproses ulang di server menggunakan sharp sebelum disimpan permanen. Metadata EXIF—termasuk koordinat GPS lokasi pengambilan foto, tipe perangkat, dan stempel waktu asli—dihapus otomatis demi melindungi privasi pelapor.',
          },
          {
            title: 'Keamanan Kata Sandi (scrypt), Hash OTP & Cookie Sesi HMAC',
            body: 'Kata sandi akun diamankan dengan salt dan algoritma hash scrypt, kode OTP disimpan dalam bentuk hash SHA-256, dan sesi masuk browser dikelola melalui cookie HttpOnly bertanda tangan HMAC agar terlindungi dari akses skrip sisi klien maupun pemalsuan sesi.',
          },
          {
            title: 'Data yang Dilarang Diunggah ke Ruang Publik',
            body: 'Pengguna dilarang memasukkan foto KTP/SIM, nomor HP pribadi, alamat lengkap rumah tinggal, wajah warga yang dapat dikenali, atau plat nomor kendaraan ke dalam laporan, komentar, dan foto. Moderator berwenang menyembunyikan unggahan yang melanggar batas privasi tersebut.',
          },
          {
            title: 'Hak Akses, Koreksi & Penghapusan Akun',
            body: 'Sesuai hak subjek data dalam UU PDP, pengguna berhak meninjau dan memperbarui preferensi akun melalui halaman /pengaturan, meminta penghapusan (takedown) foto atau laporan yang memuat data pribadi, serta mengajukan penghapusan atau anonimisasi akun.',
          },
          {
            title: 'Retensi Data & Log Audit Moderasi',
            body: 'Data laporan fasilitas publik, agregasi statistik wilayah yang teranonimisasi, serta log audit moderasi (mencatat alasan perubahan status dan penyembunyian konten tanpa mengekspos kredensial pribadi) disimpan untuk akuntabilitas publik dan pencegahan spam.',
          },
        ];

  return (
    <div className={styles.stack}>
      <header className={styles.header}>
        <div className={styles.headerTop}>
          <h1 className={styles.title}>
            {locale === 'en' ? 'Privacy Policy' : 'Kebijakan Privasi'}
          </h1>
          <span className={`${styles.metaBadge} mono`}>
            {locale === 'en' ? 'UU PDP · 2026' : 'UU PDP No. 27/2022'}
          </span>
        </div>
        <p className={styles.subtitle}>
          {locale === 'en'
            ? 'How Komplain Jabar minimizes personal data, strips EXIF/GPS metadata automatically, and protects account security.'
            : 'Bagaimana Komplain Jabar meminimalkan data pribadi, menghapus metadata EXIF/GPS secara otomatis, dan menjaga keamanan akun warga.'}
        </p>
      </header>

      <LegalCrossNav active="privasi" />

      <ol className={styles.list}>
        {articles.map((article, idx) => (
          <li key={article.title} className={styles.articleRow}>
            <span className={`${styles.articleIndex} mono`}>
              {String(idx + 1).padStart(2, '0')}
            </span>
            <div className={styles.articleContent}>
              <h2 className={styles.articleTitle}>{article.title}</h2>
              <p className={styles.articleBody}>{article.body}</p>
            </div>
          </li>
        ))}
      </ol>

      <LegalCopyrightSection current="privasi" />
    </div>
  );
}
