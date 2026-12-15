# 02 — Design System (Adaptasi Gaya iciclee.cv)

Gaya visual proyek ini adalah adaptasi identitas portofolio pemilik,
https://iciclee.cv. Ini bukan tema generik yang boleh diganti: morphism
hangat adalah temanya, tugas implementasi adalah menjaga esensinya sambil
menyesuaikan komponen untuk produk komplain.

Token siap pakai: `design/tokens.css` (Obsidian + Braun). Mulai dari sana;
jangan mengarang palet baru.

## Identitas dalam satu kalimat

Morphism taktil di atas arang hangat (Obsidian) / abu hangat (Braun), teks
krem, satu aksen merah bata yang hemat, permukaan terasa ditekan atau
terangkat seperti material fisik, gerakan hidup tapi tidak pernah berat.

## Aturan terkunci

- **Morphism adalah tema itu sendiri.** Jangan pivot ke genre lain
  (SaaS generik, brutalist, glassmorphism template).
- **Tanpa elemen LED. Tanpa dekorasi garis/stroke.** Kedalaman dari shadow
  dan sheen, bukan outline.
- **Tanpa progress bar** sebagai dekorasi chrome.
- **Tanpa centang dan tanpa nomor section** di navbar/drawer/bar mobile.
  State dibaca dari tone dan ketebalan label.
- **Aksen adalah bumbu, bukan siraman.** Merah bata hanya di tempat kecil
  yang disengaja (state aktif, penanda urgensi). Cahaya kartu netral krem
  (`--spot`); jangan biarkan aksen membanjiri kartu di sudut kursor mana pun.
- **Efek kursor membuat konten bereaksi; tidak mengganti kursor** dan tidak
  menjadi lingkaran warna besar yang mengikuti pointer.
- **Scroll native selalu.** Dilarang membajak wheel/touch, inertia custom,
  skew/blur kontainer besar.
- **Fake glass** untuk panel besar (gradien sheen + fill translusen),
  bukan `backdrop-filter` area luas.

## Warna & tipografi

- Obsidian: bg `#16171a`, surface `#1d1e23`, well `#141519`, teks krem
  `#ece9e4`, aksen `#e87385` / kuat `#d95768`.
- Braun: bg `#d7d4cd`, surface `#dedbd4`, well `#cfccc4`, teks `#24221f`,
  aksen `#a62b3a`. Kedua tema selalu berpasangan; toggle crossfade tanpa
  kedip; lantai background terkunci agar overscroll tidak menampilkan
  putih di tema gelap (atau sebaliknya).
- Tipografi: **Archivo** untuk semua teks manusia; **IBM Plex Mono** hanya
  untuk label kecil dan data/angka statistik. Tanpa eyebrow ALL-CAPS
  ber-tracking di atas setiap heading.
- Kontras diukur, bukan dikira: teks aksen kecil dan teks muted lolos
  WCAG AA di kedua tema.

## Permukaan & komponen

- **Raised** = shadow ganda `--raised`. **Inset/well** = `--inset`.
  **Pressed** = `--pressed`, terasa lebih dalam. Hover mengangkat sedikit,
  tekan menenggelamkan. Setiap permukaan interaktif punya state
  rest/hover/press/focus yang terasa fisik.
- **Ikon duduk di well cekung** (`--icon-well`): tenggelam ke permukaan,
  terangkat saat hover, lebih dalam saat diklik (`--icon-well-deep`).
  Ikon SVG inline, ukuran pas dengan well-nya.
- **Hierarki lewat material:** hanya 1–2 elemen terpenting yang semi-3D —
  di produk ini: **peta tile 3D** dan **laporan teratas**. Feed laporan
  adalah baris/kartu morphism tenang, bukan grid kartu seragam.
- Tombol vote adalah disc morphism cekung: vote aktif berbeda tone,
  bukan berbeda geometri.
- Chip kategori/status: kapsul morphism kecil; status dibedakan tone +
  label teks (jangan hanya mengandalkan warna).

## Navbar (tanda tangan)

- Bar bawah melayang membulat, morphism glass, **notch cekung** di tepi
  atas, **lingkaran besar berisi ikon section aktif** duduk melayang di notch.
- Section produk ini: **Beranda / Peta / Statistik / Lapor**.
- **Simetris sempurna, diukur bukan dikira:** slot label sama lebar,
  notch/lingkaran berhenti tepat di tengah label aktif, toggle tema (dan
  suara bila ada) di **socket lingkaran identik** di kedua ujung — ukuran,
  radius, padding, ring, shadow sama di semua state dan tema.
  (Socket kapsul mengelilingi disc bulat adalah bug persis yang pernah
  ditolak pemilik.)
- Satu spring terpadu (~0,5 dtk, keluarga `--ease-out`) menggerakkan notch,
  lingkaran, ikon, label sebagai satu kesatuan; squash hanya saat mendarat;
  ikon crossfade di tengah jalan; spam-klik mengarah ulang dari posisi saat ini.
- Mobile: top bar gaya Apple + drawer sidebar, **plus** bahasa notch bottom
  bar yang sama (slot sama lebar, simetris).

## Peta tile 3D

- Balok isometrik per kab/kota adalah elemen semi-3D utama: material sama
  dengan kartu (sheen netral, shadow lembut), bukan gaya 3D game yang asing.
- Tinggi = laporan aktif; intensitas merah bata = urgensi (lihat rumus di
  `docs/04`). Daerah tanpa data: balok rendah netral, label "belum ada data".
- Hover/tap mengangkat balok sedikit + tooltip indikator; klik memfilter feed.
- Animasi masuk: balok tumbuh bergiliran halus, sekali saja, hormati
  `prefers-reduced-motion`. Tidak ada rotasi kamera otomatis yang mengganggu.
- Alternatif aksesibel: daftar peringkat daerah dalam teks selalu tersedia
  di samping/bawah peta (peta bukan satu-satunya jalan ke data).

## Gerakan & anggaran performa

- Hidup saat diam, bukan hanya hover: gerak ambient terkendali atau detail
  reaktif-scroll, masing-masing dianggarkan biaya repaint/blur/main-thread.
- Hanya transform/opacity untuk bagian bergerak. Efek berhenti di luar
  viewport dan saat scroll cepat; lanjut tanpa lompatan.
- `prefers-reduced-motion` dan perangkat hover-none mendapat versi tenang
  yang lengkap. Fokus keyboard terlihat.
- Klaim "ringan/halus" hanya setelah diuji di perangkat nyata pemilik
  (scroll trackpad + spam-klik toggle), bukan dari audit internal saja.
