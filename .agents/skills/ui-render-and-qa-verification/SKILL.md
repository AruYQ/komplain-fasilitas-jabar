---
name: ui-render-and-qa-verification
description: >-
  Visual, responsive, theme, accessibility, and interaction verification runbook for any UI change
  in Komplain Fasilitas Jawa Barat. Use before declaring any frontend phase or component done
  to verify desktop+mobile, Obsidian+Braun themes, WCAG AA contrast, spam-click safety, and zero console errors.
---

# UI Render & QA Verification Runbook

Sesuai `AGENTS.md` dan `docs/06-QA-AND-RELEASE.md`, perubahan UI **tidak boleh dinyatakan selesai** hanya dari membaca kode. Verifikasi wajib dilakukan pada hasil render hidup di browser.

## 1. Jalankan Server Lokal

1. Pastikan `npm run build` atau `npm run dev` berjalan bersih tanpa error kompilasi.
2. Buka halaman target di browser (gunakan browser subagent bila tersedia) dan pantau console serta network tab.

## 2. Matriks Verifikasi 4 Kombinasi (Wajib)

Uji setiap halaman yang diubah pada keempat kombinasi berikut:

| Viewport | Tema | Yang Wajib Diperiksa |
| --- | --- | --- |
| **Desktop** (`1440×900`) | **Obsidian** (gelap) | Lantai `--bg`, shadow `--raised`/`--inset`, sheen krem `--spot`, hierarki tipografi Archivo + IBM Plex Mono |
| **Desktop** (`1440×900`) | **Braun** (terang) | Paritas visual penuh, tidak ada teks pucat/hilang, shadow hangat bukan abu kotor |
| **Mobile** (`390×844`) | **Obsidian** | Top bar + drawer, bottom notch bar tidak menutupi konten, tidak ada horizontal overflow (`scrollWidth <= innerWidth`) |
| **Mobile** (`390×844`) | **Braun** | Paritas mobile terang, sentuh/tap target nyaman, tidak ada kedip putih saat scroll/overscroll |

## 3. Audit Kualitas Visual & Larangan Desain

Periksa langsung di hasil render:
- [ ] **0 error console** dan 0 uncaught runtime warning berat.
- [ ] **Anti-kedip putih (anti-FOUC):** Hard reload pada mode Obsidian maupun Braun tidak menampilkan kilatan putih/gelap yang salah.
- [ ] **Zero forbidden elements:** Tidak ada titik LED, garis/stroke dekoratif, progress bar chrome, centang atau nomor section di navbar/drawer.
- [ ] **Cahaya kartu semi-3D:** Gerakkan pointer ke seluruh sudut ekstrem kartu hero/semi-3D — cahaya harus tetap netral krem, **tidak boleh menyembur merah**.
- [ ] **Scroll native:** Tidak ada hijack wheel/touch atau jank berat saat menggulir cepat.

## 4. Uji Interaksi, Spam-Klik & State Edge Case

1. **Spam-klik kontrol utama (5–10 klik cepat berturut-turut):**
   - Tab navbar notch → harus retarget mulus dan berhenti tepat di tengah label terakhir.
   - Toggle tema Obsidian/Braun → tidak macet, `data-theme` sinkron dengan tampilan.
   - Tombol vote disc & tombol submit form → tidak menghasilkan vote/laporan ganda.
2. **State lengkap:** Verifikasi tampilan **keadaan kosong**, **loading**, **error**, dan **data padat/panjang** (judul panjang, angka besar).
3. **Aksesibilitas:**
   - Navigasi keyboard (`Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape` untuk drawer/modal) — ring `:focus-visible` terlihat di kedua tema.
   - Aktifkan emulasi `prefers-reduced-motion: reduce` — pastikan UI tetap fungsional dan tenang tanpa animasi besar.
   - Cek rasio kontras WCAG AA (`>= 4.5:1` teks kecil, `>= 3:1` teks besar/ikon), terutama pada teks aksen di Obsidian dan teks dalam `--well` di Braun.

## 5. Bukti Laporan Verifikasi

Sertakan ringkasan konkret hasil uji (4 kombinasi viewport × tema, hasil console check, hasil spam-klik, serta hasil pengukuran DOM jika terkait navbar) sebelum mencentang checklist di `docs/05-ROADMAP-TASKS.md`.
