import Link from 'next/link';
import { MorphismCard, SeedBadge, WellBox } from '@/components/ui/Primitives';
import { SAMPLE_REGION_STATS } from '@/lib/sample-data';
import styles from './page.module.css';

const PREVIEW_TILES = [
  { slug: 'kota-bekasi', label: 'Kota Bekasi', active: 6, heightPx: 68, tone: 'medium' },
  { slug: 'kota-bandung', label: 'Kota Bandung', active: 9, heightPx: 92, tone: 'high' },
  { slug: 'kab-bandung', label: 'Kab. Bandung', active: 5, heightPx: 58, tone: 'medium' },
  { slug: 'kab-bogor', label: 'Kab. Bogor', active: 1, heightPx: 26, tone: 'low' },
  { slug: 'kab-garut', label: 'Kab. Garut', active: 2, heightPx: 34, tone: 'low' },
  { slug: 'kab-cirebon', label: 'Kab. Cirebon', active: 0, heightPx: 14, tone: 'empty' },
] as const;

export default function PetaPage() {
  return (
    <div className={styles.stack}>
      <header className={styles.header}>
        <SeedBadge label="Data Contoh · Kerangka Fase 1" />
        <h1 className={styles.title}>Peta Tile 3D Jawa Barat</h1>
        <p className={styles.subtitle}>
          Tinggi balok menandai jumlah laporan aktif, warna merah bata menandai tingkat urgensi, dan
          daerah tanpa laporan tampil netral dengan label &ldquo;belum ada data&rdquo;. Renderer
          lengkap 27 kab/kota akan dibangun di Fase 4.
        </p>
      </header>

      <div className={styles.layout}>
        {/* 2nd semi-3D element preview */}
        <MorphismCard className={styles.stageCard}>
          <div className={styles.stageHeader}>
            <h2 className={styles.sectionTitle}>Pratinjau Klaster Tile Isometrik (Contoh)</h2>
            <span className={`${styles.monoHint} mono`}>6 dari 27 wilayah</span>
          </div>

          <WellBox className={styles.tileStage}>
            <div
              className={styles.tileGrid}
              role="list"
              aria-label="Pratinjau balok wilayah contoh"
            >
              {PREVIEW_TILES.map((tile) => (
                <div key={tile.slug} className={styles.tileSlot} role="listitem">
                  <div
                    className={`${styles.tileBar} ${
                      tile.tone === 'high'
                        ? styles.toneHigh
                        : tile.tone === 'medium'
                          ? styles.toneMedium
                          : tile.tone === 'empty'
                            ? styles.toneEmpty
                            : styles.toneLow
                    }`}
                    style={{ height: `${tile.heightPx}px` }}
                    title={
                      tile.active === 0
                        ? `${tile.label}: Belum ada data`
                        : `${tile.label}: ${tile.active} laporan aktif (contoh)`
                    }
                  >
                    <span className={`${styles.tileCount} mono`}>
                      {tile.active === 0 ? '—' : tile.active}
                    </span>
                  </div>
                  <span className={`${styles.tileName} mono`}>{tile.label}</span>
                </div>
              ))}
            </div>
          </WellBox>

          <p className={styles.stageNote}>
            Daerah tanpa laporan ditampilkan netral abu/permukaan — bukan hijau — agar tidak memberi
            kesan kondisi baik palsu.
          </p>
        </MorphismCard>

        <MorphismCard className={styles.rankCard}>
          <h2 className={styles.sectionTitle}>Peringkat Daerah (Aksesibel Teks)</h2>
          <p className={styles.rankIntro}>
            Selalu tersedia berdampingan dengan peta agar pembaca layar dan pengguna keyboard dapat
            menelusuri data per wilayah.
          </p>

          <ul className={styles.rankList}>
            {SAMPLE_REGION_STATS.map((region) => (
              <li key={region.regionSlug}>
                <Link href={`/?daerah=${region.regionSlug}`} className={styles.rankItem}>
                  <div>
                    <span className={styles.rankName}>{region.regionDisplayName}</span>
                    <span className={`${styles.rankCat} mono`}>
                      {region.dominantCategory ?? 'Belum ada data'}
                    </span>
                  </div>
                  <span className={`${styles.rankMetric} mono`}>
                    {region.totalReports === 0 ? 'Belum ada data' : `${region.activeReports} aktif`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </MorphismCard>
      </div>
    </div>
  );
}
