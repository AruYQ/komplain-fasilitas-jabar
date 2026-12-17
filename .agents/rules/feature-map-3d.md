---
trigger: model_decision
description: >-
  Aturan khusus untuk Peta Tile 3D Isometrik KHUSUS 27 kab/kota Jawa Barat (/peta & Mini Map):
  renderer SVG/Canvas ringan, tinggi=aktif, warna=urgensi, netral belum ada data, dan ranking aksesibel.
---

# Feature Rule — Peta Tile 3D Isometrik Jawa Barat (27 Kab/Kota)

Terapkan aturan ini saat mengerjakan `src/features/map3d/` dan `/peta`.

## 1. Cakupan & Renderer Ringan

- **Khusus 27 Kabupaten/Kota Jawa Barat saja** (18 kabupaten + 9 kota) — dilarang menambah provinsi lain atau level kecamatan di MVP.
- Gunakan **SVG isometrik custom ringan** tanpa library 3D berat (tanpa Three.js/Mapbox GL), teradaptasi rapi pada tema **Light** dan **Dark** (`design/tokens.css`).
- Reservasi rasio kontainer sejak awal (**CLS = 0**).

## 2. Pemetaan Data & Kejujuran Visual

- **Tinggi balok** = `active_reports` (`baru`, `terverifikasi`, `ditangani`).
- **Warna merah/oranye (`--accent`)** = skor urgensi laporan aktif ternormalisasi relatif (guard `max === min` agar tanpa `NaN`).
- **Daerah tanpa laporan (`total_reports === 0`):** balok rendah **netral** (`--map-empty-*`) dengan label **"Belum ada data"** — bukan warna hijau.
- Data `is_seed = true` dikeluarkan dari perhitungan peta publik secara default (dengan toggle opsional berlabel **"Sertakan Contoh"** bila pengguna ingin melihat simulasi).

## 3. Interaksi, Mini Map & Aksesibilitas

- Hover/tap mengangkat balok halus dan menampilkan tooltip indikator (nama `Kab.`/`Kota`, total, aktif, penyelesaian sesuai aturan sampel `< 5`, kategori dominan).
- Klik balok membuka/memfilter feed daerah tersebut (`/daerah/[slug]` atau `/?daerah=<slug>`).
- Wajib berdampingan dengan **daftar peringkat teks aksesibel keyboard** dan tersedia versi **Mini Peta 3D** di Right Sidebar Beranda.
- Animasi masuk sekali saja, tanpa rotasi kamera otomatis, hormati `prefers-reduced-motion: reduce`.
