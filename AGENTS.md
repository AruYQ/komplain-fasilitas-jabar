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

## Aturan desain terkunci (ringkasan)

Detail lengkap di `docs/02-DESIGN-SYSTEM.md`. Yang tidak boleh dilanggar:

- Gaya morphism hangat iciclee.cv: Obsidian/Braun, Archivo + IBM Plex Mono,
  token dari `design/tokens.css`. Jangan mengganti genre visual.
- Tanpa elemen LED, tanpa dekorasi garis/stroke, tanpa progress bar,
  tanpa centang/angka penanda di navbar.
- Aksen merah bata hemat; cahaya kartu netral krem, bukan semburan merah.
- Scroll native — dilarang membajak wheel/touch untuk inertia custom.
- Navbar notch bawah simetris (slot label sama lebar, socket toggle
  lingkaran identik di kedua ujung).
- Hanya 1–2 elemen terpenting yang semi-3D (peta 3D + laporan teratas);
  sisanya baris/kartu morphism tenang. Hindari grid kartu seragam ala template.
- Alive-but-light: animasi transform/opacity, efek berhenti di luar
  viewport, aman di-spam-klik, hormati `prefers-reduced-motion`.

## Definition of done (setiap tugas)

- [ ] Berjalan tanpa error console di desktop dan mobile
- [ ] Kedua tema (Obsidian/Braun) tampil benar, tanpa kedip putih
- [ ] Keadaan kosong, loading, dan error ditangani
- [ ] Kontras teks lolos WCAG AA di kedua tema
- [ ] Spam-klik pada kontrol utama tidak membuat state macet
- [ ] Checklist fase di `docs/05-ROADMAP-TASKS.md` diperbarui
- [ ] Keputusan baru (jika ada) dicatat di `docs/07-...`
