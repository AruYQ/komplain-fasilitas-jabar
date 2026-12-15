import { ThemeToggle } from '@/components/ThemeToggle';
import styles from './page.module.css';

const FOUNDATION_ITEMS = [
  {
    label: 'Cakupan Wilayah',
    value: '27 kab/kota',
    detail: '18 kabupaten dan 9 kota di Jawa Barat.',
  },
  {
    label: 'Tema Visual',
    value: 'Obsidian · Braun',
    detail: 'Morphism hangat setara tanpa kedip putih.',
  },
  {
    label: 'Tipografi',
    value: 'Archivo · Mono',
    detail: 'Archivo untuk teks manusia, IBM Plex Mono untuk data.',
  },
  {
    label: 'Status Fase',
    value: 'Fase 0 · Fondasi',
    detail: 'Kerangka aplikasi siap masuk ke Fase 1 (Design System & Navbar).',
  },
] as const;

export default function HomePage() {
  return (
    <main className={styles.page}>
      <div className={styles.container}>
        <header className={styles.header}>
          <div className={styles.brand}>
            <span className={`${styles.phaseChip} mono`}>Fase 0 · Fondasi</span>
            <h1 className={styles.title}>Komplain Fasilitas Jawa Barat</h1>
            <p className={styles.subtitle}>
              Ruang publik warga Jawa Barat untuk melaporkan fasilitas rusak, menguatkan laporan
              tetangga, dan memantau penyelesaian secara jujur.
            </p>
          </div>
          <div className={styles.controls}>
            <ThemeToggle showLabel />
          </div>
        </header>

        <section className={styles.surfaceCard} aria-labelledby="foundation-heading">
          <div className={styles.cardHeader}>
            <h2 id="foundation-heading" className={styles.sectionTitle}>
              Verifikasi Fondasi Visual & Tema
            </h2>
            <span className={`${styles.accentTag} mono`}>Belum ada laporan publik</span>
          </div>

          <p className={styles.description}>
            Halaman ini adalah kerangka awal Fase 0 untuk memastikan token desain, lantai latar,
            kontras teks, dan pergantian tema Obsidian/Braun berjalan bersih di desktop maupun
            ponsel sebelum komponen Fase 1 dibangun.
          </p>

          <div className={styles.wellGrid}>
            {FOUNDATION_ITEMS.map((item) => (
              <article key={item.label} className={styles.wellItem}>
                <span className={`${styles.wellLabel} mono`}>{item.label}</span>
                <p className={`${styles.wellValue} mono`}>{item.value}</p>
                <p className={styles.wellDetail}>{item.detail}</p>
              </article>
            ))}
          </div>
        </section>

        <section className={styles.noticeWell} aria-label="Catatan tahap pengembangan">
          <p className={styles.noticeText}>
            Tahap berikutnya adalah <strong className={styles.noticeStrong}>Fase 1</strong> (pustaka
            komponen morphism, navbar notch bawah simetris, dan kerangka 4 halaman utama).
            Autentikasi sementara akan memakai mode dummy hingga metode login produksi diputuskan.
          </p>
        </section>
      </div>
    </main>
  );
}
