# 07 — Keputusan & Pertanyaan Terbuka

Aturan main: keputusan terkunci hanya berubah dengan persetujuan pemilik
dan dicatat di sini. Pertanyaan terbuka ditanyakan ke pemilik — agent
tidak mengarang jawabannya.

## Keputusan terkunci

| Tanggal | Keputusan | Alasan |
| --- | --- | --- |
| 2026-12-15 | Cakupan awal Jawa Barat saja (27 kab/kota) | Fokus; statistik daerah bermakna sebelum melebar |
| 2026-12-16 | Rombak total ke gaya **Reddit-Civic Modern** (3-kolom desktop + bottom bar mobile, Light & Dark WCAG AA, loading nyata + safety nets), menggantikan gaya `iciclee.cv` morphism + bottom notch | Arahan pemilik agar lebih akrab seperti Reddit, cepat dipindai, responsif, dan optimal menjelang deadline 17 Des 2026 |
| 2026-12-16 | Dukungan ganti bahasa (**Bahasa Indonesia** default + **English**) dan halaman **Pengaturan Akun** (`/pengaturan`) | Arahan pemilik untuk aksesibilitas dan personalisasi pengguna |
| 2026-12-16 | Metode login produksi ditetapkan **Google OAuth (via Supabase)**; tahap pengembangan/demo awal memakai **Dummy Auth + data lokal persisten** | Arahan pemilik agar alur end-to-end berjalan cepat dan siap beralih ke Google OAuth saat kredensial Supabase dipasang |
| 2026-12-16 | Peta = **Peta 3D ekstrusi poligon geografis asli 27 kab/kota Jawa Barat** (TopoJSON batas resmi BPS disederhanakan, 55 KB, ringan tanpa library 3D berat) | Arahan pemilik agar siluet peta langsung mirip peta Jawa Barat sesungguhnya dengan tinggi = laporan aktif dan warna = urgensi |
| 2026-12-15 | Tinggi balok = laporan aktif; warna = urgensi | Indikator utama terbaca tanpa legenda rumit |
| 2026-12-15 | Status "selesai" = klaim komunitas berbukti foto, dinyatakan jujur di UI | Belum ada kerja sama instansi |
| 2026-12-15 | Data contoh wajib dilabeli; daerah kosong = "belum ada data" | Statistik tidak boleh menipu |
| 2026-12-15 | Stack final: Next.js (App Router) + TypeScript strict + CSS Custom Properties (`design/tokens.css`) + Supabase + Vercel | Dikonfirmasi pemilik pada Fase 0; SSR untuk halaman publik/statistik, gratis untuk mulai, satu codebase |
| 2026-12-15 | Pengembangan di Antigravity, repo ini sumber arahnya | Pilihan pemilik |
| 2026-12-15 | Repo private selama pengembangan | Belum rilis; kolaborator ditambah manual |
| 2026-12-17 | Notifikasi laporan baru di wilayah yang diikuti cukup di dalam web (in-app), tanpa email/push | Arahan pemilik menanggapi umpan balik Rafa; wilayah diikuti = follow per akun yang tersimpan di server; pin sidebar adalah preferensi lokal browser yang terpisah (pin bawaan Bandung/Bekasi bukan langganan notifikasi) |
| 2026-12-17 | Pencarian bisa difilter per jenis (Semua/Laporan/Profil/Wilayah); scope Laporan tidak menampilkan profil, dan chip wilayah aktif tetap membatasi laporan+profil ke kota itu | Arahan pemilik agar pencarian masalah tidak tercampur profil orang, dan pencarian di dalam kota tetap spesifik |

## Keputusan kerja (boleh diusulkan berubah, catat bila berubah)

- Data awal menampilkan beberapa laporan contoh berlabel tegas **"Contoh"** (`is_seed = true`) yang otomatis dikeluarkan dari statistik publik dan dapat disembunyikan dengan toggle filter.
- Rumus skor urgensi awal (`docs/04`), dikalibrasi setelah data nyata.
- Kategori awal 9 item (`docs/04`).

## Keputusan kerja adversarial QA 2026-12-17 (dapat diubah pemilik)

