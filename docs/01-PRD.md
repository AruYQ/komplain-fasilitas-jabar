# 01 — PRD (Product Requirements)

## Masalah

Fasilitas publik yang rusak (jalan berlubang, lampu jalan mati, drainase
tersumbat, sampah menumpuk, dll.) tersebar di banyak daerah. Warga tidak
punya satu tempat yang terlihat publik untuk melapor, menguatkan laporan
tetangganya, dan melihat apakah masalah di daerahnya benar-benar selesai.
Akibatnya keluhan tercecer di media sosial dan tidak terukur.

## Produk

Platform web komplain fasilitas publik, cakupan awal **Jawa Barat**
(27 kabupaten/kota), dengan tiga pilar:

1. **Feed laporan ala Reddit** — postingan laporan, voting penguatan,
   komentar, sortir dan filter.
2. **Peta 3D daerah** — tile map isometrik per kabupaten/kota; tinggi dan
   warna balok menunjukkan indikator laporan daerah itu; klik balok
   memfilter feed.
3. **Statistik daerah** — indikator per kab/kota dan per kategori yang
   jujur dan mudah dibaca.

Loop inti: **lapor → dikuatkan warga → naik peringkat → status terlacak →
selesai dengan bukti → statistik terbentuk.**

## Pengguna

- **Warga pelapor**: membuat laporan dengan foto, lokasi daerah, kategori.
- **Warga pendukung**: memberi vote "saya juga mengalami ini", berkomentar,
  menambahkan bukti/foto susulan.
- **Pembaca/pemerhati**: melihat peta dan statistik tanpa akun.
- **Moderator** (pemilik + teman): meninjau laporan, menghapus spam,
  mengubah status, menandai laporan selesai dengan bukti.

Catatan kejujuran status: tanpa kerja sama instansi pemerintah, status
"selesai" adalah klaim komunitas/moderator dengan bukti foto sesudah,
bukan pengakuan resmi instansi. UI harus menyatakannya apa adanya.

## Lingkup MVP (wajib ada)

### Feed & laporan
- Daftar laporan: judul, kategori, kab/kota, status, jumlah vote, jumlah
  komentar, waktu relatif ("2 jam lalu").
- Sortir: Trending (skor urgensi), Terbaru, Paling didukung.
- Filter: kategori, kabupaten/kota, status. Pencarian teks sederhana.
- Detail laporan: isi, foto, peta lokasi kasar (daerah, bukan titik persis
  rumah pelapor), komentar, riwayat perubahan status.
- Buat laporan: judul, deskripsi, kategori, kab/kota (+ kecamatan opsional),
  foto (maks. beberapa), lokasi kasar opsional.
- Vote penguatan satu kali per pengguna per laporan (bisa dibatalkan).
- Komentar pada laporan.

### Peta 3D
- Tile map isometrik 27 kab/kota Jawa Barat (posisi mengikuti geografi kasar).
- Tinggi balok = jumlah laporan aktif; intensitas warna = urgensi.
- Hover/tap: tooltip indikator daerah (total, belum selesai, % selesai,
  kategori dominan). Klik: filter feed ke daerah itu.
- Daerah tanpa data tampil netral dengan label "belum ada data".

### Statistik
- Ringkasan provinsi: total laporan, aktif, selesai, % selesai.
- Peringkat kab/kota (terbanyak laporan aktif, % selesai tertinggi/terendah).
- Distribusi per kategori.
- Tren laporan 30 hari terakhir.
- Semua angka berasal dari data nyata; data seed dilabeli contoh dan
  bisa dimatikan dari statistik publik.

### Akun & moderasi dasar
- Login untuk melapor/vote/komentar (metode: lihat open questions).
- Peran: user, moderator, admin.
- Moderator: ubah status, sembunyikan/hapus laporan & komentar, tandai spam.
- Laporan pengguna atas konten bermasalah (report) — minimal tombol + antrean
  moderator. (Boleh masuk fase setelah MVP bila waktu sempit, catat di roadmap.)

## Di luar lingkup MVP (fase berikutnya)

- Cakupan provinsi lain; level kecamatan di peta.
- Peta batas wilayah asli (choropleth GeoJSON diekstrusi).
- Notifikasi (email/push), aplikasi mobile native.
- Integrasi instansi pemerintah / API LAPOR! (SP4N).
- Gamifikasi (poin, badge), reputasi pengguna.
- Verifikasi identitas resmi (KTP dll.) — jangan pernah simpan data seperti itu.

## User stories utama

1. Sebagai warga, saya melaporkan jalan berlubang di daerah saya dengan foto
   agar terlihat publik dan bisa didukung tetangga.
2. Sebagai warga, saya menguatkan laporan yang sama dengan masalah saya
   tanpa membuat laporan duplikat.
3. Sebagai pembaca, saya membuka peta 3D dan langsung tahu daerah mana yang
   paling banyak masalah aktifnya.
4. Sebagai pembaca, saya melihat statistik: kategori apa yang paling sering
   dilaporkan dan berapa persen yang selesai.
5. Sebagai moderator, saya mengubah status laporan menjadi selesai dengan
   foto bukti agar loop-nya tertutup dan statistiknya jujur.

## Kriteria keberhasilan MVP

- Alur lapor → vote → komentar → status selesai berjalan ujung ke ujung.
- Peta 3D terbaca dalam 5 detik oleh pengguna baru (daerah terparah terlihat).
- Statistik cocok dengan data mentah (tidak ada angka karangan).
- Tampilan terasa seperti keluarga iciclee.cv, bukan template generik.
- Ringan di ponsel kelas menengah: scroll native, tanpa jank yang terasa.
