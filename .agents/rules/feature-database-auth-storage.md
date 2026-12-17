---
trigger: model_decision
description: >-
  Aturan khusus untuk skema database PostgreSQL/Supabase, migrasi SQL, seed 27 wilayah
  dan 9 kategori, Row Level Security (RLS), autentikasi, dan upload/EXIF storage foto (Fase 2).
---

# Feature Rule — Database, Auth, RLS & Photo Storage

Terapkan aturan ini saat menyentuh `supabase/`, migrasi SQL, seed data, konfigurasi Auth, RLS, atau Storage foto.

## 1. Integritas Model Data (`docs/03-ARCHITECTURE.md`)

- 9 tabel inti: `profiles`, `regions`, `categories`, `reports`, `report_photos`, `votes`, `comments`, `status_history`, `content_reports`.
- **Semua migrasi berversi** di `supabase/migrations/`. Jangan mengandalkan perubahan manual lewat dashboard tanpa file SQL.
- **Tanpa kolom counter manual yang rawan drift:** Jumlah vote, jumlah komentar, dan seluruh metrik statistik dihitung lewat query/view (kecuali terbukti perlu optimasi, dan wajib dijaga via trigger DB).
- **Idempotensi vote di level database:** `votes` wajib memakai primary key gabungan `(report_id, user_id)` sehingga vote ganda ditolak PostgreSQL, bukan hanya UI.
- **Audit moderasi lengkap:** Selain `status_history` untuk `reports`, sertakan kolom audit pada `comments` (`hidden_reason`, `hidden_by`, `hidden_at`) agar alasan penyembunyian komentar selalu tercatat sesuai `docs/06-QA-AND-RELEASE.md`.

## 2. Data Master 27 Wilayah & 9 Kategori (`docs/04-DATA-AND-STATISTICS.md`)

- Seed **27 wilayah Jawa Barat** persis (18 kabupaten + 9 kota) dengan koordinat kasar `(tile_x, tile_y)`.
- **6 nama ganda wajib dibedakan** pada slug (`kab-bandung` vs `kota-bandung`, serta Bekasi, Bogor, Cirebon, Sukabumi, Tasikmalaya) dan menyimpan `type` (`kabupaten` | `kota`) agar UI selalu menampilkan prefiks `Kab.` / `Kota`.
- Seed **9 kategori awal:** `jalan-trotoar`, `lampu-jalan`, `drainase-banjir`, `sampah`, `air-bersih`, `transportasi`, `ruang-publik`, `layanan-publik`, `lainnya`.
- Data contoh laporan di `supabase/seed.sql` wajib menandai `is_seed = true`.

## 3. Keamanan RLS & Auth

- **RLS wajib aktif (`ENABLE ROW LEVEL SECURITY`) di semua tabel tanpa terkecuali.**
- Kebijakan minimal:
  - **Publik (anon):** hanya `SELECT` pada laporan dengan `status != 'disembunyikan'`, komentar dengan `is_hidden = false`, foto laporan terkait, `regions`, `categories`, dan `status_history` laporan publik. **Dilarang menulis apa pun sebagai anon** (kecuali jika pemilik secara eksplisit mengubah Open Question #3 di `docs/07`).
  - **User terautentikasi:** `INSERT`/`UPDATE` terbatas pada data miliknya sendiri (`auth.uid() = author_id` / `user_id`), tidak boleh mengubah `status` moderasi atau `role` pada `profiles`.
  - **Moderator / Admin (`profiles.role IN ('moderator', 'admin')`):** berhak mengubah `reports.status`, menulis `status_history`, mengunggah foto `bukti_selesai`, menyembunyikan laporan/komentar, dan meninjau `content_reports`.
- **Cek keputusan terbuka di `docs/07` sebelum finalisasi Fase 2:** metode login (#2), lapor tanpa akun (#3), foto wajib/opsional (#4), dan dukungan foto susulan dari warga lain.

## 4. Storage Foto & Penghapusan EXIF

- Batasi MIME type (hanya format gambar aman seperti JPEG/PNG/WebP) dan ukuran maksimum file di sisi server & bucket policy.
- **Penghapusan EXIF wajib dilakukan di sisi server** (melalui Route Handler / Server Action sebelum unggah ke Supabase Storage), bukan hanya di browser, agar tidak dapat dilewati oleh klien.
- Hasilkan versi thumbnail terkompres untuk feed; simpan gambar ukuran wajar untuk halaman detail.
- Jangan mengekspose `SUPABASE_SERVICE_ROLE_KEY` ke kode klien (`NEXT_PUBLIC_*` hanya untuk URL & anon key).
