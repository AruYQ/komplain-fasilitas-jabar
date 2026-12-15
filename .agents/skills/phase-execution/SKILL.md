---
name: phase-execution
description: >-
  Standard end-to-end procedure for executing a single roadmap phase (Fase 0 through Fase 7)
  in the Komplain Fasilitas Jawa Barat repository. Use whenever starting, planning, implementing,
  or closing out any roadmap phase or major feature task.
---

# Phase Execution Runbook

Ikuti urutan langkah ini setiap kali mengerjakan satu fase aktif pada `docs/05-ROADMAP-TASKS.md`.

## 1. Pra-Cek Dokumen & Prasyarat

1. Baca fase aktif di `docs/05-ROADMAP-TASKS.md` dan pastikan fase sebelumnya sudah terverifikasi hijau.
2. Cek `docs/07-DECISIONS-OPEN-QUESTIONS.md` untuk memastikan tidak ada pertanyaan terbuka yang memblokir fase ini:
   - **Fase 0:** Konfirmasi stack final.
   - **Fase 1:** Fungsi tombol socket lingkaran kedua pada navbar notch + nama kerja UI.
   - **Fase 2:** Metode login (#2), lapor anonim vs wajib login (#3), foto wajib vs opsional (#4).
   - **Fase 7:** Nama produk final (#1), domain (#5), visibilitas repo (#6).
3. Jika ada pertanyaan pemblokir yang belum diputuskan pemilik, **tanyakan dulu ke pemilik** — dilarang mengarang jawaban.

## 2. Persiapan Branch & Rencana Kerja

1. Pastikan working tree bersih atau buat branch fitur sesuai `CONTRIBUTING.md`:
   - `feat/<nama-fase-atau-fitur>`
   - `fix/<singkat>`
   - `docs/<singkat>`
2. Tunjukkan rencana langkah konkret (daftar file yang akan dibuat/diubah + skenario verifikasi) kepada pengguna sebelum mulai mengubah kode produksi.
3. Muat dan ikuti skill fitur spesifik yang sesuai dengan fase aktif:
   - Fase 0 → `project-setup-fase-0`
   - Fase 1 → `build-design-system-navbar`
   - Fase 2 → `setup-supabase-db-auth-storage`
   - Fase 3 → `build-report-feed-workflow`
   - Fase 4 → `build-3d-tile-map`
   - Fase 5 → `build-statistics-dashboard`
   - Fase 6–7 → `build-moderation-and-safety`

## 3. Implementasi Terkendali

1. Kerjakan hanya lingkup checklist fase aktif — jangan mencuri fitur dari fase berikutnya.
2. Pastikan seluruh teks UI berbahasa Indonesia dan identifier kode/SQL/commit berbahasa Inggris.
3. Pastikan tidak ada secret/kredensial masuk ke kode atau file yang terlacak Git (`.env.example` hanya berisi nama variabel).

## 4. Verifikasi Wajib Sebelum Selesai

1. Jalankan pemeriksaan statis (setelah Fase 0 tersedia):
   - TypeScript typecheck (`npx tsc --noEmit`)
   - Lint (`npm run lint`)
   - Production build (`npm run build`)
2. Jalankan verifikasi render & interaksi nyata menggunakan skill **`ui-render-and-qa-verification`** (untuk seluruh fase yang menyentuh UI).
3. Untuk fase data/backend, jalankan pengujian keamanan (RLS, idempotensi vote, strip EXIF, uji silang angka statistik).

## 5. Penutupan Fase

1. Centang item checklist yang sudah benar-benar terverifikasi di `docs/05-ROADMAP-TASKS.md`.
2. Catat keputusan baru atau perubahan keputusan yang disetujui pemilik di `docs/07-DECISIONS-OPEN-QUESTIONS.md`.
3. Periksa `git status` dan `git diff` untuk memastikan tidak ada file sampah atau `.env` yang ikut berubah.
4. Ringkas hasil verifikasi (desktop + mobile, Obsidian + Braun, empty/error states, dan bukti teknis) kepada pengguna.
