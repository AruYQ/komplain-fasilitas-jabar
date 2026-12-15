---
name: build-3d-tile-map
description: >-
  Implementation and visual-verification runbook for Fase 4: building the lightweight custom
  isometric 3D tile map for West Java's 27 regencies/cities with height=active reports,
  color=normalized urgency, neutral no-data state, feed filter integration, and accessible
  ranking list. Use when executing Fase 4.
---

# Fase 4 — Peta Tile 3D Isometrik Jawa Barat Runbook

Target checklist: `docs/05-ROADMAP-TASKS.md` (Fase 4). Patuhi `feature-map-3d` dan `01-general-design-system`.

## 1. Tata Letak Geografi Kasar 27 Wilayah

1. Verifikasi koordinat `(tile_x, tile_y)` untuk seluruh **18 kabupaten + 9 kota** Jawa Barat sehingga siluet visual langsung dikenali:
   - **Barat/Bodebek:** Kab. Bogor, Kota Bogor, Kota Depok, Kota Bekasi, Kab. Bekasi, Kab. Sukabumi, Kota Sukabumi.
   - **Utara/Pantura:** Kab. Karawang, Kab. Purwakarta, Kab. Subang, Kab. Indramayu, Kab. Cirebon, Kota Cirebon.
   - **Tengah/Priangan:** Kab. Cianjur, Kab. Bandung Barat, Kota Cimahi, Kota Bandung, Kab. Bandung, Kab. Sumedang, Kab. Majalengka.
   - **Selatan & Timur:** Kab. Garut, Kab. Tasikmalaya, Kota Tasikmalaya, Kab. Kuningan, Kab. Ciamis, Kota Banjar, Kab. Pangandaran.
2. Pastikan tidak ada 2 wilayah yang bertumpuk pada pasangan `(tile_x, tile_y)` yang sama dan semua 27 balok tampak proporsional di desktop maupun mobile.

## 2. Renderer Isometrik Ringan (`src/features/map3d/`)

1. Bangun renderer isometrik custom dengan **SVG atau HTML5 Canvas** (tanpa Three.js/library 3D berat) yang merender 3 sisi balok (atas, kiri, kanan) menggunakan turunan warna dari token Obsidian dan Braun agar satu bahasa dengan kartu morphism.
2. Pemetaan data per wilayah:
   - **Tinggi balok:** skala proporsional (dengan batas min/max nyaman) dari `active_reports`.
   - **Warna urgensi:** interpolasi hemat menuju merah bata (`--accent` / `--accent-strong`) berdasarkan skor urgensi laporan aktif yang dinormalisasi relatif terhadap wilayah lain (tangani kasus `max == min` dan 0 wilayah aktif tanpa `NaN`).
   - **Tanpa data:** balok rendah bernuansa netral permukaan dengan label `"belum ada data"` (bukan warna hijau).
3. Reservasi dimensi/aspect-ratio kontainer peta agar **CLS = 0**.

## 3. Interaksi, Tooltip & Integrasi Feed

1. **Hover (desktop) / Tap (mobile):** angkat balok sedikit dengan `transform` halus dan tampilkan tooltip berisi nama wilayah (`Kab.`/`Kota`), `total_reports`, `active_reports`, `% selesai` (hormati aturan sampel `< 5`), dan `dominant_category`.
2. **Klik balok (atau tombol aksi pada tooltip mobile):** arahkan ke filter feed wilayah tersebut (`/?daerah=<slug>` atau `/daerah/<slug>`).
3. Sediakan **daftar peringkat teks interaktif** di samping/bawah peta (urut laporan aktif terbanyak, menampilkan wilayah `"belum ada data"` dengan jujur) yang dapat dioperasikan penuh lewat keyboard.

## 4. Gerakan & Anggaran Performa

1. Animasi masuk: balok tumbuh bergiliran halus **sekali saja** saat pertama kali masuk viewport (`IntersectionObserver`).
2. Tidak ada rotasi kamera otomatis. Hentikan animasi saat di luar viewport.
3. Pada `prefers-reduced-motion: reduce`, render langsung pada tinggi akhir tanpa animasi tumbuh.

## 5. Verifikasi Visual & Uji 5 Detik (Wajib)

1. Uji keterbacaan visual: dalam **5 detik** melihat render, daerah dengan laporan aktif terbanyak dan urgensi tertinggi harus langsung menonjol tanpa membaca dokumentasi.
2. Verifikasi 27 kab/kota lengkap (tidak ada yang hilang atau tertumpuk) serta klik balok benar-benar memfilter feed.
3. Jalankan skill **`ui-render-and-qa-verification`** (Desktop + Mobile, Obsidian + Braun, reduced-motion, navigasi keyboard daftar peringkat, spam-hover/klik).
