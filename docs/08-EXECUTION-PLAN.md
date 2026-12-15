# 08 — Rencana Eksekusi Bertahap (Berbasis Rules & Skills per Fitur)

Dokumen ini adalah rencana eksekusi operasional yang menerjemahkan
`docs/01`–`docs/07` menjadi tahapan pembangunan **per fitur major**, dimulai
dari **Fondasi Agent (Rules & Skills)** sebagai tahap pertama agar setiap
sesi pengembangan tetap konsisten terhadap aturan desain, keamanan, dan
kejujuran data.

> Catatan tata kelola: Dokumen ini **tidak mengubah** keputusan terkunci di
> `docs/07-DECISIONS-OPEN-QUESTIONS.md` maupun checklist resmi di
> `docs/05-ROADMAP-TASKS.md`. Checklist progres fase tetap diperbarui di
> `docs/05-ROADMAP-TASKS.md`.

---

## Alur Tahapan Pembangunan

```mermaid
flowchart TD
    P["Tahap Fondasi (Selesai)\nGeneral & Per-Feature Rules + Skills (.agents/)"] --> F0
    F0["Fase 0: Setup Proyek & Fondasi Tema\nNext.js + TS + tokens.css + Obsidian/Braun"] --> F1
    F1["Fase 1: Design System & Navbar Notch\nKomponen Morphism + Simetri Terukur + 4 Kerangka"] --> F2
    F2["Fase 2: Database, Auth, RLS & Storage Foto\n9 Tabel + 27 Wilayah + 9 Kategori + Strip EXIF"] --> F3
    F3["Fase 3: Fitur Major — Feed, Lapor, Vote & Komentar\nAlur End-to-End + Sortir Urgensi + Filter"] --> F4
    F4["Fase 4: Fitur Major — Peta Tile 3D Isometrik\n27 Balok Jabar + Tooltip + Filter Feed"] --> F5
    F5["Fase 5: Fitur Major — Statistik Daerah Jujur\nQuery Nyata + Aturan Sampel < 5 + Uji Silang SQL"] --> F6
    F6["Fase 6: Fitur Major — Moderasi & Keamanan\nPanel /admin + Bukti Selesai + Rate Limit + /aturan"] --> F7
    F7["Fase 7: QA Perangkat Nyata & Rilis MVP\nChecklist docs/06 + Domain + Backup/Restore"]
```

---

## Pemetaan Fase, Rules, Skills, Prasyarat & Exit Gate

### Tahap Fondasi — General & Per-Feature Rules + Skills (Status: Selesai)

- **Tujuan:** Menanamkan seluruh aturan terkunci (`AGENTS.md`, `docs/01`–`docs/07`, audit kontras `design/tokens.css`, dan antisipasi celah lintas dokumen) ke sistem kustomisasi Antigravity (`.agents/`) sebelum menulis kode aplikasi.
- **Output:**
  - 2 General Rules (`always_on`): `00-general-workflow-and-governance.md`, `01-general-design-system.md`.
  - 6 Per-Feature Rules (`model_decision`): navbar/UI shell, DB/auth/storage, feed/reports/voting, peta 3D, statistik, moderasi/keamanan.
  - 3 General Skills: `phase-execution`, `ui-render-and-qa-verification`, `project-setup-fase-0`.
  - 6 Per-Feature Skills: `build-design-system-navbar`, `setup-supabase-db-auth-storage`, `build-report-feed-workflow`, `build-3d-tile-map`, `build-statistics-dashboard`, `build-moderation-and-safety`.
- **Exit Gate:** Seluruh file valid secara struktur & frontmatter YAML, ukuran per file jauh di bawah batas `24 KB`, dan total rules `always_on` hemat terhadap budget token.

---

### Fase 0 — Setup Proyek & Fondasi Tema

- **Fokus Major:** Kerangka aplikasi berjalan bersih lokal & siap deploy Vercel dengan token desain dan toggle tema anti-kedip.
- **Rules aktif:** `00-general-workflow-and-governance`, `01-general-design-system`, `feature-navbar-and-ui-shell`.
- **Skills:** `phase-execution` → `project-setup-fase-0` → `ui-render-and-qa-verification`.
- **Prasyarat `docs/07`:** Konfirmasi stack final (`Next.js App Router + TypeScript strict + Supabase + Vercel`).
- **Deliverable utama:** `package.json`, `tsconfig.json` (`strict`), ESLint + Prettier, `src/styles/tokens.css` & `base.css`, font `Archivo` + `IBM Plex Mono`, inline script tema anti-FOUC + `ThemeToggle`, `.env.example`, update `README.md`, deploy awal Vercel.
- **Exit Gate:** `tsc`, `lint`, `build` hijau; 0 error console; halaman awal terverifikasi di Desktop + Mobile × Obsidian + Braun tanpa kedip putih.

