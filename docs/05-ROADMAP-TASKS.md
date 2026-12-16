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
- [ ] Deploy kosong ke Vercel dari GitHub (pipeline terbukti jalan)

Prompt: "Baca AGENTS.md dan docs/. Kerjakan Fase 0 roadmap: scaffold
proyek, token desain, toggle tema, dan buktikan halaman kosong tampil
benar di kedua tema, desktop dan mobile."

## Fase 1 — Kerangka UI & design system

- [ ] Navbar notch bawah simetris (Beranda/Peta/Statistik/Lapor),
      socket toggle lingkaran identik, spring terpadu, spam-klik aman *(implementasi selesai & lolos build, menunggu pengukuran DOM + verifikasi render browser)*
- [ ] Komponen dasar: kartu morphism, baris laporan, vote disc cekung,
      chip kategori/status, tombol, input well, tooltip, toast *(implementasi selesai, menunggu verifikasi render browser)*
- [ ] Halaman kerangka 4 section dengan data contoh statis (dilabeli contoh) *(rute `/`, `/peta`, `/statistik`, `/lapor` ter-build, menunggu verifikasi render browser)*
- [ ] Mobile: top bar + drawer, notch bottom bar simetris *(implementasi selesai, menunggu verifikasi mobile browser)*
- [ ] Audit kontras AA kedua tema; fokus keyboard terlihat *(token & focus-visible terpasang, menunggu verifikasi render browser)*

Prompt: "Kerjakan Fase 1: bangun design system dan navbar notch sesuai
docs/02. Tunjukkan render desktop+mobile kedua tema dan buktikan simetri
navbar dengan pengukuran, bukan perkiraan."

## Fase 2 — Database & auth

- [ ] Proyek Supabase; migrasi skema sesuai `docs/03` *(file SQL `0001_initial_schema.sql` selesai & teruji lokal, menunggu koneksi proyek Supabase via `.env.local`)*
- [ ] Seed 27 regions + kategori (`docs/04`) *(file SQL `0003_seed_regions_categories.sql` & `seed.sql` selesai, menunggu eksekusi ke instance Supabase)*
- [ ] RLS di semua tabel + uji aturan akses (publik/user/moderator) *(kebijakan RLS di `0002_rls_and_storage.sql` + skrip uji `supabase/tests/verify_rls.sql` selesai, menunggu uji di DB Supabase hidup)*
- [x] Auth (mode dummy sementara sesuai arahan pemilik & `docs/07`), profil, peran *(sinkronisasi cookie + `localStorage` + `getServerSession` + client SSR Supabase siap)*
- [x] Storage foto + kebijakan ukuran/tipe + hapus EXIF *(pipeline `/api/upload` + `sharp` strip EXIF/GPS + validasi magic bytes teruji 8/8 di Vitest; policy bucket di `0002_rls_and_storage.sql`)*

Prompt: "Kerjakan Fase 2: skema database, RLS, auth, dan seed wilayah.
Uji bahwa pengguna biasa tidak bisa mengubah laporan orang lain dan
publik tidak bisa menulis apa pun."

## Fase 3 — Feed, laporan, vote, komentar

- [ ] Buat laporan (judul, isi, kategori, daerah, foto)
- [ ] Feed dengan sortir Trending/Terbaru/Paling didukung
- [ ] Filter kategori/daerah/status + pencarian teks
- [ ] Detail laporan + komentar + riwayat status
- [ ] Vote penguatan idempoten, rate limit dasar
- [ ] Keadaan kosong/loading/error di semua halaman

Prompt: "Kerjakan Fase 3: alur laporan ujung ke ujung. Verifikasi lapor →
vote → komentar → ubah status berjalan, termasuk keadaan kosong dan error."

## Fase 4 — Peta tile 3D

- [ ] Susunan tile 27 kab/kota mengikuti geografi kasar (verifikasi visual)
- [ ] Tinggi balok = laporan aktif; warna = urgensi (`docs/04`)
- [ ] Tooltip indikator saat hover/tap; klik memfilter feed
- [ ] Daerah tanpa data: netral + "belum ada data"
- [ ] Daftar peringkat teks di samping peta (aksesibilitas)
- [ ] Animasi masuk sekali, reduced-motion dihormati, ringan di mobile

Prompt: "Kerjakan Fase 4: peta tile 3D sesuai docs/02 dan docs/04.
Buktikan daerah terparah terbaca dalam 5 detik dan klik balok memfilter
feed dengan benar."

## Fase 5 — Statistik

- [ ] Ringkasan provinsi; peringkat kab/kota; distribusi kategori; tren 30 hari
- [ ] Indikator per daerah sesuai `docs/04`, termasuk aturan sampel kecil
- [ ] Kalimat kejujuran bias partisipasi; data seed dikeluarkan
- [ ] Angka cocok dengan query data mentah (uji silang manual)

Prompt: "Kerjakan Fase 5: halaman statistik. Setiap angka harus bisa
dilacak ke query-nya; tunjukkan uji silang satu-dua angka terhadap data mentah."

## Fase 6 — Moderasi & keamanan

- [ ] Panel moderator: antrean laporan baru, ubah status + foto bukti selesai
- [ ] Sembunyikan/hapus laporan & komentar; tombol report konten
- [ ] Rate limit + aturan anti-spam dasar; audit RLS ulang
- [ ] Halaman aturan komunitas & privasi (bahasa sederhana)

Prompt: "Kerjakan Fase 6: moderasi dan keamanan. Uji skenario spam,
laporan palsu, dan pengguna yang mencoba mengakses panel moderator."

## Fase 7 — Rilis MVP

- [ ] Checklist `docs/06-QA-AND-RELEASE.md` hijau semua
- [ ] Data seed dibersihkan/dilabeli; statistik publik hanya data nyata
- [ ] Domain & nama final (keputusan di `docs/07`)
- [ ] Uji di perangkat nyata pemilik sebelum diumumkan

---

## Setelah MVP (jangan dikerjakan sebelum MVP rilis)

Kecamatan di peta, notifikasi, choropleth batas asli, provinsi lain,
integrasi instansi, gamifikasi. Lihat "Di luar lingkup MVP" di PRD.
