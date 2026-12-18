# AGENTS.md — Aturan untuk AI Agent

Dokumen ini adalah instruksi utama untuk AI agent apa pun yang mengerjakan
repo ini (Antigravity, dll.). Baca dokumen ini **sebelum** menulis kode.

## Urutan baca wajib

1. `README.md` — gambaran proyek
2. `docs/01-PRD.md` — apa yang dibangun dan batas MVP
3. `docs/02-DESIGN-SYSTEM.md` — gaya visual dan aturan terkunci
4. `docs/03-ARCHITECTURE.md` — stack dan model data
5. `docs/04-DATA-AND-STATISTICS.md` — data daerah, kategori, indikator
6. `docs/05-ROADMAP-TASKS.md` — fase pengerjaan saat ini
7. `docs/07-DECISIONS-OPEN-QUESTIONS.md` — keputusan & hal yang belum diputuskan

## Aturan kerja

- **Satu fase per sesi.** Kerjakan fase aktif di roadmap sampai checklist-nya
  hijau dan terverifikasi, baru lanjut. Jangan melompat ke fase berikutnya
  atau menambah fitur di luar lingkup fase tanpa persetujuan pemilik repo.
- **Keputusan terkunci tidak dinegosiasi ulang diam-diam.** Kalau sebuah
  keputusan di `docs/07` terasa salah, usulkan perubahan beserta alasannya,
  tunggu persetujuan, lalu catat keputusan baru di file yang sama.
- **Pertanyaan terbuka = tanya, jangan mengarang.** Nama produk, metode
  login, dan hal lain di daftar open questions harus ditanyakan ke pemilik,
  bukan diputuskan sendiri.
- **Verifikasi dengan melihat hasil render**, bukan hanya membaca kode:
  desktop + mobile, tema Obsidian + Braun, keadaan kosong, keadaan error.
- **Jangan mengarang data.** Data contoh/seed wajib dilabeli "contoh" di UI
  dan di kode (`is_seed`). Statistik tidak boleh menampilkan angka palsu
  seolah nyata.
- **Bahasa UI: Bahasa Indonesia.** Identifier kode, nama tabel/kolom, dan
  commit message: Bahasa Inggris.
- **Tidak ada secret di repo.** Kunci API dan kredensial hanya lewat
  environment variable (`.env.local`, tidak di-commit). Sediakan
  `.env.example` berisi nama variabel tanpa nilai.
- **Privasi pengguna adalah fitur.** Jangan tampilkan alamat persis, nomor
  telepon, atau data pribadi di UI publik. Foto laporan: ingatkan pengguna
  soal wajah/plat nomor; jangan simpan metadata lokasi EXIF foto.

- **Rilis atas permintaan pemilik.** Ikuti `docs/11-RELEASE-WORKFLOW.md`
  untuk pemeriksaan GitHub, preview Vercel, migrasi Supabase dan deploy
  produksi. Otorisasi deploy dari pemilik berlaku untuk perubahan yang
  diminta pada sesi tersebut.

## Aturan desain terkunci (ringkasan)

Detail lengkap di `docs/02-DESIGN-SYSTEM.md` (diperbarui `2026-12-16` atas keputusan pemilik di `docs/07`):

- Gaya **Reddit-Civic Modern**: layout 3 kolom responsif di desktop (Sticky Top Header + Left Sidebar 27 Kab/Kota Jabar + Center Feed + Right Context Panel) dan Bottom Navigation Bar bersih di mobile.
- Dua tema setara (**Light** default & **Dark**), token dari `design/tokens.css`, 100% lolos kontras WCAG 2.1 AA, tipografi **Poppins** + **IBM Plex Mono** (`tabular-nums`).
- Dukungan ganti bahasa (**Bahasa Indonesia** default + **English**) dan halaman Pengaturan Akun (`/pengaturan`, siap Google OAuth).
- Loading nyata tanpa delay palsu (Suspense + geometry-matched skeleton shimmer (foto: skeleton netral, bukan blur-up), optimistic UI 0ms + rollback aman, draft autosave, ErrorBoundary).
- Scroll native — dilarang membajak wheel/touch; hormati `prefers-reduced-motion`.
- Peta tile 3D khusus 27 kabupaten/kota Jawa Barat, ringan (SVG/Canvas custom), daerah tanpa data tampil netral "belum ada data".

## Definition of done (setiap tugas)

- [ ] Berjalan tanpa error console di desktop dan mobile
- [ ] Kedua tema (Light/Dark) dan ganti bahasa (ID/EN) tampil benar, tanpa kedip
- [ ] Keadaan kosong, loading (skeleton nyata), dan error boundary ditangani
- [ ] Kontras teks lolos WCAG AA di kedua tema
- [ ] Spam-klik pada kontrol utama tidak membuat state macet
- [ ] Checklist fase di `docs/05-ROADMAP-TASKS.md` diperbarui
- [ ] Keputusan baru (jika ada) dicatat di `docs/07-...`
