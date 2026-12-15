---
name: build-report-feed-workflow
description: >-
  Implementation and end-to-end testing runbook for Fase 3: building the report feed with
  Trending/Terbaru/Paling didukung sorting, multi-filter and text search, report creation form,
  report detail page with comments and status history, and idempotent vote disc. Use when executing Fase 3.
---

# Fase 3 — Feed, Laporan, Vote & Komentar Runbook

Target checklist: `docs/05-ROADMAP-TASKS.md` (Fase 3). Patuhi `feature-feed-reports-voting`.

## 1. Utilitas Domain (`src/lib/`)

1. Implementasikan fungsi `calculateUrgencyScore()` persis sesuai `docs/04-DATA-AND-STATISTICS.md` beserta unit test untuk edge case (0 vote, >30 hari, status `terverifikasi`, `has_photo`).
2. Implementasikan formatter Bahasa Indonesia: waktu relatif (`"2 jam lalu"`, `"3 hari lalu"`), format nama wilayah (`Kab. Bandung` / `Kota Bandung`), label status, dan format angka.

## 2. Halaman Feed Utama (`/`) & Filter Daerah (`/daerah/[slug]`)

1. Render daftar laporan via Server Component dengan dukungan URL search params:
   - `sort`: `trending` | `terbaru` | `didukung`
   - `kategori`: slug kategori
   - `daerah`: slug wilayah (siap menerima klik langsung dari Peta 3D di Fase 4)
   - `status`: `baru` | `terverifikasi` | `ditangani` | `selesai`
   - `q`: pencarian teks sederhana (judul & deskripsi)
2. Tampilkan **1 laporan teratas** sebagai kartu featured semi-3D ringan; sisanya sebagai baris/kartu morphism tenang.
3. Tampilkan badge **"Contoh"** yang menonjol pada setiap item `is_seed = true`.
4. Sediakan tampilan kosong (mis. filter tidak menemukan hasil + tombol reset filter), skeleton loading, dan error state yang ramah warga.

## 3. Vote Penguatan (`src/features/votes/`)

1. Sambungkan `VoteDisc` cekung ke mutasi server toggle vote (`INSERT` / `DELETE` pada `votes`).
2. Terapkan **optimistic UI + in-flight mutex** sehingga spam-klik cepat 10× tidak menghasilkan angka menyimpang atau error ganda, dengan rekonsiliasi dari hasil server.
3. Jika pembaca belum login saat menekan vote, tampilkan ajakan login yang halus tanpa kehilangan konteks halaman.

## 4. Form Buat Laporan (`/lapor`)

1. Bangun form morphism (`InputWell`, `SelectWell`, `TextareaWell`) berisi: judul, deskripsi, kategori (9), kab/kota (27 dengan prefiks jelas), kecamatan/lokasi kasar opsional, dan pengunggah foto (terhubung ke endpoint strip-EXIF Fase 2).
2. Tampilkan peringatan privasi jelas: *jangan tulis alamat rumah persis/nomor HP; samarkan wajah dan plat nomor pada foto*.
3. Terapkan validasi server-side + rate limit dasar per pengguna per jam + kunci tombol saat submit untuk mencegah laporan ganda.

## 5. Detail Laporan (`/laporan/[id]`) & Komentar

1. Tampilkan judul, deskripsi, galeri foto ukuran penuh, lokasi kasar (wilayah), tombol vote disc, dan daftar komentar kronologis + form tambah komentar.
2. Tampilkan **riwayat perubahan status** (`status_history`) secara kronologis.
3. Bila status `selesai`, tampilkan foto `bukti_selesai` bersama keterangan jujur bahwa status adalah **klaim komunitas/moderator dengan bukti foto, bukan pengakuan resmi instansi**.

## 6. Verifikasi End-to-End (Wajib)

1. Uji alur utuh: **buat laporan → muncul di feed → filter/cari/sortir → vote & batal vote → tambah komentar → ubah status (via role moderator) → riwayat status & bukti tampil di detail**.
2. Uji spam-klik vote disc dan tombol kirim laporan (tidak terjadi duplikasi di database).
3. Uji state kosong, loading, error, dan jalankan skill **`ui-render-and-qa-verification`** (Desktop + Mobile, Obsidian + Braun).
