# Komplain Fasilitas Jawa Barat

> Nama kerja (working title) — nama final belum diputuskan. Lihat
> `docs/07-DECISIONS-OPEN-QUESTIONS.md`.

Platform komplain fasilitas publik untuk wilayah **Jawa Barat**: warga
melaporkan fasilitas yang rusak/bermasalah, warga lain menguatkan laporan
itu, statusnya terlacak sampai selesai, dan semuanya terangkum menjadi
statistik per daerah dengan tampilan peta 3D.

Bayangkan Reddit, tapi setiap postingan adalah laporan fasilitas nyata di
daerah tertentu, voting berarti "saya juga mengalami ini", dan halaman
statistiknya menunjukkan daerah mana yang paling banyak bermasalah dan
seberapa cepat masalahnya selesai.

## Status

**Fase 0 (Setup proyek)** — kerangka Next.js App Router + TypeScript strict + token desain Obsidian/Braun siap dijalankan lokal. Pengembangan berjalan bertahap mengikuti `docs/05-ROADMAP-TASKS.md` dan `docs/08-EXECUTION-PLAN.md`.

## Menjalankan Secara Lokal

Prasyarat: Node.js 20+ dan npm.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Buka `http://localhost:3000`.

Perintah kualitas kode:

```bash
npm run typecheck
npm run lint
npm run format:check
npm run build
```

> Catatan: Jangan pernah men-commit `.env.local` ke Git. Untuk deploy ke Vercel, hubungkan repo GitHub ini ke proyek Vercel dengan preset Next.js (environment variable bisa ditambahkan mulai Fase 2 saat Supabase aktif).

## Dokumen

| File | Isi |
| --- | --- |
| `AGENTS.md` | Aturan main untuk AI agent (Antigravity dll.) — baca pertama |
| `GEMINI.md` | Pintu masuk khusus Antigravity |
| `docs/01-PRD.md` | Kebutuhan produk, lingkup MVP, user stories |
| `docs/02-DESIGN-SYSTEM.md` | Gaya visual (adaptasi iciclee.cv) + aturan terkunci |
| `docs/03-ARCHITECTURE.md` | Stack, struktur proyek, model data, keamanan |
| `docs/04-DATA-AND-STATISTICS.md` | 27 kab/kota, kategori, indikator & rumus statistik |
| `docs/05-ROADMAP-TASKS.md` | Tahapan pengerjaan + checklist + prompt per fase |
| `docs/06-QA-AND-RELEASE.md` | Pengujian, moderasi, checklist rilis |
| `docs/07-DECISIONS-OPEN-QUESTIONS.md` | Keputusan terkunci & pertanyaan terbuka |
| `design/tokens.css` | Token warna/shadow siap pakai (Obsidian & Braun) |
| `CONTRIBUTING.md` | Cara kerja berdua: branch, PR, commit |

## Mulai di Antigravity

1. Clone repo ini, buka foldernya di Antigravity.
2. Minta agent membaca `AGENTS.md` lalu `docs/01-PRD.md` s.d.
   `docs/05-ROADMAP-TASKS.md`.
3. Kerjakan **Fase 0** di roadmap dulu (setup proyek), satu fase per sesi.
   Prompt siap pakai untuk tiap fase ada di `docs/05-ROADMAP-TASKS.md`.

## Prinsip singkat

- Cakupan awal: Jawa Barat saja (27 kabupaten/kota). Jangan melebar dulu.
- Statistik harus jujur: data contoh dilabeli contoh, daerah tanpa laporan
  ditandai "belum ada data", bukan dianggap bagus.
- Tampilan mengikuti gaya iciclee.cv (morphism hangat, navbar notch,
  alive-but-light). Aturan lengkapnya di `docs/02-DESIGN-SYSTEM.md`.
- Privasi & moderasi dipikirkan sejak awal, bukan tambalan belakangan.
