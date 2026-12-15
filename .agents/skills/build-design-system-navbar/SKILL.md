---
name: build-design-system-navbar
description: >-
  Implementation and geometric-verification runbook for Fase 1: building the warm morphism
  component library, signature symmetrical bottom notch navbar, mobile top bar + drawer,
  and 4 skeleton pages with labeled static sample data. Use when working on Fase 1 or
  modifying the navbar/core UI components.
---

# Fase 1 — Design System & Navbar Notch Runbook

Target checklist: `docs/05-ROADMAP-TASKS.md` (Fase 1). Patuhi `feature-navbar-and-ui-shell` dan `01-general-design-system`.

## 1. Pra-Cek Sebelum Coding

1. Pastikan fungsi kontrol pada **socket lingkaran ujung kedua** navbar notch (selain toggle tema) sudah disepakati pemilik agar kedua ujung simetris secara geometris dan bermakna.
2. Pastikan Fase 0 sudah hijau (`src/styles/tokens.css`, Archivo, IBM Plex Mono, anti-FOUC theme toggle).

## 2. Bangun Komponen Dasar Morphism (`src/components/`)

Buat primitives dengan 4 state fisik (`rest`, `hover`, `press`, `focus-visible`) dan zero dekorasi garis/stroke:
1. **Surface & Cards:** `MorphismCard` (tenang, `--raised`), `FeaturedReportCard` (semi-3D ringan dengan spotlight krem `--spot` tanpa semburan merah di sudut kursor ekstrem), `WellBox` (`--inset`).
2. **Interaktif:** `Button` (raised → pressed), `VoteDisc` (disc cekung, aktif berubah tone bukan geometri), `IconWell` (`--icon-well` / `--icon-well-deep` + SVG inline), `InputWell` / `SelectWell` / `TextareaWell`.
3. **Feedback & Metadata:** `Chip` (kategori & status: tone + teks), `Tooltip`, `Toast`, `EmptyState`, `ErrorState`, `SeedBadge` (label eksplisit `"Contoh"`).
4. Cek aturan kontras token: di Obsidian pakai `--accent` untuk teks aksen kecil; di Braun pakai `--secondary` untuk teks/placeholder di atas `--well`.

## 3. Bangun Signature Navbar Notch Bawah

1. Struktur 4 section: **Beranda** (`/`), **Peta** (`/peta`), **Statistik** (`/statistik`), **Lapor** (`/lapor`).
2. Tata letak:
   - Slot label dibuat `grid-template-columns: repeat(4, minmax(0, 1fr))` agar lebar setiap slot **identik**.
   - Notch cekung dan lingkaran ikon aktif bergerak bersama dengan **satu kurva spring/transisi terpadu (~500ms, `--ease-out`)**, squash ringan hanya saat mendarat, dan crossfade ikon di titik tengah.
   - Kedua ujung memuat **socket lingkaran identik** (diameter, `border-radius: 50%`, padding, ring, shadow sama persis — dilarang bentuk kapsul mengelilingi disc bulat).
   - Pakai *fake glass* (`--glass-bg` + sheen), bukan `backdrop-filter` area luas.
3. Implementasikan mobile **top bar gaya Apple + drawer sidebar** (tanpa centang & tanpa angka section) beserta **bottom notch bar** mobile yang sama-sama simetris.

## 4. Halaman Kerangka 4 Section

1. Bangun kerangka rute `/`, `/peta`, `/statistik`, `/lapor` dengan data statis contoh yang jelas berlabel **"Contoh"** (termasuk badge `is_seed`).
2. Pastikan hanya maksimal 1–2 elemen semi-3D (placeholder peta + 1 laporan teratas), sisanya baris/kartu morphism tenang.

## 5. Verifikasi Geometris & Visual (Wajib)

1. **Bukti pengukuran simetri navbar via DOM (`getBoundingClientRect()`):**
   - Ukur lebar ke-4 slot label → selisih antar-slot harus `<= 1px`.
   - Ukur pusat X lingkaran ikon/notch vs pusat X label aktif untuk setiap tab → selisih `<= 1px`.
   - Ukur `width`, `height`, `borderRadius`, dan bounding box kedua socket ujung → identik (`selisih === 0px`, `width === height`).
2. Jalankan uji lengkap dengan skill **`ui-render-and-qa-verification`**:
   - Desktop + Mobile × Obsidian + Braun.
   - Spam-klik 10× cepat pada tab navbar dan toggle tema.
   - Uji sudut kursor ekstrem pada kartu hero semi-3D (zero semburan merah).
   - Audit kontras AA dan navigasi keyboard.
