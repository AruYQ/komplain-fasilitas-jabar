# 07 — Keputusan & Pertanyaan Terbuka

Aturan main: keputusan terkunci hanya berubah dengan persetujuan pemilik
dan dicatat di sini. Pertanyaan terbuka ditanyakan ke pemilik — agent
tidak mengarang jawabannya.

## Keputusan terkunci

| Tanggal | Keputusan | Alasan |
| --- | --- | --- |
| 2026-12-15 | Cakupan awal Jawa Barat saja (27 kab/kota) | Fokus; statistik daerah bermakna sebelum melebar |
| 2026-12-16 | Rombak total ke gaya **Reddit-Civic Modern** (3-kolom desktop + bottom bar mobile, Light & Dark WCAG AA, loading nyata + safety nets), menggantikan gaya `iciclee.cv` morphism + bottom notch | Arahan pemilik agar lebih akrab seperti Reddit, cepat dipindai, responsif, dan optimal menjelang deadline 17 Des 2026 |
| 2026-12-16 | Dukungan ganti bahasa (**Bahasa Indonesia** default + **English**) dan halaman **Pengaturan Akun** (`/pengaturan`) | Arahan pemilik untuk aksesibilitas dan personalisasi pengguna |
| 2026-12-16 | Metode login produksi ditetapkan **Google OAuth (via Supabase)**; tahap pengembangan/demo awal memakai **Dummy Auth + data lokal persisten** | Arahan pemilik agar alur end-to-end berjalan cepat dan siap beralih ke Google OAuth saat kredensial Supabase dipasang |
| 2026-12-16 | Peta = **Peta 3D ekstrusi poligon geografis asli 27 kab/kota Jawa Barat** (TopoJSON batas resmi BPS disederhanakan, 55 KB, ringan tanpa library 3D berat) | Arahan pemilik agar siluet peta langsung mirip peta Jawa Barat sesungguhnya dengan tinggi = laporan aktif dan warna = urgensi |
| 2026-12-15 | Tinggi balok = laporan aktif; warna = urgensi | Indikator utama terbaca tanpa legenda rumit |
| 2026-12-15 | Status "selesai" = klaim komunitas berbukti foto, dinyatakan jujur di UI | Belum ada kerja sama instansi |
| 2026-12-15 | Data contoh wajib dilabeli; daerah kosong = "belum ada data" | Statistik tidak boleh menipu |
| 2026-12-15 | Stack final: Next.js (App Router) + TypeScript strict + CSS Custom Properties (`design/tokens.css`) + Supabase + Vercel | Dikonfirmasi pemilik pada Fase 0; SSR untuk halaman publik/statistik, gratis untuk mulai, satu codebase |
| 2026-12-15 | Pengembangan di Antigravity, repo ini sumber arahnya | Pilihan pemilik |
| 2026-12-15 | Repo private selama pengembangan | Belum rilis; kolaborator ditambah manual |
| 2026-12-17 | Notifikasi laporan baru di wilayah yang diikuti cukup di dalam web (in-app), tanpa email/push | Arahan pemilik menanggapi umpan balik Rafa; wilayah diikuti = follow per akun yang tersimpan di server; pin sidebar adalah preferensi lokal browser yang terpisah (pin bawaan Bandung/Bekasi bukan langganan notifikasi) |
| 2026-12-17 | Pencarian bisa difilter per jenis (Semua/Laporan/Profil/Wilayah); scope Laporan tidak menampilkan profil, dan chip wilayah aktif tetap membatasi laporan+profil ke kota itu | Arahan pemilik agar pencarian masalah tidak tercampur profil orang, dan pencarian di dalam kota tetap spesifik |

## Keputusan kerja (boleh diusulkan berubah, catat bila berubah)

- Data awal menampilkan beberapa laporan contoh berlabel tegas **"Contoh"** (`is_seed = true`) yang otomatis dikeluarkan dari statistik publik dan dapat disembunyikan dengan toggle filter.
- Rumus skor urgensi awal (`docs/04`), dikalibrasi setelah data nyata.
- Kategori awal 9 item (`docs/04`).

## Keputusan kerja adversarial QA 2026-12-17 (dapat diubah pemilik)

- Demo persona di produksi **mati secara default (opt-in)**; persona admin tidak dibuka publik.
- Follow wilayah = langganan server per akun; pin sidebar lokal terpisah dan pin bawaan bukan langganan. Tidak ada backfill pin lama lintas akun; persona demo boleh diisi follow wilayah asalnya agar demo konsisten.
- Laporan seed tidak bisa divote/dikomentari; laporan selesai terkunci vote/komentar; penulis tidak downvote sendiri; skor publik lantai 0; auto-vote penulis tidak menghitung ambang auto-verify.
- Edit substantif setelah dukungan/komentar non-penulis mereset vote dukungan dan memicu re-verifikasi; riwayat edit tersimpan dan penanda “diedit” tampil.
- Ambang auto-hide flag = 3 flag terbuka berbeda; komentar identik maks 2/jam/laporan; kedalaman reply maks 5; TTL upload belum terpakai 24 jam.
- Search menampilkan seed berlabel secara default (statistik tetap real-only); `includeSeed:false` menyembunyikan seed dari search/feed.
- Transisi status moderator mengikuti state machine; reopen/unhide wajib alasan; bukti selesai harus foto baru pada transisi selesai.

