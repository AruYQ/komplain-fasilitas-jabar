---
trigger: model_decision
description: >-
  Aturan khusus untuk membangun dan memodifikasi Navbar Notch Bawah, Mobile Top Bar +
  Drawer, Toggle Tema Obsidian/Braun, dan komponen dasar UI morphism (Fase 0 & Fase 1).
---

# Feature Rule — Navbar Notch & UI Shell

Terapkan aturan ini saat mengerjakan komponen shell navigasi, toggle tema, atau primitives UI di `src/components/` dan `src/styles/`.

## 1. Navbar Notch Bawah (Komponen Tanda Tangan)

- **Section wajib (4 item):** `Beranda`, `Peta`, `Statistik`, `Lapor`.
- **Simetri geometris wajib diukur, bukan dikira:**
  - Semua slot label memiliki lebar persis sama.
  - Notch cekung di tepi atas bar dan lingkaran besar berisi ikon section aktif wajib berhenti tepat di tengah horizontal label aktif (verifikasi dengan pengukuran DOM `getBoundingClientRect()`).
  - **Socket lingkaran identik di kedua ujung:** Toggle tema di satu ujung dan kontrol ujung lawannya wajib duduk di dalam socket lingkaran yang **identik** ukuran, `border-radius: 50%`, padding, ring, dan shadow-nya di semua state dan di kedua tema. **Dilarang keras membuat socket berbentuk kapsul mengelilingi disc bulat.**
  - Jika fungsi ujung kedua belum diputuskan (mis. suara vs akun/cari), pastikan konfirmasi ke pemilik sebelum mengunci perilakunya — jangan biarkan satu sisi asimetris.
- **Fisika animasi terpadu:**
  - Satu kurva spring/transisi terpadu (`~500ms`, keluarga `--ease-out` / `cubic-bezier(.22,1,.36,1)`) menggerakkan notch, lingkaran, ikon, dan penekanan label secara sinkron.
  - Efek squash ringan hanya terjadi saat mendarat.
  - Ikon melakukan crossfade di tengah lintasan.
  - **Tahan spam-klik:** Klik cepat berulang antar-tab harus mengarahkan ulang animasi dari posisi saat ini tanpa macet, melompat, atau salah posisi akhir.

## 2. Navigasi Mobile

- Gunakan **top bar bergaya Apple + drawer sidebar** (tanpa centang dan tanpa angka nomor section), **ditambah** bottom notch bar dengan bahasa desain dan simetri slot yang sama.
- Pastikan ruang bawah halaman (`padding-bottom` + `env(safe-area-inset-bottom)`) mencegah konten tertutup floating bottom bar.

## 3. Toggle Tema Obsidian / Braun

- Transisi crossfade halus tanpa kedip putih dan tanpa FOUC saat refresh.
- Simpan preferensi tema pengguna secara persisten (mis. `localStorage`) dengan fallback default `obsidian`.
- Spam-klik tombol tema tidak boleh merusak state atau memicu inkonsistensi warna lantai background.

## 4. Primitives Komponen Morphism

- Setiap elemen interaktif wajib memiliki 4 state taktil jelas: **rest**, **hover** (terangkat sedikit), **press** (tenggelam ke `--pressed`), dan **focus-visible**.
- Komponen inti Fase 1: kartu morphism tenang, kartu hero laporan teratas (semi-3D terbatas), baris laporan, vote disc cekung, chip kategori & status (tone + teks), tombol primer/sekunder, input well (`--inset`), tooltip, dan toast.
- Data dummy/contoh pada kerangka UI wajib diberi label **"contoh"** secara eksplisit.
