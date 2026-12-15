# 03 — Arsitektur & Stack

Rekomendasi stack di bawah ini adalah keputusan kerja awal (lihat
`docs/07`): dipilih agar gratis/murah untuk mulai, mudah dikerjakan berdua,
dan tidak mengunci ke vendor secara menyakitkan. Mengganti stack boleh,
asal diusulkan dengan alasan dan dicatat sebagai keputusan baru.

## Stack rekomendasi

| Lapisan | Pilihan | Alasan |
| --- | --- | --- |
| Framework | Next.js (App Router) + TypeScript | SSR untuk halaman publik/statistik (SEO), satu codebase |
| Styling | CSS custom properties dari `design/tokens.css` (+ utility seperlunya) | Design system morphism tidak cocok dipaksa ke tema utility generik |
| Database | PostgreSQL via Supabase | Gratis untuk mulai, relasional cocok untuk vote/komentar/statistik |
| Auth | Supabase Auth | Email/Google; peran user/moderator/admin |
| Storage foto | Supabase Storage | Foto laporan + bukti selesai |
| Keamanan data | Row Level Security (RLS) di semua tabel | Aturan akses ditegakkan di database, bukan hanya UI |
| Peta 3D | Canvas/SVG isometrik custom (tanpa library 3D berat) | Tile map ringan, sesuai anggaran alive-but-light |
| Hosting | Vercel (tier gratis) | Deploy dari GitHub, preview per PR |
| Kualitas | ESLint + Prettier + TypeScript strict | Konsistensi kerja berdua + agent |

Alternatif yang sah bila pemilik memilih lain: Vite + React + Supabase
(lebih sederhana, SEO lebih lemah), atau backend terpisah. Catat pilihan
final di `docs/07` sebelum Fase 0 selesai.

## Struktur proyek (target)

```text
src/
  app/            # rute: / (feed), /peta, /statistik, /lapor,
                  #       /laporan/[id], /daerah/[slug], /admin
  components/     # navbar notch, kartu laporan, vote disc, chip, tooltip
  features/       # reports/, votes/, comments/, stats/, map3d/, auth/
  lib/            # supabase client, query, format tanggal/angka, skor urgensi
  styles/         # tokens.css (dari design/), base, komponen
supabase/
  migrations/     # skema SQL berversi
  seed.sql        # data contoh (dilabeli is_seed = true)
docs/             # dokumen ini — tetap di repo, diperbarui seiring proyek
design/           # tokens.css sumber
```

## Model data (inti)

```text
profiles        id, username, display_name, role (user|moderator|admin),
                created_at
regions         id, slug, name, type (kabupaten|kota), tile_x, tile_y
                -- 27 baris Jawa Barat, lihat docs/04
categories      id, slug, name, icon
reports         id, author_id, region_id, category_id, title, body,
                status (baru|terverifikasi|ditangani|selesai|disembunyikan),
                location_label (kasar, teks bebas), is_seed,
                created_at, updated_at, resolved_at
report_photos   id, report_id, storage_path, kind (awal|bukti_selesai),
                created_at
votes           report_id, user_id, created_at   -- PK gabungan, 1 vote/user
comments        id, report_id, author_id, body, is_hidden, created_at
status_history  id, report_id, from_status, to_status, actor_id, note,
                created_at
content_reports id, reporter_id, target_type, target_id, reason,
                state (open|reviewed|dismissed), created_at
```

Aturan turunan:
- Jumlah vote & komentar dihitung dari tabelnya (atau view), bukan kolom
  counter yang bisa drift — kecuali terbukti perlu demi performa, dan
  itulah pun dengan trigger.
- Statistik adalah query/view atas data nyata; tidak ada tabel statistik
  manual yang diisi tangan.
- `is_seed` membuat data contoh bisa disembunyikan dari statistik publik
  dengan satu flag.

## Keamanan & privasi

- RLS aktif di semua tabel. Publik: baca laporan tidak tersembunyi.
  Tulis: hanya pemiliknya. Moderasi: hanya role moderator/admin.
- Validasi input di server (panjang judul/isi, tipe & ukuran foto).
- Foto: batasi ukuran, kompres, **hapus metadata EXIF** sebelum simpan.
- Rate limit: batas laporan/komentar per pengguna per jam; vote idempoten.
- Anti-spam bertahap: mulai dari rate limit + moderasi manual; captcha
  hanya bila spam nyata muncul.
- Tidak menyimpan data sensitif: tanpa KTP, tanpa alamat persis, tanpa
  nomor telepon di profil publik.
- Secret hanya di environment variable. `.env.example` tanpa nilai nyata.

## Performa

- Halaman feed/statistik di-render server; peta 3D adalah komponen klien
  ringan (canvas/SVG), berhenti menganimasi di luar viewport.
- Gambar laporan memakai thumbnail terkompres di feed, ukuran penuh hanya
  di detail.
- Target: LCP < 2,5 dtk di 4G, tidak ada layout shift dari navbar/peta.
