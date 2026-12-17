---
name: project-setup-fase-0
description: >-
  Step-by-step runbook for Fase 0 (Project Setup): confirming final stack, scaffolding Next.js
  App Router with TypeScript strict, ESLint, Prettier, importing design/tokens.css, loading
  Archivo and IBM Plex Mono fonts, implementing flash-free Obsidian/Braun theme toggle, and
  preparing Vercel deployment. Use when executing Fase 0.
---

# Fase 0 — Project Setup Runbook

Target checklist: `docs/05-ROADMAP-TASKS.md` (Fase 0 — Setup proyek).

## 1. Konfirmasi Stack Final

1. Konfirmasi dengan pemilik apakah stack rekomendasi (`Next.js App Router + TypeScript strict + CSS Custom Properties + Supabase + Vercel`) dikunci sebagai keputusan final.
2. Catat keputusan final di `docs/07-DECISIONS-OPEN-QUESTIONS.md`.

## 2. Scaffold Next.js + Kualitas Kode

1. Inisialisasi proyek Next.js (App Router, `src/` directory, TypeScript, ESLint) tanpa menimpa dokumen repo (`README.md`, `AGENTS.md`, `GEMINI.md`, `CONTRIBUTING.md`, `docs/`, `design/`, `.agents/`).
2. Pastikan `tsconfig.json` mengaktifkan `"strict": true` dan path alias `@/*` mengarah ke `./src/*`.
3. Pasang dan konfigurasi **Prettier** + integrasi ESLint agar gaya kode konsisten untuk kerja berdua.
4. Siapkan struktur direktori target sesuai `docs/03-ARCHITECTURE.md`:
   - `src/app/`, `src/components/`, `src/features/`, `src/lib/`, `src/styles/`.

## 3. Token Desain & Tipografi

1. Salin `design/tokens.css` ke `src/styles/tokens.css` sebagai basis styling tanpa mengubah nilai token Obsidian/Braun.
2. Buat `src/styles/base.css` (reset ringan, lantai background `html, body { background-color: var(--bg); color: var(--text); }`, fokus keyboard `:focus-visible`, dan dukungan `prefers-reduced-motion`).
3. Muat font **Archivo** dan **IBM Plex Mono** lewat `next/font/google` di `src/app/layout.tsx` dan hubungkan ke `--font-main` dan `--font-mono` sehingga tidak ada FOUT berat.

## 4. Toggle Tema Obsidian / Braun Tanpa Kedip

1. Tambahkan inline bootstrap script ringan di `<head>` (`src/app/layout.tsx`) yang membaca preferensi tema (`localStorage`) dan langsung memasang `document.documentElement.setAttribute('data-theme', theme)` sebelum first paint (default `obsidian`).
2. Set `suppressHydrationWarning` pada elemen `<html>` dan sinkronkan `color-scheme: dark` / `light` agar scrollbar & overscroll tidak pernah berkedip putih.
3. Buat komponen `ThemeToggle` dengan transisi crossfade halus yang aman terhadap spam-klik.
4. Buat halaman awal minimal (showcase verifikasi Fase 0) yang menampilkan permukaan `--surface`, `--well`, teks `--text`/`--secondary`/`--muted`, aksen `--accent`, dan `ThemeToggle`.

## 5. Environment, Dokumentasi & Kesiapan Deploy

1. Buat `.env.example` berisi placeholder nama variabel tanpa nilai nyata (mis. `NEXT_PUBLIC_SUPABASE_URL=`, `NEXT_PUBLIC_SUPABASE_ANON_KEY=`, `SUPABASE_SERVICE_ROLE_KEY=`, `NEXT_PUBLIC_SITE_URL=`).
2. Pastikan `.gitignore` tetap mengabaikan `.env*` dan `.next/`.
3. Perbarui `README.md` dengan instruksi singkat cara instalasi dan menjalankan proyek secara lokal (`npm install`, `cp .env.example .env.local`, `npm run dev`).
4. Verifikasi `npm run lint`, `npx tsc --noEmit`, dan `npm run build` sukses bersih.
5. Jalankan verifikasi visual dengan skill **`ui-render-and-qa-verification`** (Desktop + Mobile, Obsidian + Braun, reload anti-kedip putih, spam-klik toggle tema).
6. Pandu/verifikasi deploy kosong pertama ke Vercel dari GitHub agar pipeline CI/preview PR terbukti berjalan.
