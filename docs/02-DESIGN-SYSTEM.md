# 02 — Design System (Reddit-Civic Modern Jawa Barat)

> Diperbarui `2026-12-16` atas keputusan pemilik (`docs/07-DECISIONS-OPEN-QUESTIONS.md`):
> beralih dari gaya morphism `iciclee.cv` + bottom notch ke arsitektur **Reddit-Civic Modern**
> (layout 3 kolom ala Reddit Shreddit, loading nyata ala YouTube/Instagram/TikTok,
> dan kejujuran data civic FixMyStreet/SeeClickFix/JAKI/Sapawarga).

Token siap pakai: `design/tokens.css` (disalin ke `src/styles/tokens.css`).

## 1. Identitas Visual

Antarmuka forum publik yang tajam, bersih, cepat dipindai, dan nyaman dipakai lama di siang maupun malam hari:
- **Dua tema setara:** **Light** (default, latar `#f5f6f7`, kartu `#ffffff`) dan **Dark** (latar `#0c1013`, kartu `#13191f`), dengan skrip anti-FOUC sebelum *first paint* dan lantai `html`/`body` terkunci.
- **Struktur lewat permukaan & spacing, garis seperlunya:** kartu dipisahkan dari latar oleh perbedaan permukaan halus dan border sangat lembut (`--border-card`); stroke tegas hanya untuk input, fokus, dan pemisah fungsional — bukan dekorasi di setiap permukaan.
- **Aksen bermakna, bukan dekorasi:**
  - `--brand` (Civic Teal tenang `#14665a` / `#57a892`, tanpa neon/glow) untuk aksi civic utama (`+ Lapor`, indikator aktif) — bukan warna status laporan.
  - `--accent` (Signal Orange-Red `#c23514` / `#ff704f`) khusus untuk **Vote aktif ("Saya juga mengalami")**, tingkat urgensi tinggi, dan intensitas panas pada Peta 3D.
  - Warna status laporan satu token per status di semua permukaan (badge `StatusBadge`, legenda, statistik, stepper): `--status-baru` merah, `--status-terverifikasi` amber, `--status-ditangani` biru, `--status-selesai` hijau, `--status-disembunyikan` netral/abu; badge Contoh/seed `--badge-seed` netral yang sama. Masing-masing punya pasangan `-soft` untuk latar badge, kontras teks WCAG AA di kedua tema. Hijau `selesai` **tidak pernah** untuk daerah kosong (`"Belum ada data"` tetap netral).

## 2. Tipografi & Bahasa (Multi-Bahasa)

- **Poppins** (Google Fonts via `next/font`, bobot 400–700, fallback system) untuk seluruh teks UI, judul laporan, dan diskusi warga.
- **IBM Plex Mono** (`font-variant-numeric: tabular-nums`) untuk angka vote, jumlah komentar, metrik statistik, dan timestamp.
- **Multi-Bahasa (`id` default & `en`):** Seluruh teks UI (navigasi, filter, form, peta, statistik, pengaturan, aturan) mendukung pergantian bahasa instan tanpa reload dari header atau `/pengaturan`.

## 3. Tata Letak 3-Kolom Responsif (Reddit Shreddit Pattern)

- **Sticky Top Header (`56px`):** Brand di kiri, **Global Search Bar** di tengah (pintasan keyboard `/`), tombol `+ Lapor`, pemilih bahasa (`ID`/`EN`), toggle tema Light/Dark, dan menu Akun (`/pengaturan` + Dummy Switcher).
- **Desktop (`>= 1200px`):**
  - **Left Sidebar (`256px`):** Navigasi utama (`Beranda`, `Peta 3D`, `Statistik`, `Moderasi`, `Aturan`, `Pengaturan`), daftar **Wilayah Saya (Pin)**, direktori **27 Kab/Kota Jawa Barat** layaknya komunitas, dan filter cepat **9 Kategori**.
  - **Center Feed (`minmax(0, 760px)`):** Sortir (`Trending`, `Terbaru`, `Paling didukung`), filter status, toggle kepadatan (**Kartu** vs **Ringkas**), dan kartu laporan modular dengan **Vote Pill**, tombol komentar, bagikan, dan laporkan konten.
  - **Right Contextual Sidebar (`312px`):** **Mini Peta 3D Jawa Barat interaktif**, ringkasan statistik jujur Jawa Barat (terpisah jelas dari data contoh), dan kartu aturan komunitas ringkas.
- **Mobile (`< 768px`):** Top header ringkas + drawer wilayah/menu + **Bottom Navigation Bar 4-tab bersih** (`Beranda`, `Peta`, `Statistik`, `Lapor`) dengan padding aman `env(safe-area-inset-bottom)`.

## 4. Sistem Loading Nyata & Safety Nets

- **Zero fake loading:** Tidak ada delay buatan. Semua `loading.tsx` dan `<Suspense>` menampilkan **Skeleton Shimmer geometris** persis ukuran kartu/peta/tabel (**CLS = 0**).
- **Skeleton foto:** Foto laporan/avatar/banner yang belum termuat tampil sebagai skeleton shimmer netral sesuai geometri wadahnya, lalu fade-in; bukan blur-up/LQIP (keputusan pemilik 2026-12-18). `blurDataUrl` tetap disimpan backend, tidak ditampilkan sebagai placeholder.
- **Optimistic UI (`0ms` lag) + Rollback Jujur:** Vote Pill, komentar baru, dan pin wilayah merespons instan; bila server gagal, state kembali otomatis + toast error.
- **Resilience:** `error.tsx` per rute, `SectionErrorBoundary` per widget, offline banner, dan **Form Draft Autosave** di `/lapor`.

## 5. Peta Tile 3D Jawa Barat (Khusus 27 Kab/Kota)

- Peta isometrik custom ringan (SVG/Canvas tanpa library 3D berat) yang mencakup tepat **18 kabupaten + 9 kota Jawa Barat**.
- Tinggi balok = jumlah laporan aktif; warna = urgensi ternormalisasi (netral `"Belum ada data"` untuk 0 laporan); hover/tap menampilkan tooltip indikator; klik langsung membuka/memfilter wilayah; daftar peringkat teks aksesibel selalu berdampingan.
- Hormati `prefers-reduced-motion: reduce`, scroll native selalu, dan fokus `:focus-visible` kontras tinggi di kedua tema.
