---
trigger: model_decision
description: >-
  Aturan khusus untuk halaman Statistik Provinsi & Daerah, indikator resmi, aturan
  kejujuran sampel kecil, dan validasi silang query mentah (Fase 5).
---

# Feature Rule — Statistik Daerah & Kejujuran Data

Terapkan aturan ini saat mengerjakan `src/features/stats/`, `/statistik`, `/daerah/[slug]`, atau SQL views/queries agregasi statistik.

## 1. Sumber Data & Filter Wajib

- **Semua angka wajib berasal dari query/view atas tabel nyata.** Dilarang memasukkan angka dummy/hardcode yang tampak seperti data asli.
- **Filter mutlak statistik publik:**
  - Keluarkan seluruh baris dengan `status = 'disembunyikan'`.
  - Keluarkan seluruh baris dengan `is_seed = true` dari statistik publik (kecuali pemilik secara eksplisit menyetujui mode preview berlabel **"Data Contoh"** terpisah).
- Setiap angka yang tampil di UI harus dapat ditelusuri ke query sumbernya dan lolos uji silang manual terhadap data mentah di database.

## 2. Indikator Wajib (`docs/04-DATA-AND-STATISTICS.md`)

- **Ringkasan Provinsi:** total laporan publik, laporan aktif, laporan selesai, `% selesai`.
- **Peringkat Kab/Kota:** terbanyak laporan aktif, `% selesai` tertinggi & terendah (dengan awalan `Kab.`/`Kota` jelas).
- **Distribusi per Kategori:** sebaran di seluruh 9 kategori fasilitas.
- **Tren 30 Hari Terakhir:** jumlah laporan 30 hari terakhir dibandingkan 30 hari sebelumnya (`trend_30d`).
- **Indikator per Daerah:** `total_reports`, `active_reports`, `resolved_reports`, `resolved_pct`, `dominant_category`, `trend_30d`, dan `median_resolution_days`.

## 3. Aturan Sampel Kecil & Guard Matematis

- **Daerah tanpa laporan (`0`):** Tampilkan label **"belum ada data"** dengan tone netral — jangan tampilkan `0%` yang ambigu atau warna hijau.
- **Sampel kecil (`< 5`):**
  - Jangan menampilkan persentase dramatis (mis. `100%` dari 1 laporan). Tampilkan jumlah mentah (contoh: `"2 dari 3 laporan selesai"`).
  - Sembunyikan `median_resolution_days` apabila jumlah laporan berstatus `selesai` kurang dari `5` (tampilkan `"data belum cukup"`).
- **Guard pembagian nol:**
  - Jika `resolved + active == 0` → `resolved_pct = null`.
  - Jika `trend_30d` periode 30 hari sebelumnya `== 0` → tampilkan selisih absolut (`+N laporan`), bukan persen tak terhingga.

## 4. Kalimat Kejujuran & Presentasi Visual

- Wajib tampilkan kalimat jujur tentang **bias partisipasi** di halaman statistik: *angka mencerminkan laporan yang masuk dari warga, bukan sensus kerusakan seluruh Jawa Barat*.
- Semua angka metrik menggunakan **IBM Plex Mono** (`font-variant-numeric: tabular-nums`) agar kolom angka sejajar rapi.
- Visualisasi data mengikuti gaya morphism hangat Obsidian/Braun tanpa elemen LED, tanpa progress bar chrome berlebihan, dan lolos kontras WCAG AA di kedua tema.
