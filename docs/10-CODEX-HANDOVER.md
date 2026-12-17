# 10 — Dokumen Handover untuk GPT Codex (Antigravity IDE)

Dokumen ini disiapkan agar **GPT Codex** (maupun AI agent lain di Antigravity IDE) dapat langsung melanjutkan pengembangan **Komplain Fasilitas Jawa Barat (`Komplain Jabar`)** dengan konteks penuh, tanpa melanggar aturan produk, arsitektur, keamanan, maupun batas Free Tier.

---

## 1. Ringkasan Status Proyek & Infrastruktur

| Komponen | Nilai / Status Terverifikasi |
| --- | --- |
| **Produk** | Platform forum komplain fasilitas publik **Jawa Barat (27 kab/kota)** — gaya **Reddit-Civic Modern** (`Light` default & `Dark`, Bahasa Indonesia default & `EN`). |
| **Repo GitHub** | `https://github.com/AruYQ/komplain-fasilitas-jabar.git` (branch utama: `main`, commit terakhir sebelum dokumen ini: `9ed74fd`) |
| **Produksi Vercel** | `https://komplain-fasilitas-jabar.vercel.app` (Project ID: `prj_RkJDMNvApADoDcDvacwaxZUN4a8i`, region: `sin1`, Vercel Hobby / Free Tier) |
| **Database & Auth** | Supabase (`thadybwawsemdfnoddai`, Free Tier). Migrasi `supabase/migrations/0001` s.d. `0008` sudah diterapkan ke database live. |
| **Runtime Stack** | Next.js `16.5.1` (App Router + Turbopack + `src/proxy.ts`), React `19.3.1`, TypeScript `5.9.3` strict, CSS Modules + `design/tokens.css`, `sharp`, Vitest `5.1.2`. |

---

## 2. Urutan Baca Wajib Sebelum Mengubah Kode

Codex harus membaca dokumen berikut secara ringkas sebelum menyentuh kode:

1. `AGENTS.md` — aturan kerja, definisi selesai (DoD), privasi, dan konvensi bahasa.
2. `docs/01-PRD.md` — ruang lingkup MVP & fitur yang dilarang ditambah tanpa izin pemilik.
3. `docs/02-DESIGN-SYSTEM.md` & `design/tokens.css` — aturan visual Reddit-Civic Modern, tema Light/Dark anti-FOUC, kontras WCAG AA, skeleton nyata.
4. `docs/03-ARCHITECTURE.md` & `docs/04-DATA-AND-STATISTICS.md` — skema data, 27 wilayah, 9 kategori, rumus urgensi, dan aturan kejujuran statistik.
5. `docs/07-DECISIONS-OPEN-QUESTIONS.md` — keputusan terkunci dan daftar pertanyaan terbuka untuk pemilik.
6. `.agents/rules/*.md` — aturan per fitur (database/auth, feed/komentar, peta 3D, moderasi, shell 3-kolom, statistik).

---

## 3. Peta Arsitektur & File Penting

### A. Dual-Mode Repository (`Supabase` + `Local Fallback`)
- `src/features/reports/repository.ts`: Titik masuk utama semua operasi laporan, vote, komentar, notifikasi, moderasi, profil publik, rating wilayah, pencarian, dan statistik. Otomatis memilih `supabase-store.ts` jika kredensial Supabase lengkap, atau fallback ke `local-store.ts` (penting untuk pengembangan lokal & unit test Vitest).
- **Aturan penting:** Setiap perubahan tipe atau fitur data di `src/features/reports/types.ts` **wajib** disinkronkan di **keduanya**: `supabase-store.ts` dan `local-store.ts`.

### B. Autentikasi, Sesi, & RBAC
- `src/lib/auth-session.ts`: Pembacaan & penandatanganan cookie sesi HttpOnly HMAC-SHA256 (`AUTH_SESSION_SECRET`), serta sinkronisasi `avatarUrl` & `bannerUrl`.
- `src/lib/auth-users-store.ts`: Penyimpanan akun website/Google, registrasi OTP, verifikasi OTP, update profil (`updateWebsiteUserProfile`), serta `getWebsiteUsersAvatarMap()`.
- `src/lib/dummy-auth.ts`: Sinkronisasi state klien (`useDummyUser`, `ClientAuthUser`), tidak ada hak istimewa demo di API saat demo dimatikan.
- `src/lib/security/admin-bootstrap.ts` & `src/lib/security/rbac.ts`: Promosi Admin otomatis via `ADMIN_BOOTSTRAP_EMAILS` dan kontrol hak akses ketat (`user`, `moderator`, `admin`).
- `src/proxy.ts`: Proteksi route tingkat Next.js 16 (pengganti `middleware.ts` — **jangan** membuat `src/middleware.ts` baru).

