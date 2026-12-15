# 07 — Keputusan & Pertanyaan Terbuka

Aturan main: keputusan terkunci hanya berubah dengan persetujuan pemilik
dan dicatat di sini. Pertanyaan terbuka ditanyakan ke pemilik — agent
tidak mengarang jawabannya.

## Keputusan terkunci

| Tanggal | Keputusan | Alasan |
| --- | --- | --- |
| 2026-12-15 | Cakupan awal Jawa Barat saja (27 kab/kota) | Fokus; statistik daerah bermakna sebelum melebar |
| 2026-12-15 | Gaya visual adaptasi iciclee.cv (morphism Obsidian/Braun) | Identitas pemilik; aturan di `docs/02` |
| 2026-12-15 | Peta = tile map isometrik 3D, bukan choropleth batas asli | Ringan, terbaca sekilas, indikator jelas |
| 2026-12-15 | Tinggi balok = laporan aktif; warna = urgensi | Indikator utama terbaca tanpa legenda rumit |
| 2026-12-15 | Status "selesai" = klaim komunitas berbukti foto, dinyatakan jujur di UI | Belum ada kerja sama instansi |
| 2026-12-15 | Data contoh wajib dilabeli; daerah kosong = "belum ada data" | Statistik tidak boleh menipu |
| 2026-12-15 | Pengembangan di Antigravity, repo ini sumber arahnya | Pilihan pemilik |
| 2026-12-15 | Repo private selama pengembangan | Belum rilis; kolaborator ditambah manual |
| 2026-12-15 | Stack final: Next.js (App Router) + TypeScript strict + CSS Custom Properties (`design/tokens.css`) + Supabase + Vercel | Dikonfirmasi pemilik pada Fase 0; SSR untuk halaman publik/statistik, gratis untuk mulai, satu codebase |

## Keputusan kerja (boleh diusulkan berubah, catat bila berubah)

- Login sementara memakai **dummy auth** selama tahap pengembangan awal (atas arahan pemilik) agar pembangunan UI & alur fitur bisa berjalan lebih cepat sebelum integrasi autentikasi produksi.
- Socket lingkaran ujung kedua pada navbar notch diisi tombol **Akun / Login Dummy** (berpasangan simetris dengan toggle tema Obsidian/Braun).
- Rumus skor urgensi awal (`docs/04`), dikalibrasi setelah data nyata.
- Kategori awal 9 item (`docs/04`).

## Pertanyaan terbuka (perlu keputusan pemilik)

1. **Nama produk final** — kandidat arah: LaporJabar, Suara Jabar, atau
   nama yang lebih khas. Nama repo saat ini nama kerja.
2. **Metode login produksi** — email+password, Google, atau magic link? *(Catatan: untuk pengembangan awal disepakati memakai login dummy sementara.)*
3. **Lapor tanpa akun** — boleh anonim dengan moderasi ketat, atau wajib login?
4. **Foto wajib atau opsional** pada laporan?
5. **Domain** — subdomain gratis dulu atau beli domain sejak MVP?
6. **Repo dibuka publik** setelah rilis, atau tetap private?
7. **Pembagian peran berdua** — siapa frontend, siapa backend/moderasi?
8. **Target rilis MVP** — tanggal/bulan yang realistis untuk berdua?
