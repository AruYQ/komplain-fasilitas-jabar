---
name: build-statistics-dashboard
description: >-
  Implementation and data-accuracy verification runbook for Fase 5: building the honest
  provincial and regional statistics dashboard backed by live SQL views/queries, small-sample
  safeguards, participation-bias disclosure, and manual SQL cross-check. Use when executing Fase 5.
---

# Fase 5 — Halaman Statistik Daerah Runbook

Target checklist: `docs/05-ROADMAP-TASKS.md` (Fase 5). Patuhi `feature-statistics`.

## 1. Query / SQL Views Sumber Kebenaran (`supabase/` & `src/features/stats/`)

1. Pastikan seluruh query/view statistik publik menerapkan filter ketat:
   `WHERE is_seed = false AND status <> 'disembunyikan'`.
2. Siapkan query/view terverifikasi untuk:
   - **Ringkasan Provinsi:** `total_reports`, `active_reports`, `resolved_reports`, `resolved_pct`.
   - **Statistik per 27 Kab/Kota (`LEFT JOIN regions`):** memastikan wilayah tanpa laporan tetap hadir dengan angka `0` / `"belum ada data"`, termasuk `dominant_category`, `trend_30d` (30 hari terakhir vs 30 hari sebelumnya), dan `median_resolution_days` (`PERCENTILE_CONT(0.5)` pada `resolved_at - created_at` untuk status `selesai`).
   - **Distribusi 9 Kategori (`LEFT JOIN categories`):** seluruh kategori terhitung.
   - **Deret Waktu Tren 30 Hari:** jumlah laporan harian/mingguan selama 30 hari terakhir.

## 2. Aturan Kejujuran & Guard Sampel Kecil

1. Implementasikan formatter statistik terpusat (`src/lib/stats-format.ts`) dengan aturan:
   - `total == 0` → tampilkan `"Belum ada data"` (netral, bukan hijau).
   - Total sampel `< 5` → tampilkan rasio mentah (`"2 dari 3 selesai"`), bukan persentase besar.
   - Sampel selesai `< 5` → sembunyikan `median_resolution_days` (`"Data belum cukup"`).
   - Pembagian nol pada `resolved_pct` dan `trend_30d` ditangani tanpa `NaN` / `Infinity`.
2. Tampilkan pernyataan **bias partisipasi** secara jelas dan tenang: *statistik mencerminkan laporan warga yang masuk ke platform ini, bukan sensus menyeluruh kerusakan fasilitas di Jawa Barat*.
3. Jika belum ada laporan nyata sama sekali (hanya seed), tampilkan empty state yang jujur (bukan memalsukan data seed sebagai statistik publik).

## 3. UI Statistik Morphism (`/statistik` & `/daerah/[slug]`)

1. Render SSR untuk kecepatan dan SEO.
2. Gunakan **IBM Plex Mono** (`tabular-nums`) untuk seluruh angka metrik dan tabel peringkat.
3. Sajikan peringkat kab/kota (terbanyak aktif, penyelesaian tertinggi/terendah untuk daerah bersampel cukup), distribusi kategori, dan grafik tren 30 hari yang ringan (SVG custom morphism, tanpa progress bar dekoratif & tanpa LED).
4. Setiap baris daerah dapat diklik untuk membuka `/daerah/[slug]` atau filter feed daerah tersebut.

## 4. Uji Silang Data Mentah & Visual (Wajib)

1. **Uji silang manual (wajib dibuktikan):** Pilih minimal 2–3 angka yang tampil di UI (mis. total aktif provinsi, 1 kab/kota tertentu, dan 1 kategori), lalu jalankan query SQL mentah langsung terhadap tabel `reports` untuk membuktikan angka UI **100% cocok** dan `is_seed = true` serta `disembunyikan` benar-benar tidak bocor.
2. Jalankan skill **`ui-render-and-qa-verification`** (Desktop + Mobile, Obsidian + Braun, keadaan 0 data nyata, data sampel `< 5`, dan data padat).
