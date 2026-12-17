# 05 — Roadmap & Tugas

Kerjakan berurutan, satu fase per sesi kerja dengan agent. Setiap fase
selesai hanya bila checklist-nya terverifikasi di hasil render/berjalan,
bukan sekadar kode tertulis. Tandai checklist langsung di file ini.

Pembagian kerja berdua (saran): satu orang memegang frontend/desain
(fase 1, 4, 5), satu orang backend/data (fase 2, 3, 6), bertemu di
integrasi tiap fase. Sesuaikan dengan kekuatan masing-masing; yang penting
satu fase tidak dikerjakan dua orang di file yang sama tanpa koordinasi.

---

## Fase 0 — Setup proyek

- [x] Konfirmasi stack final (catat di `docs/07`)
- [x] Scaffold Next.js + TypeScript strict, ESLint, Prettier
- [x] Salin `design/tokens.css` ke `src/styles/`, font Archivo + IBM Plex Mono
- [ ] Toggle tema Obsidian/Braun tanpa kedip, lantai background terkunci *(kode siap & lolos build, menunggu verifikasi render browser)*
- [x] `.env.example`, `.gitignore`, README cara menjalankan lokal
- [x] Deploy ke Vercel dari GitHub (status Vercel sukses pada commit produksi `d112c2e`)

Prompt: "Baca AGENTS.md dan docs/. Kerjakan Fase 0 roadmap: scaffold
proyek, token desain, toggle tema, dan buktikan halaman kosong tampil
benar di kedua tema, desktop dan mobile."

## Fase 1 — Kerangka UI & design system *(Dirombak ke Reddit-Civic Modern per `docs/07` 2026-12-16)*

- [x] Shell 3-kolom ala Reddit (Sticky Top Header + Search `/`, Left Sidebar 27 Kab/Kota Jabar + Pin, Right Context Panel + Mini Peta 3D) & Mobile Bottom Bar bersih
- [x] Komponen dasar: kartu post (Kartu/Ringkas), Vote Pill optimistik + rollback, flair/status badge, tombol, input, skeleton shimmer nyata (`loading.tsx`), `SectionErrorBoundary`, offline banner, toast
- [x] Multi-bahasa (`ID`/`EN`) & Pengaturan Akun (`/pengaturan`, siap Login Google OAuth + mode dummy sementara)
- [x] Audit kontras WCAG 2.1 AA Light & Dark terukur (4.70:1–18.47:1) + fokus keyboard `:focus-visible`

## Fase 2 — Database & auth

- [ ] Proyek Supabase; migrasi skema sesuai `docs/03` *(migrasi `0001`–`0004` selesai & teruji lokal; tinggal eksekusi saat `.env.local` Supabase dipasang)*
- [ ] Seed 27 regions + kategori (`docs/04`) *(file SQL `0003` & `seed.sql` selesai, menunggu instance Supabase)*
- [ ] RLS di semua tabel + uji aturan akses (publik/user/moderator) *(kebijakan RLS `0002` + skrip uji `verify_rls.sql` selesai, menunggu instance Supabase)*
- [x] Auth (mode dummy sementara + halaman `/pengaturan` siap Google OAuth Supabase), profil, peran
- [x] Storage foto + kebijakan ukuran/tipe + hapus EXIF + `blurDataUrl` LQIP *(pipeline `/api/upload` + `sharp` teruji otomatis di Vitest)*

## Fase 3 — Feed, laporan, vote, komentar

- [x] Buat laporan (judul, isi, kategori, 27 kab/kota, kecamatan/lokasi kasar, upload foto strip-EXIF, draft autosave, deteksi duplikat cerdas)
- [x] Feed SSR (`/`, `/daerah/[slug]`) dengan sortir Trending/Terbaru/Paling didukung + toggle Kartu/Ringkas + toggle contoh
- [x] Filter kategori/daerah/status + pencarian teks global (`/`)
- [x] Filter jenis pencarian Semua/Laporan/Profil/Wilayah di dropdown desktop+mobile dan halaman hasil `/cari` (profil dari data nyata tanpa email, scope kota aktif membatasi laporan+profil; umpan balik pemilik 17 Desember 2026, verifikasi lokal)
- [x] Detail laporan (`/laporan/[id]`) + nested comment tree (garis ulir + collapse) + milestone tracker + riwayat status + perbandingan Before/After
- [x] Vote penguatan idempoten + optimistic rollback, rate limit server (5 laporan/jam, 15 komentar/jam)
- [x] Keadaan kosong/loading skeleton/error boundary/offline banner di semua halaman
- [x] Perapian kartu di feed/profil, menu akun, dan ringkasan statistik sesuai umpan balik Rafa (render desktop dan mobile, Light/Dark, ID/EN)
- [x] Edit judul dan deskripsi laporan berstatus Baru oleh pemilik, dengan pemeriksaan versi dan paritas aturan store lokal/Supabase (uji browser lokal dan PostgreSQL dengan fixture)
- [x] Halaman notifikasi penuh serta perapian jarak tombol dan tab profil (verifikasi Chrome desktop dan mobile, Light/Dark, ID/EN)
- [x] Terapkan migrasi `0009_edit_report_content.sql` melalui SQL Editor Supabase produksi (17 Desember 2026). Uji perubahan versi dan penolakan suntingan usang dalam transaksi yang di-rollback.
- [x] Notifikasi in-app laporan baru di wilayah yang diikuti (follow tersimpan di server, anti notif-sendiri/duplikat; migrasi `0010_region_follow_notifications.sql` sudah diterapkan dan terverifikasi di Supabase produksi pada 17 Desember 2026) + border kartu diperkuat, kartu bisa diklik penuh, inset profil diselaraskan (umpan balik 17 Desember 2026)