### C. Media, Cropper, & Keamanan Upload
- `src/components/ui/ImageCropModal.tsx`: Modal pemotong gambar berbasis `<canvas>` HTML5 tanpa dependensi eksternal (pan + zoom, rasio `1:1` lingkaran untuk avatar dan `3.2:1` persegi panjang untuk banner).
- `src/app/api/upload/route.ts` & `src/lib/media/exif-sanitizer.ts`: Validasi tipe MIME/magic-bytes, rate limit upload, resize + konversi ke WebP dengan `sharp`, dan penghapusan seluruh metadata EXIF/GPS (`kind`: `'awal' | 'susulan' | 'bukti_selesai' | 'avatar' | 'banner'`).
- `src/app/api/media/[...path]/route.ts`: Serving aman media lokal/bucket tanpa path traversal.

### D. Keamanan & Anti-Spam
- `src/lib/security/input-sanitizer.ts`: Sanitasi teks polos, validasi URL media (`isAllowedReportMediaUrl`), preset & validasi banner (`isAllowedBannerValue`), validasi segmen path.
- `src/lib/security/request-guard.ts`: Rate limiter terdistribusi dua lapis (L1 memori per-instance + L2 Supabase RPC `kfj_check_rate_limit`) untuk mencegah spam & DDoS burst.
- `src/lib/security/otp-mailer.ts`: Pengiriman OTP 6-digit lewat Resend API (`RESEND_API_KEY` + `OTP_FROM_EMAIL`) dengan fallback simulasi lokal jika belum dikonfigurasi.

### E. Fitur UI Utama & Perubahan Terbaru (Commit `9ed74fd`)
- **Shell & Navigasi:** `src/components/nav/TopHeader.tsx` (kartu profil di popover dapat diklik langsung ke `/u/[username]`), `MobileBottomBar.tsx` (tab ke-5 mengarah ke `/u/[username]` saat login atau `/masuk` saat guest), `LeftSidebar.tsx` (27 kab/kota Jabar + pin wilayah), `RightSidebar.tsx` (aturan laporan daerah, recently viewed, mini peta 3D, statistik ringkas), `NotificationBell.tsx` (anti-spam cooldown & caps).
- **Feed & Detail Laporan:** `FeedView.tsx` (filter dropdown tunggal), `ReportPostCard.tsx` (PFP penulis di kartu feed, tombol `Lihat detail`), `ReportDetailView.tsx` (utility bar `< Kembali` & `⋯` terpisah agar metadata kabupaten & penulis rata kiri sejajar judul, PFP di header penulis & seluruh komentar/balasan berjenjang, komparasi foto sebelum/sesudah + lightbox).
- **Profil Publik & Editor:** `src/features/profile/UserProfileView.tsx` — banner lebih tinggi (`124px` desktop / `88px` mobile), editor inline untuk Nama Tampilan, Kab/Kota, Crop Foto Profil (`1:1`), dan Crop Banner (`3.2:1`) atau 6 preset warna (`preset:default|teal|terracotta|forest|indigo|slate`).
- **Peta 3D & Statistik:** `src/features/map3d/WestJavaTileMap3D.tsx` & `src/features/stats/StatsPageView.tsx`.
- **Auth & Legal:** `src/features/auth/AuthPageView.tsx` (split layout dengan ilustrasi peta Jabar, single OTP countdown, modal S&K/Privasi in-place tanpa melempar keluar halaman auth).

---

## 4. Environment Variables (`.env.example` / Vercel)

Jangan pernah membaca, men-commit, atau mencetak nilai `.env.local`. Nama variabel yang digunakan proyek (lihat `.env.example`):

