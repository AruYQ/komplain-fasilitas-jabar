---
name: build-moderation-and-safety
description: >-
  Implementation, security-audit, and release-readiness runbook for Fase 6 (Moderation & Safety)
  and Fase 7 (MVP Release): moderator panel, status workflow with completion proof photos,
  content reporting, server rate limits, community/privacy rules page, RLS re-audit, and
  docs/06 release checklist. Use when executing Fase 6 or Fase 7.
---

# Fase 6 & 7 — Moderasi, Keamanan & Rilis MVP Runbook

Target checklist: `docs/05-ROADMAP-TASKS.md` (Fase 6 & 7) dan `docs/06-QA-AND-RELEASE.md`. Patuhi `feature-moderation-and-safety`.

## 1. Panel Moderator (`/admin`)

1. Lindungi rute `/admin` dan seluruh Server Actions / Route Handlers moderasi dengan pengecekan peran server (`profiles.role IN ('moderator', 'admin')`) **ditambah** RLS database.
2. Fitur antrean moderator:
   - **Antrean laporan baru** (`status = 'baru'`) untuk ditinjau.
   - **Ubah status laporan** (`baru → terverifikasi → ditangani → selesai`) dengan input catatan wajib/jelas yang tersimpan di `status_history`.
   - **Wajib unggah foto `bukti_selesai`** (melewati pipeline strip-EXIF server) saat menandai status `selesai` sekaligus mengisi `resolved_at`.
   - **Kembalikan status `selesai` → `ditangani`** jika terjadi sengketa bukti (dengan catatan riwayat).
   - **Sembunyikan laporan** (`status = 'disembunyikan'`) & **sembunyikan komentar** (`is_hidden = true`) dengan alasan moderasi wajib tercatat.
   - **Antrean report konten** (`content_reports`: tandai `reviewed` atau `dismissed`).

## 2. Tombol Report Konten & Rate Limit Anti-Spam

1. Tambahkan tombol **"Laporkan konten"** pada detail laporan dan komentar untuk user login (dengan modal/pilihan alasan singkat, anti spam-klik, dan anti report duplikat terbuka oleh user yang sama).
2. Implementasikan **rate limit di sisi server** untuk pembuatan laporan dan komentar per pengguna per jam dengan pesan Bahasa Indonesia yang jelas saat limit tercapai.

## 3. Halaman Aturan Komunitas & Privasi (`/aturan`)

1. Buat halaman statis berbahasa Indonesia sederhana yang menjelaskan:
   - Fokus platform hanya pada fasilitas publik Jawa Barat.
   - Larangan menyerang pribadi, menyebarkan data pribadi/doxxing, spam, dan iklan.
   - Kebijakan privasi: penghapusan metadata EXIF foto, imbauan samarkan wajah/plat nomor, tidak ada penyimpanan KTP/alamat persis/nomor HP publik.
   - Penjelasan jujur arti status `"selesai"` (klaim komunitas/moderator berbukti foto) dan cara sengketa status.
2. Tautkan halaman ini dari form `/lapor`, footer/drawer, dan dialog report konten.

## 4. Uji Keamanan & Audit Ulang (Fase 6)

Uji dan dokumentasikan bukti hasil untuk setiap skenario:
- [ ] User biasa & tamu anonim yang mengakses `/admin` atau menembak API moderasi langsung ditolak.
- [ ] Perubahan status ke `selesai` tanpa foto bukti ditolak di server.
- [ ] Spam pembuatan laporan/komentar melebihi ambang ditahan oleh rate limit server.
- [ ] Laporan/komentar yang disembunyikan langsung hilang dari feed publik & tidak lagi terhitung di statistik, namun jejak alasannya tersimpan.
- [ ] Jalankan skill **`ui-render-and-qa-verification`** untuk `/admin` dan `/aturan`.

## 5. Persiapan Rilis MVP (Fase 7 — Checklist `docs/06-QA-AND-RELEASE.md`)

1. Pastikan seluruh checklist Fase 0–6 di `docs/05-ROADMAP-TASKS.md` hijau.
2. Pastikan keputusan akhir di `docs/07-DECISIONS-OPEN-QUESTIONS.md` terisi (nama produk final, domain, visibilitas repo).
3. Pasang metadata SEO & Open Graph (OG) menggunakan nama produk & domain final.
4. Pastikan data seed dibersihkan atau terisolasi (`is_seed = true` tidak masuk statistik publik).
5. Verifikasi backup database terjadwal dan uji prosedur restore minimal satu kali.
6. Pastikan pemilik telah menguji langsung di **perangkat nyata** (scroll trackpad/ponsel, peta 3D, form lapor, spam-klik toggle) dan jadwal jaga moderasi hari pertama disepakati.
