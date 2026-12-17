# Panduan Setup Produksi — Komplain Jabar (Supabase, Google OAuth, OTP & Keamanan)

Dokumen ini menjelaskan langkah-langkah menghubungkan **Komplain Jabar** dari mode lokal/lomba (penyimpanan `.local-dev/`) ke infrastruktur produksi lengkap (**Supabase PostgreSQL + Storage + Google OAuth + Email OTP**).

---

## 1. Setup Environment Variables (`.env.local`)

Salin `.env.example` menjadi `.env.local` (jangan pernah commit `.env.local` ke Git):

```bash
cp .env.example .env.local
```

Isi variabel utama:

| Variabel | Wajib | Keterangan |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | Produksi | URL domain publik (mis. `https://komplainjabar.id`), dipakai OpenGraph share link |
| `AUTH_SESSION_SECRET` | **Ya** (Produksi) | String acak min. 32 karakter untuk menandatangani cookie sesi `HttpOnly` HMAC-SHA256 (`openssl rand -hex 32`) |
| `NEXT_PUBLIC_DISABLE_DEMO_PERSONAS` | Disarankan saat rilis publik | Set `true` untuk menyembunyikan tombol "Akun Demo" & mematikan cookie demo di server |
| `DISABLE_DEMO_AUTH` | Opsional | Set `true` untuk mematikan fallback cookie demo di server meski tombol UI tampil |
| `NEXT_PUBLIC_SUPABASE_URL` | Produksi DB/Auth | URL project dari Dashboard Supabase → Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Produksi DB/Auth | `anon` public key Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Produksi DB/Storage | `service_role` secret key (KHUSUS server, jangan pakai prefix `NEXT_PUBLIC_`) |

---

## 2. Setup Database & Storage Supabase (PostgreSQL + RLS)

1. Buat project baru di **https://supabase.com/dashboard**.
2. Buka **SQL Editor** lalu jalankan file migrasi berurutan dari folder `supabase/migrations/`:
   - `0001_initial_schema.sql` (tabel `profiles`, `regions`, `categories`, `reports`, `report_photos`, `votes`, `comments`, `status_history`, `content_reports`, trigger `prevent_profile_role_escalation`)
   - `0002_rls_and_storage.sql` (kebijakan Row Level Security ketat + bucket `report-photos`)
   - `0003_seed_regions_categories.sql` (27 kabupaten/kota Jawa Barat & 9 kategori)
   - `0004_nested_comments_and_blur.sql` (komentar berulir `parent_id` + `blur_data_url` LQIP)
3. Verifikasi kebijakan RLS dengan `supabase/tests/verify_rls.sql`.

---

## 3. Setup Login & Sign Up dengan Google (Google OAuth)

Saat `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_ANON_KEY` terisi, tombol **Lanjutkan dengan Google** di `/masuk` dan `/daftar` otomatis memanggil Supabase PKCE Google OAuth (`/api/auth/google` → `/api/auth/callback`).

Langkah mengaktifkannya di Google Cloud Console & Supabase:

1. Buka **Google Cloud Console** → **APIs & Services** → **Credentials**.
2. Pilih **Create Credentials** → **OAuth client ID** → pilih tipe **Web application**.
3. Pada **Authorized JavaScript origins**, masukkan:
   - Lokal: `http://localhost:3000`
   - Produksi: `https://domain-kamu.vercel.app` (atau domain kustom)
4. Pada **Authorized redirect URIs**, masukkan URL callback Supabase milikmu:
   - `https://<PROJECT-REF>.supabase.co/auth/v1/callback`
5. Salin **Client ID** dan **Client Secret**.
6. Buka **Supabase Dashboard** → **Authentication** → **Providers** → **Google**:
   - Aktifkan toggle **Enable Google**
   - Tempel **Client ID** dan **Client Secret**
   - Simpan (**Save**).
7. Di Supabase → **Authentication** → **URL Configuration**:
   - Set **Site URL** ke URL web kamu (`http://localhost:3000` saat lokal, atau URL Vercel saat live)
   - Tambahkan `http://localhost:3000/api/auth/callback` dan `https://domain-kamu/api/auth/callback` ke **Redirect URLs**.

---

## 4. Setup Email OTP 6-Digit Asli (SMTP / Resend)

Secara default di mode lokal/lomba (tanpa SMTP), kode OTP 6-digit tetap diproses memakai hash HMAC-SHA256 di server dan ditampilkan di kotak simulasi lokal agar juri dapat langsung menguji.

Untuk mengirim OTP 6-digit sungguhan ke inbox email pengguna saat live publik:

1. Gunakan layanan SMTP (mis. **Resend**, **Brevo**, atau **Amazon SES**).
2. Di **Supabase Dashboard** → **Authentication** → **Settings** → **SMTP Settings**:
   - Aktifkan **Enable Custom SMTP**
   - Masukkan Host, Port (`587`/`465`), Username, dan API Key SMTP (contoh untuk Resend: host `smtp.resend.com`, user `resend`, password `<RESEND_API_KEY>`).
3. Di **Authentication** → **Email Templates** → **Confirm Signup** / **Magic Link**:
   - Gunakan variabel `{{ .Token }}` agar email menampilkan kode **OTP 6-digit** alih-alih link panjang.

---

## 5. Mengangkat Admin / Moderator Pertama

Demi keamanan, pendaftar baru lewat `/daftar` maupun Google OAuth selalu otomatis diberi role **`user`** (`Warga`), dan trigger `prevent_profile_role_escalation` di SQL mencegah user mengubah rolenya sendiri lewat API publik.

- **Di mode produksi Supabase:** buka Supabase SQL Editor / Table Editor (`profiles`) lalu ubah kolom `role` akun pemilik menjadi `'admin'`. Setelah itu, Admin bisa mempromosikan atau menurunkan Moderator langsung dari halaman `/admin` → tab **Manajemen Role**.
- **Di mode lokal/lomba:** masuk sebagai persona **Admin Provinsi** (`admin.jabar`), atau edit field `"role": "admin"` di `.local-dev/users.json` untuk akun website yang sudah terdaftar, lalu kelola role pengguna lain langsung dari `/admin`.
