# Komplain Fasilitas Jawa Barat

**Yang viral, sulit diabaikan.**

Platform terbuka untuk melaporkan fasilitas publik yang rusak atau bermasalah
di 27 kabupaten/kota Jawa Barat — jalan berlubang, lampu jalan mati, trotoar
rusak, drainase tersumbat, dan sejenisnya — lengkap dengan foto bukti, lokasi,
dan dukungan warga lain.

🌐 **Live:** https://komplain-fasilitas-jabar.vercel.app

![Peta Jawa Barat](public/images/jabar-auth-map.webp)

## Masalah

Fasilitas publik yang rusak sering dibiarkan terlalu lama, bukan selalu karena
tidak ada yang peduli, tetapi karena masalahnya tidak terlihat. Keluhan warga
di media sosial tenggelam dalam hitungan jam, tercecer di banyak tempat, dan
sulit ditemukan lagi. Akibatnya, masalah yang sama dilaporkan berulang-ulang
tanpa pernah terkumpul menjadi gambaran yang jelas.

## Solusi

Komplain Fasilitas Jawa Barat mengumpulkan laporan warga dalam satu tempat
terbuka yang bisa dicari, didukung, dan dibagikan:

- Setiap laporan punya halaman sendiri dengan foto bukti, wilayah, kategori,
  dan cerita kondisinya.
- Warga lain bisa memberi **dukungan** — makin banyak dukungan, makin menonjol
  laporan itu di depan publik.
- Setiap kabupaten/kota punya halaman wilayahnya sendiri, dan warga bisa
  **mengikuti wilayah** untuk menerima notifikasi laporan baru di sana.
- **Peta interaktif** dan **statistik terbuka** menunjukkan pola: kategori apa
  yang paling sering dilaporkan dan wilayah mana yang suaranya paling keras.

### Jujur soal tujuan

Platform ini **tidak menjanjikan** setiap laporan akan ditindaklanjuti atau
diperbaiki oleh pihak berwenang. Tujuannya adalah visibilitas: membuat masalah
fasilitas publik terlihat, terkumpul, dan sulit diabaikan. Laporan yang rapi,
berbukti foto, dan didukung banyak warga lebih dipercaya — dan lebih layak
dibagikan. **Lapor, dukung, bagikan.**

## Fitur

- **Feed laporan** 27 kabupaten/kota Jawa Barat dengan status laporan
  (baru, terverifikasi, ditangani, selesai) dan label data contoh yang jelas.
- **Buat laporan** dengan foto (hingga 3 foto, carousel geser), wilayah,
  kecamatan, kategori, dan deskripsi. Pemilik bisa mengedit laporan termasuk
  fotonya.
- **Pencarian dengan filter** — semua, laporan saja, profil saja, atau wilayah
  saja — plus filter per daerah.
- **Dukungan (vote) dan komentar** berjenjang pada setiap laporan.
- **Ikuti wilayah + notifikasi in-app** saat ada laporan baru di wilayah yang
  diikuti.
- **Peta 3D interaktif** 27 kabupaten/kota dan **halaman statistik** per
  wilayah dan kategori.
- **Profil publik** warga, halaman wilayah, rating wilayah, dan aturan
  komunitas.
- **Akun** dengan email + OTP dan Google OAuth; domain email dipilih lewat
  picker terkunci (Gmail, Outlook, Microsoft, atau organisasi) untuk mencegah
  salah ketik.
- **Moderasi berbasis role** — Warga, Moderator, Admin. Moderator dapat
  menyembunyikan laporan/komentar dengan alasan wajib; semua tindakan tercatat
  di audit log. Admin mengelola role dari panel admin.
- **Keamanan & privasi**: foto laporan disajikan lewat bucket privat, metadata
  EXIF dibuang, guard data pribadi (NIK/nomor telepon) pada laporan dan
  komentar, rate limit, dan validasi payload di server.
