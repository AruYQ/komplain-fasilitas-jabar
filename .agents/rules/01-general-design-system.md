---
trigger: always_on
description: >-
  Aturan sistem desain Reddit-Civic Modern Jawa Barat: Light & Dark WCAG AA,
  tipografi Plus Jakarta Sans + IBM Plex Mono, multi-bahasa ID/EN, loading nyata, dan safety nets.
---

# General Rule — Design System & Visual Integrity (Reddit-Civic Modern)

Sumber kebenaran token: `design/tokens.css`. Spesifikasi lengkap: `docs/02-DESIGN-SYSTEM.md`.

## 1. Genre & Identitas Terkunci

- **Reddit-Civic Modern** dengan dua tema setara: **Light** (`data-theme="light"`, default) dan **Dark** (`data-theme="dark"`).
- Gunakan token dari `design/tokens.css` (`--bg`, `--surface`, `--surface-hover`, `--surface-subtle`, `--border`, `--text`, `--secondary`, `--muted`, `--brand`, `--accent`, `--status-progress`, `--status-resolved`, `--skeleton-base`, dll.).
- **Lantai background terkunci:** `html` dan `body` wajib memakai `--bg` dan menerapkan `data-theme` sebelum *first paint* agar tidak pernah berkedip saat load, reload, atau toggle tema.

## 2. Tipografi, Kontras & Multi-Bahasa

- **Plus Jakarta Sans** untuk seluruh teks antarmuka & diskusi warga; **IBM Plex Mono** (`font-variant-numeric: tabular-nums`) untuk angka vote, statistik, dan timestamp.
- **WCAG 2.1 AA terukur (`>= 4.5:1` teks normal, `>= 3:1` ikon/teks besar)** di kedua tema. Status tidak pernah dibedakan warna saja — selalu berpasangan dengan label teks.
- **Multi-bahasa (`id` default, `en`):** Seluruh label UI wajib lewat kamus i18n (`src/lib/i18n.ts`), bukan string hardcoded terpisah.

## 3. Sistem Loading Nyata, Performa & Safety Nets

- **Zero fake loading:** Dilarang menambah delay buatan (`setTimeout` palsu). Gunakan `<Suspense>` + `loading.tsx` dengan **skeleton shimmer geometris** persis ukuran konten (**CLS = 0**).
- **Optimistic UI + Rollback:** Aksi cepat (vote, komentar, pin wilayah) merespons instan dan melakukan rollback jujur + notifikasi bila gagal.
- **Scroll native selalu:** Dilarang membajak wheel/touch. Animasikan hanya `transform` dan `opacity`, hormati `prefers-reduced-motion: reduce`, dan jaga `:focus-visible` tetap tajam di kedua tema.
- **Daerah kosong != hijau:** Wilayah dengan 0 laporan selalu bernuansa netral dengan label *"Belum ada data"*.
