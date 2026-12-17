# Rilis Komplain Jabar

Pemilik menyampaikan daftar perubahan dan tujuan rilis di percakapan. Agent mengerjakan satu fase per sesi, memverifikasi perubahan, dan menjalankan rilis yang sudah diminta pemilik. Jika permintaan mencakup deploy ke produksi, otorisasi itu berlaku untuk perubahan yang diminta pada sesi tersebut.

## Branch dan preview

1. Kerjakan di branch fitur, perbaikan, atau dokumentasi. Untuk perubahan data, jaga paritas Supabase dan penyimpanan lokal. Jalankan QA tampilan untuk perubahan antarmuka.
2. Buat commit dan push branch. GitHub Actions menjalankan format, tes, typecheck, lint, pengecekan format, dan build dalam mode lokal. Pantau run yang cocok dengan commit. Jika format mengubah file, perbaiki commit.
3. Tunggu status Vercel untuk commit tersebut. Periksa preview bila tersedia. Gunakan data uji lokal untuk uji tulis. Jika preview memakai database yang sama dengan produksi, jalankan pemeriksaan baca saja.
4. Gunakan pull request ke `main` untuk merangkum perubahan dan hasil QA. Jika pemilik meminta deploy, lanjutkan ke langkah produksi setelah verifikasi dan migrasi siap. Untuk tugas yang berhenti di tahap review, biarkan pull request terbuka.

## Produksi

1. Untuk perubahan SQL, pilih proyek Supabase yang tercantum di handover. Periksa daftar migrasi dan kondisi skema terkait sebelum menerapkan migrasi baru. Beberapa migrasi lama mungkin pernah dijalankan melalui SQL Editor. Jika riwayat dan skema berbeda, cocokkan keduanya sebelum menjalankan migrasi yang tertunda. Perbarui database dengan migrasi yang kompatibel dengan aplikasi yang sedang live.
2. Periksa bahwa objek yang dibutuhkan versi baru sudah tersedia di Supabase. Jika koneksi produksi belum tersedia, simpan perubahan di branch preview dan sebutkan akses yang dibutuhkan.
3. Gabungkan pull request yang sudah terverifikasi ke `main`. Integrasi GitHub–Vercel menjalankan deployment produksi. Pantau status Vercel untuk commit hasil merge dan periksa situs publik serta rute yang berubah.
4. Laporkan perubahan yang sampai ke produksi, hasil verifikasi, URL, dan pekerjaan yang masih tertunda. Gunakan GitHub untuk kode, Vercel untuk deployment, dan koneksi Supabase untuk migrasi. Simpan kredensial di layanan asal.

## Referensi

- [Deploy dari Git di Vercel](https://vercel.com/docs/git)
- [Riwayat migrasi Supabase](https://supabase.com/docs/guides/deployment/database-migrations)
