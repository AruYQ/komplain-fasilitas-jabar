---
trigger: always_on
description: >-
  Aturan kerja umum, tata kelola fase, privasi, kejujuran data, bahasa, dan alur Git
  untuk seluruh proyek Komplain Fasilitas Jawa Barat.
---

# General Rule — Workflow, Governance, Privacy & Data Honesty

Aturan ini melengkapi `AGENTS.md` dan `CONTRIBUTING.md` serta berlaku di seluruh workspace.

## 1. Disiplin Fase & Scope MVP

- **Satu fase/fitur major per sesi.** Selesaikan seluruh checklist fase aktif pada `docs/05-ROADMAP-TASKS.md` dan verifikasi hasil jalannya sebelum berpindah ke fase berikutnya.
- **Jangan melebar di luar MVP (`docs/01-PRD.md`).** Dilarang menambahkan cakupan provinsi lain, peta level kecamatan, GeoJSON choropleth, notifikasi push/email, integrasi SP4N LAPOR!, gamifikasi, atau verifikasi KTP tanpa persetujuan eksplisit pemilik.
- **Keputusan terkunci (`docs/07-DECISIONS-OPEN-QUESTIONS.md`) tidak boleh diubah diam-diam.** Jika ada kebutuhan perubahan, usulkan beserta alasannya, tunggu persetujuan pemilik, lalu catat di `docs/07`.
- **Pertanyaan terbuka wajib ditanyakan, bukan dikarang.** Khususnya: nama produk final, metode login, lapor tanpa akun, foto wajib/opsional, domain, visibilitas repo, pembagian peran, dan target rilis.

## 2. Konvensi Bahasa & Kode

- **Bahasa UI, copy, label, pesan error, dan dokumen pengguna:** Bahasa Indonesia yang lugas, jujur, dan ramah warga.
- **Identifier kode, nama file/komponen, tabel/kolom SQL, dan commit message:** Bahasa Inggris (`feat: ...`, `fix: ...`, `docs: ...`).
- **Tipe ketat:** TypeScript `strict` tanpa `any` sembarangan; validasi input dilakukan di sisi server, bukan hanya di browser.

## 3. Kejujuran Data & Status (Wajib)

- **Jangan pernah mengarang angka statistik atau data palsu.**
- Semua data contoh/seed wajib ditandai `is_seed = true` di database/kode, diberi label **"contoh"** yang terlihat jelas di UI, dan **dikeluarkan dari statistik publik** secara default.
- Wilayah tanpa laporan wajib ditampilkan netral dengan label **"belum ada data"** — bukan warna hijau atau kesan kondisi baik.
- Status **`selesai`** wajib dinyatakan jujur di UI sebagai **klaim komunitas/moderator dengan bukti foto sesudah**, bukan pengakuan resmi instansi pemerintah.

## 4. Privasi & Keamanan Dasar

- **Tidak ada secret di repo.** Kunci API/kredensial hanya lewat `.env.local` (di-ignore Git); selalu jaga `.env.example` berisi nama variabel tanpa nilai nyata.
- **Zero PII publik:** Dilarang meminta, menyimpan, atau menampilkan KTP, nomor telepon, atau alamat persis rumah pelapor di UI publik.
- **Foto laporan:** Wajib mengingatkan pengguna soal privasi wajah/plat nomor saat mengunggah dan menghapus seluruh metadata EXIF (termasuk GPS) sebelum penyimpanan permanen.

## 5. Git, Branch & Definition of Done

- Branch utama `main` selalu dalam keadaan dapat dijalankan. Kerjakan fitur di branch `feat/<singkat>`, `fix/<singkat>`, atau `docs/<singkat>`.
- Setiap tugas hanya selesai bila: berjalan tanpa error console (desktop + mobile), tampil benar di tema Obsidian & Braun tanpa kedip putih, menangani state kosong/loading/error, lolos WCAG AA, aman di-spam-klik, serta memperbarui checklist di `docs/05-ROADMAP-TASKS.md` dan `docs/07-DECISIONS-OPEN-QUESTIONS.md` bila relevan.
