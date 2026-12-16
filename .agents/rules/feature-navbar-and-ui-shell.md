---
trigger: model_decision
description: >-
  Aturan khusus untuk Shell 3-Kolom ala Reddit, Sticky Top Header + Global Search,
  Left Sidebar 27 Kab/Kota Jabar, Right Context Panel, Mobile Bottom Bar, i18n, dan Pengaturan Akun.
---

# Feature Rule — Reddit-Civic 3-Column Shell, Navigation & Settings

Terapkan aturan ini saat mengerjakan `src/components/nav/`, `src/components/ui/`, `src/app/layout.tsx`, dan `/pengaturan`.

## 1. Struktur Layout 3-Kolom Responsif

- **Sticky Top Header (`56px`):** Brand di kiri, Global Search Bar di tengah (pintasan `/` untuk fokus cari), tombol `+ Lapor`, pemilih bahasa (`ID`/`EN`), toggle tema Light/Dark, dan menu Akun (`/pengaturan` + Dummy Persona Switcher + tombol Google OAuth siap sambung).
- **Left Sidebar (`256px` di desktop, drawer di mobile):**
  - Navigasi utama: `Beranda`, `Peta 3D`, `Statistik`, `Moderasi` (hanya untuk role `moderator`/`admin`), `Aturan & Privasi`, `Pengaturan`.
  - Daftar **Wilayah Saya (Pin)** yang tersimpan di `localStorage`.
  - Direktori **27 Kab/Kota Jawa Barat** (prefiks `Kab.`/`Kota` jelas) + filter **9 Kategori**.
- **Center Column (`minmax(0, 760px)`):** Konten utama yang bersih dengan `loading.tsx` dan `error.tsx`.
- **Right Contextual Sidebar (`312px` di desktop `>= 1200px`):** Mini Peta 3D Jawa Barat interaktif, ringkasan statistik jujur Jawa Barat, dan kartu aturan komunitas ringkas.
- **Mobile (`< 768px`):** Top header ringkas + Bottom Navigation Bar 4-tab bersih (`Beranda`, `Peta`, `Statistik`, `Lapor`) dengan padding aman `env(safe-area-inset-bottom)`.

## 2. Pengaturan Akun (`/pengaturan`) & Multi-Bahasa

- Pengguna dapat mengubah bahasa (`ID`/`EN`), tema (`Light`/`Dark`), kepadatan feed (`Kartu`/`Ringkas`), tampilan data contoh (`is_seed`), dan wilayah pantauan favorit.
- Sediakan kartu **Login Google (OAuth)** yang siap diaktifkan begitu `.env.local` Supabase diisi, berdampingan dengan **Mode Dummy Sementara** untuk menguji peran Warga / Moderator / Pembaca.