---

### Fase 1 — Design System & Signature Navbar Notch

- **Fokus Major:** Pustaka komponen morphism hangat dan navbar notch bawah simetris sebagai tulang punggung seluruh halaman.
- **Rules aktif:** General rules + `feature-navbar-and-ui-shell`.
- **Skills:** `phase-execution` → `build-design-system-navbar` → `ui-render-and-qa-verification`.
- **Prasyarat sebelum mulai:** Sepakati fungsi kontrol pada **socket lingkaran ujung kedua** navbar (selain toggle tema) dan nama kerja header.
- **Deliverable utama:** Komponen morphism (`MorphismCard`, `FeaturedReportCard`, `VoteDisc`, `IconWell`, `Chip`, `Button`, `InputWell`, `Tooltip`, `Toast`, `SeedBadge`), Navbar Notch 4 section (`Beranda`, `Peta`, `Statistik`, `Lapor`), Mobile Top Bar + Drawer + Notch Bar, 4 halaman kerangka dengan data statis berlabel `"Contoh"`.
- **Exit Gate:** Pengukuran DOM `getBoundingClientRect()` membuktikan slot label sama lebar (`<= 1px`), notch/lingkaran tepat di tengah label aktif (`<= 1px`), kedua socket ujung lingkaran identik (`0px` selisih), spam-klik 10× mulus, audit kontras WCAG AA lolos di Obsidian & Braun.

---

### Fase 2 — Database, Auth, RLS & Storage Foto

- **Fokus Major:** Lapisan data persisten, otorisasi tingkat baris database, autentikasi pengguna, dan pipeline media bebas EXIF.
- **Rules aktif:** General rules + `feature-database-auth-storage`.
- **Skills:** `phase-execution` → `setup-supabase-db-auth-storage`.
- **Prasyarat `docs/07` (Wajib diputuskan pemilik):**
  - #2 Metode login (email+password, Google, atau magic link).
  - #3 Lapor tanpa akun (wajib login vs anonim bermoderasi ketat).
  - #4 Foto laporan wajib atau opsional (+ apakah foto susulan warga lain masuk MVP).
- **Deliverable utama:** Migrasi SQL berversi (9 tabel + kolom audit komentar + composite PK `votes`), seed 27 kab/kota & 9 kategori + `seed.sql` (`is_seed = true`), RLS di semua 9 tabel, integrasi Auth & `profiles`, endpoint server-side kompresi + thumbnail + hapus EXIF ke Supabase Storage.
- **Exit Gate:** Bukti uji RLS (anon tidak bisa tulis, user A tidak bisa ubah milik user B, user biasa tidak bisa ubah status/role), bukti PK menolak vote ganda, bukti EXIF/GPS terhapus di file tersimpan.

---

### Fase 3 — Fitur Major: Feed, Buat Laporan, Detail, Vote & Komentar

- **Fokus Major:** Alur interaksi warga dari hulu ke hilir (lapor → dikuatkan → didiskusikan → status terlacak).
- **Rules aktif:** General rules + `feature-feed-reports-voting`.
- **Skills:** `phase-execution` → `build-report-feed-workflow` → `ui-render-and-qa-verification`.
- **Deliverable utama:** Feed SSR `/` & `/daerah/[slug]` dengan sortir `Trending` (rumus urgensi `docs/04`) / `Terbaru` / `Paling didukung`, multi-filter (kategori, kab/kota, status) + pencarian teks, form `/lapor` dengan pengingat privasi, halaman `/laporan/[id]` dengan komentar + `status_history` + kejujuran status `selesai`, vote disc idempoten + rate limit dasar.
- **Exit Gate:** Uji end-to-end lengkap berjalan nyata di DB; spam-klik vote & submit tidak membuat duplikasi; empty/loading/error state terverifikasi di Desktop + Mobile × Obsidian + Braun.

---

### Fase 4 — Fitur Major: Peta Tile 3D Isometrik Jawa Barat