- `NEXT_PUBLIC_SITE_URL` — URL publik (mis. `https://komplain-fasilitas-jabar.vercel.app`)
- `AUTH_SESSION_SECRET` — secret HMAC-SHA256 sesi HttpOnly (server-only, min. 32 karakter)
- `RESEND_API_KEY`, `OTP_FROM_EMAIL` — pengiriman email OTP asli via Resend (server-only; pada Free Tier tanpa custom domain Resend hanya mengirim ke email pemilik akun Resend, jika kosong akan memakai simulasi UI)
- `NEXT_PUBLIC_DISABLE_DEMO_PERSONAS` — `'true'` di produksi publik untuk menyembunyikan tombol akun demo
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` — kredensial publik Supabase
- `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BRIDGE_SECRET` — kunci server-only (**wajib** tanpa prefix `NEXT_PUBLIC_`)
- `NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED` — `'true'` jika provider Google di Supabase Dashboard sudah aktif
- `ADMIN_BOOTSTRAP_EMAILS` — daftar email pemilik (dipisah koma) untuk promosi Admin otomatis saat login/register

---

## 5. Aturan Teknis & Jebakan Khusus di Repo Ini

1. **ESLint React 19 (`react-hooks/set-state-in-effect` aktif):** Jangan memanggil `setState(...)` secara sinkron di dalam body `useEffect`. Gunakan derived state, event handler, atau remount inner component dengan `key` (contohnya pada `ImageCropModal.tsx`).
2. **TypeScript `noUncheckedIndexedAccess` aktif:** Akses `styles[className]` atau `array[idx]` bertipe `... | undefined`. Selalu tangani dengan `?? ''` atau guard eksplisit.
3. **Migrasi SQL Supabase (`supabase/migrations/`):** Gunakan literal `'...'` (bukan `$$`) pada body fungsi PL/pgSQL bila ingin kompatibel di seluruh runner/MCP, dan pastikan setiap perubahan schema tetap menjaga RLS ketat.
4. **Zero Fake Loading & Kejujuran Data:** Jangan pakai `setTimeout` palsu untuk loading. Data contoh (`is_seed = true`) harus dilabeli `"Contoh"` dan dikeluarkan dari statistik publik default. Wilayah 0 laporan selalu netral `"Belum ada data"`.
5. **Bahasa:** UI memakai **Bahasa Indonesia** (serta kamus `en` di `src/lib/i18n.ts` / toggle `useI18n()`); identifier kode, tabel/kolom SQL, dan commit message memakai **Bahasa Inggris**.
6. **Pertanyaan Terbuka Pemilik (`docs/07`):** Jangan putuskan sepihak hal-hal seperti nama produk final, wajib/opsional foto di produksi, domain kustom, atau publikasi repo — tanyakan pemilik terlebih dahulu.

---

## 6. Verifikasi Wajib Sebelum Commit & Deploy

Jalankan seluruh rangkaian berikut dan pastikan keluar dengan kode `0`:

```bash
npm run format && npm run test && npm run typecheck && npm run lint && npm run format:check && npm run build
```

Saat ini seluruh 7 file tes (35 test Vitest), `tsc --noEmit`, `eslint .`, `prettier --check .`, dan `next build` telah terverifikasi lulus.

---

## 7. Prompt Starter Siap Tempel untuk GPT Codex

Salin dan tempel prompt di bawah ini saat memulai sesi baru di ekstensi **GPT Codex**:

```text
Kamu adalah engineering agent yang melanjutkan proyek "Komplain Fasilitas Jawa Barat" di repo ini.
Baca berurutan:
1. AGENTS.md
2. docs/10-CODEX-HANDOVER.md
3. docs/07-DECISIONS-OPEN-QUESTIONS.md

Patuhi seluruh aturan terkunci:
- Stack: Next.js 16 (src/proxy.ts), React 19, TypeScript strict, CSS Modules + design/tokens.css, Supabase (dual-mode dengan local-store.ts), 100% Free Tier.
- Jangan mengubah keputusan terkunci di docs/07 atau membaca/menulis secret ke repo.
- Setiap perubahan schema/data harus sinkron di supabase-store.ts dan local-store.ts serta lolos:
  npm run format && npm run test && npm run typecheck && npm run lint && npm run format:check && npm run build

Ringkas pemahamanmu singkat, lalu kerjakan permintaan berikutnya dari saya:
[TULIS TUGAS / FITUR YANG DIINGINKAN DI SINI]
```
