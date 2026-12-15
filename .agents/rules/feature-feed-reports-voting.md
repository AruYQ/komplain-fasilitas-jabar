---
trigger: model_decision
description: >-
  Aturan khusus untuk fitur Feed Laporan, Buat Laporan, Detail Laporan, Vote Penguatan,
  Komentar, dan Riwayat Status (Fase 3).
---

# Feature Rule — Feed, Reports, Voting & Comments

Terapkan aturan ini saat mengerjakan `src/features/reports/`, `src/features/votes/`, `src/features/comments/`, serta rute `/`, `/lapor`, `/laporan/[id]`, dan `/daerah/[slug]`.

## 1. Feed Laporan & Hierarki Visual

- **Bukan grid kartu seragam:** Hanya **1 laporan teratas** (hero/featured) yang boleh memakai perlakuan semi-3D ringan (dengan cahaya netral krem `--spot`, tanpa semburan merah di sudut kursor ekstrem). Laporan lainnya tampil sebagai baris/kartu morphism tenang.
- Setiap item feed menampilkan: judul, chip kategori, nama kab/kota (wajib prefiks `Kab.` / `Kota` untuk 6 nama ganda), chip status (tone + label teks), jumlah vote, jumlah komentar, waktu relatif Bahasa Indonesia (`"2 jam lalu"`), dan thumbnail terkompres jika ada foto.
- Data dengan `is_seed = true` wajib menampilkan badge/label **"Contoh"** yang tidak bisa disalahartikan sebagai laporan warga nyata.

## 2. Sortir, Filter & Pencarian

- **3 mode sortir wajib:**
  1. **Trending** — berdasarkan rumus skor urgensi (`docs/04-DATA-AND-STATISTICS.md`):
     `log1p(votes) * 2 + min(age_days, 30) / 10 + (status == 'terverifikasi' ? 1 : 0) + (has_photo ? 0.5 : 0)`.
     Pastikan laporan `selesai` tidak menenggelamkan laporan aktif pada sortir Trending (dipisahkan atau diturunkan prioritasnya secara konsisten).
  2. **Terbaru** — urut `created_at DESC`.
  3. **Paling didukung** — urut jumlah vote tertinggi.
- **Filter wajib:** kategori, kabupaten/kota (sinkron dengan query param dari klik Peta 3D), status, serta pencarian teks sederhana.
- Feed dirender server-side (SSR) untuk kecepatan awal (target LCP `< 2,5 dtk`) dan SEO publik.

## 3. Vote Penguatan ("Saya juga mengalami ini")

- Bentuk tombol vote adalah **disc morphism cekung**; state aktif dibedakan oleh **tone**, bukan perubahan bentuk/geometri.
- Maksimal **1 vote per pengguna per laporan** dan dapat dibatalkan (toggle).
- **Tahan spam-klik:** Terapkan proteksi in-flight lock / optimistic reconciliation sehingga klik cepat berulang tidak membuat angka vote meleset atau macet, dan tetap dijamin idempoten oleh PK database.

## 4. Form Buat Laporan & Privasi

- Field utama: judul, deskripsi, kategori (9 opsi), kabupaten/kota (27 opsi), kecamatan opsional + label lokasi kasar (teks bebas), dan unggah foto (batas jumlah, tipe, dan ukuran; cek keputusan wajib/opsional di `docs/07`).
- **Pengingat privasi wajib tampil jelas di form:** minta pelapor tidak mencantumkan alamat rumah persis/nomor telepon serta menyamarkan wajah dan plat nomor pada foto.
- **Anti double-submit:** Nonaktifkan/kunci tombol kirim saat mutasi berjalan; validasi seluruh field di server.

## 5. Detail Laporan, Komentar & Kejujuran Status

- Tampilkan isi lengkap, foto ukuran penuh, lokasi kasar (daerah/mini tile, bukan titik GPS rumah), daftar komentar, dan linimasa `status_history` lengkap dengan aktor/catatan.
- Bila status laporan adalah `selesai`, tampilkan foto `bukti_selesai` beserta keterangan jujur bahwa status selesai adalah **klaim komunitas/moderator berdasarkan bukti foto, bukan pernyataan resmi instansi pemerintah**.
- Wajib sediakan state **kosong**, **loading**, dan **error** yang informatif di setiap halaman dan daftar.