- **Fokus Major:** Visualisasi spasial 27 kab/kota Jawa Barat yang ringan, taktil, dan terbaca dalam 5 detik.
- **Rules aktif:** General rules + `feature-map-3d`.
- **Skills:** `phase-execution` → `build-3d-tile-map` → `ui-render-and-qa-verification`.
- **Deliverable utama:** Tata letak 27 tile `(tile_x, tile_y)` terverifikasi visual, renderer Canvas/SVG isometrik custom (tanpa library 3D berat) bernuansa Obsidian/Braun, tinggi = `active_reports`, warna = urgensi ternormalisasi (aman `max == min`), wilayah kosong netral `"belum ada data"`, tooltip hover/tap + klik memfilter feed, daftar peringkat teks aksesibel keyboard, animasi masuk satu kali + `IntersectionObserver` + `prefers-reduced-motion`.
- **Exit Gate:** Daerah terparah terbaca dalam 5 detik; klik balok memfilter feed dengan benar; CLS = 0; ringan di mobile dan lolos uji keyboard & reduced-motion.

---

### Fase 5 — Fitur Major: Halaman Statistik Daerah

- **Fokus Major:** Ringkasan dan peringkat daerah yang 100% akurat terhadap data mentah dan jujur secara statistik.
- **Rules aktif:** General rules + `feature-statistics`.
- **Skills:** `phase-execution` → `build-statistics-dashboard` → `ui-render-and-qa-verification`.
- **Deliverable utama:** SQL views/queries agregasi nyata (`is_seed = false` & `status != 'disembunyikan'`), halaman `/statistik` & ringkasan `/daerah/[slug]`, 6 indikator daerah + distribusi 9 kategori + tren 30 hari, guard sampel kecil (`< 5`) & pembagian nol, kalimat kejujuran bias partisipasi, angka `IBM Plex Mono`.
- **Exit Gate:** Bukti uji silang manual minimal 2–3 angka UI melawan query SQL mentah (cocok 100%, `is_seed` tidak bocor); terverifikasi pada kondisi 0 data nyata, sampel `< 5`, dan data padat.

---

### Fase 6 — Fitur Major: Moderasi, Keamanan & Aturan Komunitas

- **Fokus Major:** Menutup loop verifikasi bukti selesai dan menjaga ruang publik tetap bersih dari spam/doxxing.
- **Rules aktif:** General rules + `feature-moderation-and-safety`.
- **Skills:** `phase-execution` → `build-moderation-and-safety` → `ui-render-and-qa-verification`.
- **Deliverable utama:** Panel `/admin` terlindungi server + RLS, alur ubah status + wajib unggah foto `bukti_selesai` + log `status_history`, hide laporan/komentar dengan catatan alasan audit, tombol & antrean `content_reports`, server rate limit, halaman `/aturan` (aturan komunitas & privasi).
- **Exit Gate:** Uji penetrasi user biasa/anon akses `/admin` dan API moderasi ditolak; ubah status `selesai` tanpa foto bukti ditolak; rate limit menahan spam; audit RLS ulang bersih.

---

### Fase 7 — QA Perangkat Nyata & Rilis MVP

- **Fokus Major:** Finalisasi rilis produksi sesuai `docs/06-QA-AND-RELEASE.md`.
- **Rules aktif:** General rules + `feature-moderation-and-safety`.
- **Skills:** `phase-execution` → `build-moderation-and-safety` → `ui-render-and-qa-verification`.
- **Prasyarat `docs/07`:** #1 Nama produk final, #5 Domain, #6 Visibilitas repo setelah rilis.
- **Exit Gate:** Seluruh checklist `docs/05` (Fase 0–6) dan `docs/06` hijau; OG metadata aktif; data seed bersih/terisolasi; backup & uji restore DB pernah dilakukan; perangkat nyata pemilik telah menguji scroll, peta 3D, dan form lapor; jadwal piket moderasi hari pertama disepakati.

---

## Ringkasan Pembagian Kerja Berdua (Opsional)

Sesuai saran `docs/05-ROADMAP-TASKS.md` dan `CONTRIBUTING.md`:
- **Jalur Frontend / Desain:** Fase 1 (`build-design-system-navbar`), Fase 4 (`build-3d-tile-map`), Fase 5 (`build-statistics-dashboard`).
- **Jalur Backend / Data / Keamanan:** Fase 2 (`setup-supabase-db-auth-storage`), Fase 3 (`build-report-feed-workflow`), Fase 6 (`build-moderation-and-safety`).
- **Sinkronisasi Bersama:** Fase 0 (Setup & Vercel) dan Fase 7 (QA Perangkat Nyata & Rilis).