- **Dua tema** (terang/gelap) dan **dua bahasa** (Bahasa Indonesia/English),
  responsif desktop dan mobile, skeleton loading yang jujur, dan menghormati
  `prefers-reduced-motion`.

## Tech Stack

| Bagian | Teknologi |
| --- | --- |
| Framework | Next.js 16 (App Router) + React 19 + TypeScript |
| Styling | CSS Modules + design tokens, font Poppins + IBM Plex Mono |
| Database & Auth | Supabase (Postgres, RLS, RPC bridge, Storage privat) |
| Email OTP | Resend |
| Hosting | Vercel |
| Pengujian | Vitest (170+ test), ESLint, Prettier |

Aplikasi juga memiliki penyimpanan lokal terisolasi sebagai fallback untuk
pengembangan dan pengujian tanpa menyentuh data produksi.

## Menjalankan Secara Lokal

Prasyarat: Node.js 20+ dan npm.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Buka `http://localhost:3000`.

Isi `.env.local` sesuai `.env.example` (nama variabel saja, tanpa nilai di
repo). Tanpa konfigurasi Supabase, aplikasi berjalan dengan penyimpanan lokal
untuk pengembangan. **Jangan pernah men-commit `.env.local`.**

Perintah kualitas kode:

```bash
npm test
npm run typecheck
npm run lint
npm run format:check
npm run build
```

## Struktur Proyek

```text
src/
  app/            Route App Router (feed, laporan, daerah, peta, statistik,
                  cari, masuk/daftar, notifikasi, admin, API routes)
  components/     Komponen bersama (navigasi, UI, skeleton, toast)
  features/       Fitur per domain (reports, search, regions, map3d, stats,
                  auth, profile, moderation, settings, rules)
  lib/            Logika bersama (auth, i18n, keamanan, Supabase, test)
  styles/         Design tokens dan gaya dasar
supabase/
  migrations/     Migrasi SQL berurutan (skema, RLS, RPC, moderasi, role)
  seed.sql        Data awal wilayah dan kategori
docs/             PRD, design system, arsitektur, data & statistik,
                  roadmap, QA, keputusan, dan workflow rilis
public/           Aset publik (gambar contoh berlabel, peta)
```

## Dokumen

| File | Isi |
| --- | --- |
| `docs/01-PRD.md` | Kebutuhan produk, lingkup MVP, user stories |
| `docs/02-DESIGN-SYSTEM.md` | Gaya visual dan aturan desain |
| `docs/03-ARCHITECTURE.md` | Stack, struktur proyek, model data, keamanan |
| `docs/04-DATA-AND-STATISTICS.md` | 27 kab/kota, kategori, indikator & rumus statistik |
| `docs/05-ROADMAP-TASKS.md` | Tahapan pengerjaan dan checklist |
| `docs/06-QA-AND-RELEASE.md` | Pengujian, moderasi, checklist rilis |
| `docs/07-DECISIONS-OPEN-QUESTIONS.md` | Keputusan terkunci & pertanyaan terbuka |
| `docs/11-RELEASE-WORKFLOW.md` | Workflow branch, preview, migrasi, dan deploy |
| `AGENTS.md` | Aturan main untuk AI agent — baca pertama |
| `CONTRIBUTING.md` | Cara kerja: branch, PR, commit |

## Prinsip

- **Statistik harus jujur.** Data contoh dilabeli contoh, daerah tanpa laporan
  ditandai "belum ada data", bukan dianggap bagus. Tidak ada angka palsu.
- **Privasi pengguna adalah fitur.** Data pribadi tidak ditampilkan di UI
  publik, foto dibersihkan dari metadata lokasi.
- **Moderasi sejak awal.** Aturan komunitas, flag, dan audit log menjaga
  laporan tetap kredibel dan layak dibagikan.
- **Cakupan fokus.** Jawa Barat saja (27 kabupaten/kota) agar datanya dalam,
  bukan melebar tipis.

---

Komplain Fasilitas Jawa Barat — laporan warga yang terlihat, terkumpul, dan
sulit diabaikan. **Lapor, dukung, bagikan.**
