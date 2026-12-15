---
trigger: model_decision
description: >-
  Aturan khusus untuk fitur Moderasi, Panel Admin, Perubahan Status + Bukti Foto Selesai,
  Report Konten, Rate Limit Anti-Spam, dan Halaman Aturan Komunitas/Privasi (Fase 6 & 7).
---

# Feature Rule — Moderasi, Keamanan & Operasional Rilis

Terapkan aturan ini saat mengerjakan panel `/admin`, fitur report konten (`content_reports`), rate limiting, dan halaman aturan komunitas/privasi.

## 1. Kontrol Akses Berlapis (Defense-in-Depth)

- Akses ke halaman `/admin` dan seluruh Server Action / Route Handler moderasi wajib diverifikasi di **server** (`profiles.role IN ('moderator', 'admin')`) **dan** ditegakkan oleh **RLS di PostgreSQL**.
- Pengguna biasa atau publik yang mencoba mengakses `/admin` atau menembak endpoint moderasi langsung wajib ditolak (`403` / redirect aman) tanpa membocorkan data antrean moderasi.

## 2. Alur Perubahan Status & Bukti Selesai

- Siklus resmi: `baru → terverifikasi → ditangani → selesai`, atau `→ disembunyikan` kapan pun oleh moderator.
- **Wajib log `status_history`:** Setiap perubahan status (termasuk penyembunyian atau pembatalan status selesai) harus menuliskan baris baru di `status_history` berisi `from_status`, `to_status`, `actor_id`, dan `note`.
- **Wajib bukti foto untuk status `selesai`:** Moderator tidak boleh mengubah status ke `selesai` tanpa melampirkan minimal 1 foto dengan `kind = 'bukti_selesai'` (EXIF tetap dihapus di server) dan mengisi `resolved_at`.
- **Sengketa status selesai:** Bila bukti diragukan, moderator dapat mengembalikan status dari `selesai` ke `ditangani` (`resolved_at = null`) dengan catatan alasan eksplisit di `status_history`.

## 3. Penyembunyian Konten & Antrean Report

- Penyembunyian laporan (`status = 'disembunyikan'`) dan komentar (`is_hidden = true`) wajib meminta **alasan moderasi** dan menyimpannya untuk jejak audit.
- Sediakan tombol **"Laporkan konten"** yang aman (tahan spam-klik, anti duplikat report dari user sama pada target sama) yang masuk ke tabel `content_reports` (`open → reviewed | dismissed`) di antrean moderator.

## 4. Anti-Spam & Halaman Aturan Komunitas/Privasi

- Terapkan **rate limit di sisi server** untuk pembuatan laporan dan komentar (batas wajar per pengguna per jam) dengan pesan Bahasa Indonesia yang sopan dan jelas ketika batas terlampaui.
- CAPTCHA tidak dipasang di awal MVP kecuali spam nyata muncul (`docs/03`).
- Sediakan halaman **Aturan Komunitas & Privasi** (mis. `/aturan`) dalam Bahasa Indonesia sederhana: fokus fasilitas publik, larangan menyerang pribadi/doxxing/PII, larangan spam/iklan, penjelasan penghapusan EXIF, dan kejujuran status komunitas.
