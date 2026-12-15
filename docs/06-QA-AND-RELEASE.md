# 06 — QA, Moderasi & Rilis

## Pengujian per perubahan

- Render dilihat, bukan hanya kode dibaca: desktop + mobile,
  Obsidian + Braun.
- Keadaan kosong, loading, error, dan data sangat banyak.
- Spam-klik: navbar, toggle tema, vote, tombol kirim (klik ganda tidak
  membuat laporan/vote dobel).
- Keyboard: semua aksi utama bisa dicapai dan fokus terlihat.
- Kontras AA kedua tema; teks tidak hanya dibedakan warna.
- `prefers-reduced-motion`: versi tenang tetap lengkap.
- Sudut kursor ekstrem pada kartu semi-3D: tidak ada semburan merah.

## Pengujian data & keamanan

- RLS: publik tidak bisa menulis; user tidak bisa mengubah milik orang
  lain; hanya moderator bisa mengubah status/menyembunyikan.
- Vote ganda dari user yang sama ditolak di database, bukan hanya UI.
- Upload foto: tipe salah/terlalu besar ditolak; EXIF lokasi terhapus.
- Statistik: uji silang angka tampil vs query mentah; data seed tidak
  bocor ke statistik publik.
- Secret tidak ada di repo dan tidak terkirim ke browser.

## Moderasi (operasional)

- Aturan komunitas singkat dan jelas: fokus fasilitas publik, tanpa
  menyerang pribadi, tanpa data pribadi orang lain, tanpa spam/iklan.
- Antrean tinjauan harian di awal rilis; target respons moderasi
  disepakati berdua dan ditulis di sini setelah diputuskan.
- Laporan yang disembunyikan tetap tercatat alasannya (audit moderator).
- Sengketa status "selesai": foto bukti adalah penentu; bila diragukan,
  kembalikan ke "ditangani" dengan catatan riwayat.

## Checklist rilis MVP

- [ ] Semua fase roadmap 0–6 checklist-nya hijau
- [ ] Nama final & domain terpasang; metadata share (OG) benar
- [ ] Data seed bersih atau terlabeli; statistik hanya data nyata
- [ ] Halaman aturan komunitas & privasi terbit
- [ ] Backup database terjadwal; cara restore pernah dicoba sekali
- [ ] Uji perangkat nyata: scroll, peta 3D, form lapor di ponsel
- [ ] Rencana hari pertama: siapa memantau moderasi, jam berapa
