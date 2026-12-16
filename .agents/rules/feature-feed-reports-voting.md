---
trigger: model_decision
description: >-
  Aturan khusus untuk fitur Feed ala Reddit, Buat Laporan (Draft Autosave + Cek Duplikat),
  Detail Laporan (Nested Comment Tree + Before/After Proof), Vote Pill Optimistic, dan Riwayat Status.
---

# Feature Rule — Feed, Reports, Voting & Nested Comments

Terapkan aturan ini saat mengerjakan `src/features/reports/`, `src/app/page.tsx`, `/daerah/[slug]`, `/lapor`, dan `/laporan/[id]`.

## 1. Feed ala Reddit & Kejujuran Data

- Sediakan toggle kepadatan **Kartu** vs **Ringkas**, 3 mode sortir (**Trending/Urgensi**, **Terbaru**, **Paling didukung**), filter status (`Semua`, `Aktif`, `Terverifikasi`, `Ditangani`, `Selesai`), filter kategori & wilayah, serta pencarian teks.
- Pada sortir **Trending**, laporan aktif (`baru`, `terverifikasi`, `ditangani`) diprioritaskan di atas laporan `selesai`.
- Data `is_seed = true` wajib menampilkan badge **"Contoh"** / **"Example"** secara jelas dan dapat disembunyikan lewat filter.

## 2. Vote Pill Optimistic & Tahan Spam-Klik

- Tombol vote bergaya **Vote Pill** ala Reddit (`▲ N · Kuatkan`): update optimistik 0ms dengan mutex anti spam-klik dan rollback jujur + toast error bila server menolak.
- Idempoten 1 vote per user per laporan (bisa dibatalkan).

## 3. Form Buat Laporan (`/lapor`) & Safety Nets

- **Draft Autosave (`localStorage`)** dengan banner pemulihan draft agar ketikan warga tidak hilang saat refresh/putus sinyal.
- **Smart Duplicate Check:** deteksi otomatis laporan aktif pada wilayah & kategori sama dan tawarkan tombol *"Kuatkan laporan serupa"*.
- Upload foto melewati `/api/upload` (validasi magic bytes, maks 5 MB, strip EXIF/GPS, hasilkan `thumb` + `blurDataUrl`) dengan peringatan privasi wajah/plat nomor/anti-PII.
- Anti double-submit + validasi & rate limit di server.

## 4. Detail Laporan (`/laporan/[id]`), Nested Comments & Before/After

- Tampilkan foto progressive blur-up, lokasi kasar (wilayah), milestone tracker 4 tahap + log `status_history` kronologis.
- Untuk status `selesai`, tampilkan perbandingan **Foto Awal vs Bukti Selesai** + pernyataan jujur bahwa status adalah **klaim komunitas/moderator berbukti foto, bukan pernyataan resmi instansi**.
- **Nested Comment Tree:** dukung balasan (`parent_id`), garis thread vertikal yang bisa diklik untuk *collapse/expand*, optimistic post, dan tombol **"Laporkan konten"**.
