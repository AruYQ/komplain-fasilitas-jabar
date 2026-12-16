---
name: build-design-system-navbar
description: >-
  Implementation and verification runbook for the Reddit-Civic Modern UI shell: 3-column desktop
  layout (sticky header with global search, left 27-region sidebar, right contextual panel),
  mobile bottom bar, Light/Dark anti-FOUC theme toggle, ID/EN language switcher, and account settings.
---

# Reddit-Civic Shell & Design System Runbook

Patuhi `01-general-design-system` dan `feature-navbar-and-ui-shell`.

## 1. Token, Tema Anti-FOUC & Multi-Bahasa

1. Pastikan `src/styles/tokens.css` sinkron dengan `design/tokens.css` (Light & Dark WCAG AA).
2. Muat **Plus Jakarta Sans** dan **IBM Plex Mono** lewat `next/font/google`.
3. Pasang script anti-FOUC sinkron di `<head>` untuk `data-theme` (`light`/`dark`) dan `lang` (`id`/`en`) sebelum *first paint*.

## 2. Shell 3-Kolom & Mobile Bottom Bar

1. `TopHeader`: Brand, Global Search (`/`) dengan navigasi ke `/?q=...`, tombol `+ Lapor`, switcher `ID`/`EN`, toggle Light/Dark, dan Account dropdown/trigger (`/pengaturan` + Dummy Persona Switcher).
2. `LeftSidebar`: Menu utama (`Beranda`, `Peta 3D`, `Statistik`, `Moderasi`, `Aturan`, `Pengaturan`), daftar **Wilayah Saya (Pin)**, direktori 27 kab/kota Jabar, dan 9 kategori.
3. `RightSidebar`: Mini Peta 3D Jawa Barat, ringkasan jujur Jawa Barat, dan aturan komunitas ringkas.
4. `MobileBottomBar`: 4 tab bersih (`Beranda`, `Peta`, `Statistik`, `Lapor`) + mobile drawer untuk 27 wilayah & pengaturan.

## 3. Safety Nets & Verifikasi

1. Sediakan `loading.tsx` skeleton shimmer, `error.tsx`, `SectionErrorBoundary`, dan banner offline.
2. Verifikasi `typecheck`, `lint`, `test`, `build`, dan uji Desktop (`1440px`), Tablet (`960px`), dan Mobile (`390px`) di tema Light & Dark serta bahasa ID & EN.
