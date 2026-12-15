# 04 — Data Daerah, Kategori & Statistik

## Wilayah: 27 kabupaten/kota Jawa Barat

18 kabupaten: Bandung, Bandung Barat, Bekasi, Bogor, Ciamis, Cianjur,
Cirebon, Garut, Indramayu, Karawang, Kuningan, Majalengka, Pangandaran,
Purwakarta, Subang, Sukabumi, Sumedang, Tasikmalaya.

9 kota: Bandung, Banjar, Bekasi, Bogor, Cimahi, Cirebon, Depok, Sukabumi,
Tasikmalaya.

Catatan implementasi:
- Nama yang sama muncul sebagai kabupaten dan kota (Bandung, Bekasi, Bogor,
  Cirebon, Sukabumi, Tasikmalaya) — slug wajib membedakan, mis.
  `kab-bandung` vs `kota-bandung`, dan UI selalu menampilkan awalan
  "Kab." / "Kota" untuk nama-nama ini.
- Posisi tile (`tile_x`, `tile_y`) mengikuti geografi kasar: barat di kiri
  (Bogor/Sukabumi), utara di atas (Bekasi/Karawang/Indramayu/Cirebon),
  selatan di bawah (Garut/Tasikmalaya/Pangandaran), timur di kanan
  (Kuningan/Ciamis/Banjar). Presisi peta bukan tujuan; keterbacaan iya.
  Verifikasi susunan akhir dengan melihat render, bukan hanya tabel.

## Kategori fasilitas (awal)

| Slug | Label | Contoh |
| --- | --- | --- |
| `jalan-trotoar` | Jalan & Trotoar | lubang, trotoar rusak/terhalang |
| `lampu-jalan` | Lampu Jalan | PJU mati, area gelap |
| `drainase-banjir` | Drainase & Banjir | selokan tersumbat, genangan rutin |
| `sampah` | Sampah | TPS liar, sampah tidak terangkut |
| `air-bersih` | Air Bersih | air keruh/mati, pipa bocor |
| `transportasi` | Transportasi | halte rusak, rambu hilang |
| `ruang-publik` | Taman & Ruang Publik | taman rusak, fasilitas umum terbengkalai |
| `layanan-publik` | Sekolah & Kesehatan | fasilitas sekolah/puskesmas bermasalah |
| `lainnya` | Lainnya | di luar kategori di atas |

Kategori baru hanya ditambah bila data menunjukkan kebutuhan nyata,
bukan untuk terlihat lengkap.

## Siklus status laporan

```text
baru → terverifikasi → ditangani → selesai
  └──────────────→ disembunyikan (moderasi, kapan pun)
```

- **Baru**: baru masuk, belum ditinjau.
- **Terverifikasi**: moderator/warga menguatkan bahwa masalahnya nyata
  (mis. vote melewati ambang atau bukti foto susulan).
- **Ditangani**: ada tindak lanjut yang terlihat/dilaporkan.
- **Selesai**: ada foto bukti sesudah; `resolved_at` terisi.
- **Disembunyikan**: spam/pelanggaran; tidak tampil publik, tidak masuk statistik.

Setiap perubahan status tercatat di `status_history` dan tampil sebagai
riwayat di halaman detail. Ingat catatan kejujuran di PRD: status adalah
klaim komunitas/moderator berbukti, bukan pengakuan resmi instansi.

## Indikator per daerah (yang ditampilkan di peta & statistik)

- `total_reports` — semua laporan tidak tersembunyi.
- `active_reports` — status baru/terverifikasi/ditangani. **Ini tinggi balok peta.**
- `resolved_reports` dan `resolved_pct = resolved / (resolved + active)`.
- `dominant_category` — kategori terbanyak di laporan aktif.
- `trend_30d` — jumlah laporan 30 hari terakhir vs 30 hari sebelumnya.
- `median_resolution_days` — median hari dari dibuat sampai selesai
  (hanya bila data selesai cukup; sembunyikan bila sampel < 5).

## Skor urgensi (warna balok + sortir Trending)

Tujuan: laporan yang didukung banyak warga dan sudah lama terbengkalai
naik ke atas, tanpa bisa dimanipulasi satu-dua vote.

```text
urgency = log1p(votes) * 2
        + min(age_days, 30) / 10        -- makin lama aktif, makin mendesak
        + (status == terverifikasi ? 1 : 0)
        + (has_photo ? 0.5 : 0)
```

- Warna balok daerah memakai rata-rata/maksimum urgensi laporan aktifnya,
  dinormalisasi terhadap daerah lain pada saat render (relatif, bukan absolut).
- Rumus boleh dikalibrasi setelah data nyata masuk; perubahan rumus dicatat
  di `docs/07` beserta alasannya. Jangan mengubah diam-diam.

## Kejujuran statistik (wajib)

- **Daerah tanpa laporan ≠ daerah bagus.** Tampilkan "belum ada data",
  warna netral, jangan hijau/menenangkan.
- **Data seed/contoh** (`is_seed = true`) dilabeli "contoh" di UI dan
  dikeluarkan dari statistik publik kecuali pemilik memutuskan sebaliknya
  secara eksplisit.
- **Bias partisipasi** diakui di halaman statistik dengan satu kalimat
  jujur: angka mencerminkan laporan yang masuk, bukan sensus kerusakan.
- Angka kecil tidak dilebih-lebihkan: persen dari sampel < 5 ditampilkan
  sebagai jumlah mentah, bukan persentase dramatis.
