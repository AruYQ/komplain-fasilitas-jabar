import { MorphismCard, SeedBadge, WellBox } from '@/components/ui/Primitives';
import { FACILITY_CATEGORIES } from '@/lib/constants';
import { SAMPLE_REGION_STATS } from '@/lib/sample-data';
import styles from './page.module.css';

function formatHonestResolution(resolved: number, total: number): string {
  if (total === 0) return 'Belum ada data';
  if (total < 5) return `${resolved} dari ${total} selesai`;
  return `${Math.round((resolved / total) * 100)}%`;
}

export default function StatistikPage() {
  const total = SAMPLE_REGION_STATS.reduce((sum, item) => sum + item.totalReports, 0);
  const active = SAMPLE_REGION_STATS.reduce((sum, item) => sum + item.activeReports, 0);
  const resolved = SAMPLE_REGION_STATS.reduce((sum, item) => sum + item.resolvedReports, 0);
  const resolvedPct = total > 0 ? Math.round((resolved / total) * 100) : 0;

  return (
    <div className={styles.stack}>
      <header className={styles.header}>
        <SeedBadge label="Data Contoh · Kerangka Fase 1" />
        <h1 className={styles.title}>Statistik Daerah Jawa Barat</h1>
        <p className={styles.subtitle}>
          Ringkasan provinsi dan per kabupaten/kota. Pada Fase 5, seluruh metrik akan dihitung
          langsung dari database dengan mengeluarkan data contoh (<code>is_seed</code>) serta
          laporan yang disembunyikan.
        </p>
      </header>

      <WellBox className={styles.biasNotice}>
        <p className={styles.biasText}>
          <strong className={styles.biasStrong}>Catatan kejujuran data:</strong> angka statistik
          mencerminkan laporan warga yang masuk ke platform ini, bukan sensus menyeluruh kerusakan
          fasilitas publik di Jawa Barat. Data di bawah ini masih contoh statis Fase 1.
        </p>
      </WellBox>

      <section className={styles.kpiGrid} aria-label="Ringkasan provinsi contoh">
        {[
          { label: 'Total laporan (contoh)', value: String(total) },
          { label: 'Laporan aktif', value: String(active) },
          { label: 'Selesai (klaim berbukti)', value: String(resolved) },
          { label: 'Tingkat selesai', value: `${resolvedPct}%` },
        ].map((kpi) => (
          <WellBox key={kpi.label} className={styles.kpiBox}>
            <span className={`${styles.kpiLabel} mono`}>{kpi.label}</span>
            <span className={`${styles.kpiValue} mono`}>{kpi.value}</span>
          </WellBox>
        ))}
      </section>

      <div className={styles.detailGrid}>
        <MorphismCard className={styles.panel}>
          <h2 className={styles.panelTitle}>Indikator per Wilayah (Contoh)</h2>
          <p className={styles.panelNote}>
            Sampel kurang dari 5 laporan ditampilkan sebagai jumlah mentah, bukan persentase.
          </p>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Daerah</th>
                  <th className={styles.numCol}>Aktif</th>
                  <th className={styles.numCol}>Penyelesaian</th>
                </tr>
              </thead>
              <tbody>
                {SAMPLE_REGION_STATS.map((region) => (
                  <tr key={region.regionSlug}>
                    <td>
                      <span className={styles.regionName}>{region.regionDisplayName}</span>
                      <span className={`${styles.regionCat} mono`}>
                        {region.dominantCategory ?? 'Belum ada data'}
                      </span>
                    </td>
                    <td className={`${styles.numCol} mono`}>
                      {region.totalReports === 0 ? '—' : region.activeReports}
                    </td>
                    <td className={`${styles.numCol} mono`}>
                      {formatHonestResolution(region.resolvedReports, region.totalReports)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </MorphismCard>

        <MorphismCard className={styles.panel}>
          <h2 className={styles.panelTitle}>9 Kategori Fasilitas Resmi</h2>
          <p className={styles.panelNote}>
            Kategori awal terkunci di Fase 0–5; kategori baru hanya ditambah bila data menunjukkan
            kebutuhan nyata.
          </p>

          <ul className={styles.catList}>
            {FACILITY_CATEGORIES.map((category) => (
              <li key={category.slug} className={styles.catRow}>
                <span className={styles.catName}>{category.name}</span>
                <span className={styles.catExample}>{category.examples}</span>
              </li>
            ))}
          </ul>
        </MorphismCard>
      </div>
    </div>
  );
}