- RPC akun website kanonis (2026-12-17): definisi live hasil dump salah kontrak dan tidak dilestarikan; `kfj_list_website_accounts` mengembalikan array baris kredensial `private.website_accounts` hanya untuk pemegang bridge secret, `kfj_website_account_upsert(p_secret, p_payload)` memvalidasi payload, tidak menurunkan role moderator/admin, dan tidak mengubah provider akun yang sudah ada.
- Migrasi `0011` percobaan kedua (2026-12-17) rollback penuh karena 42883 `name[] = text[]` pada pembersihan constraint `content_reports`; perbaikan cast eksplisit `attname::text` dan audit statis tipe katalog wajib sebelum rerun, tanpa mengubah perilaku aplikasi.

- Desain tenang (2026-12-17, arahan pemilik): font UI **Poppins** menggantikan Plus Jakarta Sans; aksen brand dilembutkan dari teal neon ke hijau civic tenang; stroke/border kartu-panel dikurangi, pemisahan lewat permukaan+spacing; monogram+nama wilayah tampil di header kartu semua feed termasuk di dalam halaman wilayah (j/), penulis tetap `u/username` tanpa avatar. Titik rollback: branch `rollback/pre-design-refresh`.

## Pertanyaan terbuka (perlu keputusan pemilik sebelum rilis produksi)

1. **Nama produk final** — saat ini memakai nama kerja **Komplain Jabar** (kandidat: LaporJabar, WargaJabar, Suara Jabar).
2. **Lapor tanpa akun** — tetap wajib login (Google/dummy), atau boleh anonim dengan moderasi ketat?
3. **Foto wajib atau opsional** pada laporan produksi? *(Saat ini opsional dengan bobot `+0.5` di skor urgensi, wajib foto bukti hanya untuk status `selesai`.)*
4. **Domain produksi** — subdomain Vercel gratis dulu atau beli domain kustom?
5. **Repo dibuka publik** setelah rilis, atau tetap private?
6. **Pembagian peran operasional moderasi** — siapa jaga antrean moderasi setelah tayang?

- Keputusan auth email: domain email dipilih lewat suffix terkunci yang bisa diganti dengan mengetik/menempel domain sendiri; server memvalidasi email final dan menolak typo provider umum dengan saran. OTP produksi wajib terkirim via Resend dari sender terverifikasi; bila provider belum terkonfigurasi/gagal, fail-closed 503 tanpa menampilkan OTP. Sandbox OTP hanya dev/demo non-produksi eksplisit.
- Role akun (2026-12-17): login Google biasa = Warga; Moderator hanya hasil promosi Admin di tab Roles; Admin dari email bootstrap atau promosi Admin lain. Tab Roles menampilkan semua akun nyata non-dummy/non-seed (website, Google, Supabase), termasuk yang emailnya belum terverifikasi dengan label jelas, tanpa cap jumlah; perubahan role tercatat audit dan tidak ter-reset sinkronisasi sesi (migrasi 0015, daftar lengkap 0016).
- Lupa kata sandi (2026-12-19): reset memakai kode OTP 6 digit purpose khusus `reset` (migrasi 0017), berlaku 15 menit, sekali pakai, hangus setelah 5 percobaan salah, kode baru menginvalidasi kode lama, cooldown kirim 60 detik + rate limit per email/IP. Respons minta reset generik (tidak membocorkan email terdaftar); hanya akun website terverifikasi yang punya kata sandi yang menerima kode, akun Google masuk lewat Google. Reset berhasil menginvalidasi semua sesi lama lewat fingerprint kata sandi (`pwv`) di token sesi dan membuka kunci login. Kode reset tidak bisa dipakai sebagai kode login/registrasi.
- Penjelasan 2FA & validasi langsung form auth (2026-12-19): OTP saat daftar adalah verifikasi email satu kali, bukan 2FA; 2FA adalah kode tambahan opsional yang dipilih pada form masuk untuk proses masuk tersebut, dikirim ke email akun setelah kata sandi benar. Form masuk/daftar/lupa kata sandi memberi status langsung yang tenang (format email/domain, username, kekuatan dan konfirmasi kata sandi, jumlah digit OTP) tanpa error merah sebelum field disentuh dan tanpa memeriksa keberadaan akun dari validasi format email.
