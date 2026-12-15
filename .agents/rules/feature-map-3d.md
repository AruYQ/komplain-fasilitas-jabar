---
trigger: model_decision
description: >-
  Aturan khusus untuk fitur Peta Tile 3D Isometrik 27 kab/kota Jawa Barat: renderer ringan,
  geografi kasar, pemetaan tinggi/warna, aksesibilitas, dan performa mobile (Fase 4).
---

# Feature Rule — Peta Tile 3D Isometrik Jawa Barat

Terapkan aturan ini saat mengerjakan `src/features/map3d/` dan halaman `/peta`.

## 1. Arsitektur Renderer & Material

- Gunakan **Canvas atau SVG isometrik custom yang ringan**. **Dilarang memakai library 3D berat** (Three.js, Babylon.js, Mapbox GL 3D, dll.) dan dilarang mengganti ke peta choropleth GeoJSON batas asli di MVP (`docs/07`).
- **Satu bahasa material:** Balok isometrik harus terasa seperti material kartu morphism Obsidian/Braun (sheen netral krem, gradasi sisi atas/kiri/kanan halus, shadow lembut) — bukan estetika game 3D atau warna neon.
- Komponen peta adalah client component terisolasi yang tidak menyebabkan *layout shift* (CLS = 0; reservasi tinggi/rasio kontainer sejak awal).

## 2. Geografi & Pemetaan Data 27 Wilayah

- Tampilkan tepat **27 balok** (18 kabupaten + 9 kota Jawa Barat) yang posisinya `(tile_x, tile_y)` mengikuti orientasi geografi kasar (barat di kiri, utara di atas, selatan di bawah, timur di kanan) — wajib diverifikasi visual, bukan hanya melihat koordinat tabel.
- **Tinggi balok** = jumlah `active_reports` (`baru` + `terverifikasi` + `ditangani`).
- **Intensitas warna merah bata** = skor urgensi laporan aktif daerah tersebut, dinormalisasi secara relatif terhadap daerah lain saat render.
  - Guard pembagian nol: bila hanya 1 daerah yang aktif atau semua nilai urgensi sama (`max == min`), gunakan intensitas menengah yang wajar tanpa `NaN`.
- **Daerah tanpa laporan (`total_reports == 0` atau tanpa data aktif):** tampil sebagai balok rendah bernuansa **netral** (bukan hijau) dengan label **"belum ada data"**.
- Data `is_seed = true` tidak boleh dicampur diam-diam dengan data nyata tanpa label **"contoh"** yang tegas.

## 3. Interaksi & Aksesibilitas

- **Target keterbacaan 5 detik:** Pengguna baru harus langsung dapat mengenali daerah dengan masalah aktif terbanyak dan paling mendesak tanpa legenda rumit.
- **Hover / Tap:** Mengangkat balok sedikit secara halus dan menampilkan tooltip berisi nama wilayah (dengan awalan `Kab.`/`Kota`), total laporan, jumlah aktif, `% selesai` (patuhi aturan sampel `< 5`), dan kategori dominan.
- **Klik balok:** Memfilter feed ke wilayah tersebut (mis. navigasi ke `/?daerah=<slug>` atau `/daerah/<slug>`).
- **Alternatif aksesibel wajib:** Sediakan daftar peringkat daerah dalam bentuk teks/tabel interaktif di samping atau bawah peta yang dapat dinavigasi penuh via keyboard (`Tab`, `Enter`/`Space`). Peta visual tidak boleh menjadi satu-satunya akses ke data wilayah.

## 4. Gerakan & Anggaran Performa

- **Animasi masuk:** Balok tumbuh bergiliran halus **sekali saja** saat pertama masuk viewport.
- **Tanpa rotasi kamera otomatis** yang mengganggu pembacaan atau membebani CPU/GPU.
- Hentikan loop render/efek saat komponen berada di luar viewport (`IntersectionObserver`) dan saat scroll cepat.
- Hormati `prefers-reduced-motion: reduce`: tampilkan balok langsung pada tinggi akhir tanpa animasi tumbuh bertahap.