## Fase 4 — Peta tile 3D

- [x] Susunan tile 27 kab/kota Jawa Barat mengikuti geografi kasar (`WestJavaTileMap3D` penuh di `/peta` + Mini Map di Right Sidebar)
- [x] Tinggi balok = laporan aktif; warna = urgensi ternormalisasi (guard `max === min`)
- [x] Readout/tooltip indikator saat hover/tap/fokus; klik membuka feed daerah `/daerah/[slug]`
- [x] Daerah tanpa data: netral + "Belum ada data"
- [x] Daftar peringkat 27 daerah aksesibel keyboard di bawah peta
- [x] Animasi masuk sekali, `prefers-reduced-motion` dihormati, ringan tanpa library 3D berat

## Fase 5 — Statistik

- [x] Ringkasan provinsi; peringkat 27 kab/kota; distribusi 9 kategori; tren 30 hari (`/statistik`)
- [x] Indikator per daerah sesuai `docs/04`, termasuk aturan sampel kecil (`< 5`) & median penyelesaian
- [x] Kalimat kejujuran bias partisipasi; data seed (`is_seed = true`) & `disembunyikan` dikeluarkan otomatis
- [x] Angka terverifikasi lewat uji silang otomatis Vitest (`platform-e2e.test.ts`)

## Fase 6 — Moderasi & keamanan

- [x] Panel moderator (`/admin`): antrean laporan, ubah status + wajib foto bukti selesai
- [x] Sembunyikan laporan & komentar dengan alasan audit wajib; tombol & antrean report konten (`content_reports`)
- [x] Rate limit server + aturan anti-spam dasar + proteksi peran server di `/admin` & API
- [x] Halaman aturan komunitas & privasi bilingual (`/aturan`)

Prompt: "Kerjakan Fase 6: moderasi dan keamanan. Uji skenario spam,
laporan palsu, dan pengguna yang mencoba mengakses panel moderator."

## Fase 6b — Perbaikan adversarial menyeluruh (17 Desember 2026)

- [x] Keamanan: demo produksi opt-in/mati default, Google sandbox ditolak produksi, username reserved, guard PII sebelum terbit, rate limit subject anti-rotasi IP + fail-closed route sensitif
- [x] Integritas laporan: state machine status, bukti selesai terikat transisi, auto-verify tanpa auto-vote penulis + flag terbuka menahan, edit tercatat (editedAt/riwayat) + edit substantif reset dukungan/re-verifikasi, seed/selesai terkunci, net vote lantai 0
- [x] Media: registry kepemilikan upload + TTL/GC, foto laporan tersembunyi tidak publik, bucket privat/signed URL (migrasi `0011`)
- [x] Flag/audit: ambang auto-hide, re-flag setelah dismissed, flag sendiri ditolak, audit append-only, unhide beralasan
- [x] Akun/sesi: preferensi per akun, deteksi logout/kedaluwarsa tab lain, notifikasi anti-basi lintas akun, ganti persona last-writer-wins, avatar/banner fallback
- [x] Search/feed/statistik: token AND tanpa cap 500, totals+pagination, daerah invalid eksplisit, hide-seed sebelum limit, statistik real-only default, seed berlabel
- [x] Validasi payload byte-aktual + error aman tanpa bocoran Supabase, sanitasi bidi/zero-width
- [x] Dump bridge live (2026-12-17) masuk migrasi `0011`; percobaan pertama `0011` gagal 42P13 dan rollback penuh, file diperbaiki drop-by-signature agar aman rerun
- [x] RPC akun website dikanonisasi di `0011`: dump live salah kontrak (`{items}` profil publik + upsert parameter individual tanpa kredensial) diganti list array baris `private.website_accounts` + upsert `(p_secret, p_payload)`; overload lama di-drop
- [x] Percobaan kedua `0011` (2026-12-17) gagal 42883 `name[] = text[]` dan rollback penuh; cast `attname::text` ditambahkan dan audit statis katalog/tipe dilakukan sebelum rerun berikutnya
- [x] Rilis hardening (2026-12-17): migrasi `0011` diterapkan ulang dan berhasil diverifikasi; bucket foto privat; follow wilayah persona Raka/Siti sudah ada
- [x] PR #4 (adversarial QA full hardening) merged ke `main` pada `6dd7be6098a61e43eb3ff919b7ff841fc72efd29`; deployment produksi READY; demo produksi mati/opt-in
- [x] Regresi foto legacy setelah bucket menjadi privat diperbaiki di PR #5, merged ke `main` pada `2e879ce03262804aff87fa01be914535a53ccb47`; deployment produksi READY; homepage kini mengeluarkan URL `/api/media/...`, bukan lagi `object/public`. QA PR #5: 132 test, typecheck, lint, format check, dan build hijau
- [ ] Batasan nyata yang masih tersisa: screenshot visual HP belum diambil; GC objek storage yatim belum ada; store lokal masih single-host; masih ada orphan `claimed` kecil; API CI mengembalikan 403 sehingga status merge diverifikasi lewat `mergeable_state` + preview, bukan dari API CI

## Fase 7 — Rilis MVP

- [ ] Checklist `docs/06-QA-AND-RELEASE.md` hijau semua
- [ ] Data seed dibersihkan/dilabeli; statistik publik hanya data nyata
- [ ] Domain & nama final (keputusan di `docs/07`)
- [ ] Uji di perangkat nyata pemilik sebelum diumumkan *(screenshot visual HP masih menjadi batasan terbuka dari Fase 6b)*

---

## Setelah MVP (jangan dikerjakan sebelum MVP rilis)

Kecamatan di peta, notifikasi, choropleth batas asli, provinsi lain,
integrasi instansi, gamifikasi. Lihat "Di luar lingkup MVP" di PRD.
