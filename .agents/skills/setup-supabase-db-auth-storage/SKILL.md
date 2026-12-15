---
name: setup-supabase-db-auth-storage
description: >-
  Implementation and security-testing runbook for Fase 2: creating versioned Supabase PostgreSQL
  migrations, seeding 27 West Java regions and 9 categories, configuring Row Level Security (RLS),
  Auth, profiles, and server-side EXIF-stripping photo storage. Use when executing Fase 2 or
  modifying database schema, RLS, auth, or image upload pipelines.
---

# Fase 2 — Database, Auth, RLS & Photo Storage Runbook

Target checklist: `docs/05-ROADMAP-TASKS.md` (Fase 2). Patuhi `feature-database-auth-storage`.

## 1. Pra-Cek Keputusan Terbuka (`docs/07`)

Sebelum menulis migrasi final dan auth flow, pastikan keputusan pemilik atas:
- **#2 Metode login** (email+password, Google OAuth, atau magic link).
- **#3 Lapor tanpa akun** (wajib login atau boleh anonim dengan moderasi ketat).
- **#4 Foto wajib atau opsional** (serta apakah warga lain boleh menambah foto susulan).

## 2. Migrasi Skema SQL Berversi (`supabase/migrations/`)

1. Buat enum/check constraint untuk:
   - `user_role`: `user`, `moderator`, `admin`
   - `region_type`: `kabupaten`, `kota`
   - `report_status`: `baru`, `terverifikasi`, `ditangani`, `selesai`, `disembunyikan`
   - `photo_kind`: `awal`, `bukti_selesai` (tambah `susulan` bila disetujui)
   - `content_report_state`: `open`, `reviewed`, `dismissed`
2. Buat 9 tabel inti sesuai `docs/03-ARCHITECTURE.md`:
   - `profiles`, `regions`, `categories`, `reports`, `report_photos`, `votes` (PK gabungan `(report_id, user_id)`), `comments` (sertakan `hidden_reason`, `hidden_by`, `hidden_at`), `status_history`, `content_reports`.
3. Buat trigger sinkronisasi pembuatan baris `profiles` saat user baru mendaftar di `auth.users` (role default `'user'`).
4. Buat index untuk query feed & statistik: `reports(region_id, status, is_seed)`, `reports(category_id)`, `reports(created_at DESC)`, `comments(report_id)`, `status_history(report_id, created_at)`.
5. Buat SQL view/fungsi turunan untuk agregasi jumlah vote, jumlah komentar, dan skor urgensi tanpa kolom counter manual yang rawan drift.

## 3. Seed Master Wilayah, Kategori & Data Contoh

1. Seed **27 kab/kota Jawa Barat** (18 kabupaten + 9 kota) dengan slug unik (`kab-bandung` vs `kota-bandung`, dst. untuk 6 nama ganda) dan koordinat kasar `(tile_x, tile_y)`.
2. Seed **9 kategori awal** persis sesuai `docs/04-DATA-AND-STATISTICS.md`.
3. Sediakan `supabase/seed.sql` berisi laporan contoh berlabel `is_seed = true` untuk pengujian lokal.

## 4. Row Level Security (RLS) di Semua Tabel

1. Aktifkan `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` di ke-9 tabel.
2. Terapkan policy eksplisit:
   - **Publik (anon):** `SELECT` hanya laporan `status != 'disembunyikan'`, komentar `is_hidden = false`, foto & riwayat terkait, `regions`, `categories`. **Tolak semua `INSERT/UPDATE/DELETE`.**
   - **User login:** `INSERT` laporan/komentar/vote/content_report dengan `author_id/user_id = auth.uid()`; `UPDATE` terbatas milik sendiri tanpa bisa menaikkan `role` atau memanipulasi `status` moderasi; `DELETE` vote sendiri.
   - **Moderator/Admin:** helper function `is_moderator()` memeriksa `profiles.role IN ('moderator', 'admin')` untuk ubah status, tulis `status_history`, upload `bukti_selesai`, sembunyikan laporan/komentar, dan kelola `content_reports`.

## 5. Auth & Upload Foto Anti-EXIF

1. Pasang client Supabase SSR (`@supabase/ssr`) untuk Server Components, Route Handlers, dan Client Components; pastikan `SUPABASE_SERVICE_ROLE_KEY` tidak pernah masuk bundle klien.
2. Buat bucket Storage `report-photos` dengan aturan ukuran & tipe file.
3. Buat Route Handler / Server Action upload foto yang:
   - Memvalidasi autentikasi, ukuran maks, dan MIME/magic bytes gambar di server.
   - Memproses gambar dengan `sharp` (auto-orient lalu **menghapus seluruh metadata EXIF/GPS**), menghasilkan versi standar + thumbnail terkompres.
   - Mengunggah hasil bersih ke Supabase Storage dan mengembalikan `storage_path`.

## 6. Verifikasi Keamanan Wajib (Sebelum Menutup Fase 2)

Uji dan catat hasilnya secara eksplisit:
- [ ] Klien anon (tanpa token) ditolak saat mencoba `INSERT`/`UPDATE`/`DELETE` di tabel mana pun.
- [ ] User A ditolak saat mencoba mengubah laporan, profil, atau vote milik User B.
- [ ] User biasa ditolak saat mencoba mengubah `reports.status` ke `selesai`/`disembunyikan` atau mengubah `profiles.role` sendiri.
- [ ] Insert vote kedua untuk `(report_id, user_id)` sama ditolak oleh constraint PK database.
- [ ] Unggah file non-gambar / melebihi batas ukuran ditolak server; unggah foto JPEG ber-GPS EXIF menghasilkan file tersimpan tanpa metadata GPS/EXIF (cek via exiftool/sharp metadata).