- Demo persona di produksi **mati secara default (opt-in)**; persona admin tidak dibuka publik.
- Follow wilayah = langganan server per akun; pin sidebar lokal terpisah dan pin bawaan bukan langganan. Tidak ada backfill pin lama lintas akun; persona demo boleh diisi follow wilayah asalnya agar demo konsisten.
- Laporan seed tidak bisa divote/dikomentari; laporan selesai terkunci vote/komentar; penulis tidak downvote sendiri; skor publik lantai 0; auto-vote penulis tidak menghitung ambang auto-verify.
- Edit substantif setelah dukungan/komentar non-penulis mereset vote dukungan dan memicu re-verifikasi; riwayat edit tersimpan dan penanda “diedit” tampil.
- Ambang auto-hide flag = 3 flag terbuka berbeda; komentar identik maks 2/jam/laporan; kedalaman reply maks 5; TTL upload belum terpakai 24 jam.
- Search menampilkan seed berlabel secara default (statistik tetap real-only); `includeSeed:false` menyembunyikan seed dari search/feed.
- Transisi status moderator mengikuti state machine; reopen/unhide wajib alasan; bukti selesai harus foto baru pada transisi selesai.

- RPC akun website kanonis (2026-12-17): definisi live hasil dump salah kontrak dan tidak dilestarikan; `kfj_list_website_accounts` mengembalikan array baris kredensial `private.website_accounts` hanya untuk pemegang bridge secret, `kfj_website_account_upsert(p_secret, p_payload)` memvalidasi payload, tidak menurunkan role moderator/admin, dan tidak mengubah provider akun yang sudah ada.
- Migrasi `0011` percobaan kedua (2026-12-17) rollback penuh karena 42883 `name[] = text[]` pada pembersihan constraint `content_reports`; perbaikan cast eksplisit `attname::text` dan audit statis tipe katalog wajib sebelum rerun, tanpa mengubah perilaku aplikasi.

## Status rilis hardening 2026-12-17

- Migrasi `0011` akhirnya diterapkan ulang dan berhasil diverifikasi pada 2026-12-17; bucket foto kini privat dan follow wilayah persona Raka/Siti sudah ada. PR #4 merged ke `main` pada `6dd7be6098a61e43eb3ff919b7ff841fc72efd29` dan deployment produksinya READY, dengan demo produksi mati/opt-in.
- Setelah bucket menjadi privat ditemukan regresi foto legacy: URL publik lama masih dikeluarkan homepage. PR #5 memperbaikinya dengan menormalisasi URL legacy menjadi `/api/media/...` (data DB tidak diubah) dan menyajikan objek bucket privat lewat route media setelah pemeriksaan visibilitas; PR #5 merged ke `main` pada `2e879ce03262804aff87fa01be914535a53ccb47`, deployment produksi READY, dan homepage kini mengeluarkan `/api/media/...`, bukan `object/public`. QA PR #5: 132 test, typecheck, lint, format check, dan build hijau.
- Batasan nyata yang masih terbuka, bukan dianggap selesai: screenshot visual HP belum diambil; GC objek storage yatim belum ada; store lokal masih single-host; masih ada orphan `claimed` kecil; API CI mengembalikan 403 sehingga status merge diverifikasi lewat `mergeable_state` + preview, bukan dari API CI.

## Pertanyaan terbuka (perlu keputusan pemilik sebelum rilis produksi)

1. **Nama produk final** — saat ini memakai nama kerja **Komplain Jabar** (kandidat: LaporJabar, WargaJabar, Suara Jabar).
2. **Lapor tanpa akun** — tetap wajib login (Google/dummy), atau boleh anonim dengan moderasi ketat?
3. **Foto wajib atau opsional** pada laporan produksi? *(Saat ini opsional dengan bobot `+0.5` di skor urgensi, wajib foto bukti hanya untuk status `selesai`.)*
4. **Domain produksi** — subdomain Vercel gratis dulu atau beli domain kustom?
5. **Repo dibuka publik** setelah rilis, atau tetap private?
6. **Pembagian peran operasional moderasi** — siapa jaga antrean moderasi setelah tayang?
