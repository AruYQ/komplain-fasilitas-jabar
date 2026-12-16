---
name: ui-render-and-qa-verification
description: >-
  Visual, responsive, theme, i18n, accessibility, and safety-net verification runbook for
  Komplain Fasilitas Jawa Barat (Reddit-Civic Modern). Use before declaring UI work complete.
---

# UI Render & QA Verification Runbook

## 1. Matriks Verifikasi 4 Kombinasi + Bahasa

Uji halaman target pada:
- Desktop (`1440×900`) × **Light** & **Dark**
- Mobile (`390×844`) × **Light** & **Dark** (0 horizontal overflow)
- Ganti bahasa **Indonesia (`ID`) ↔ English (`EN`)** — pastikan tidak ada string terpotong atau key mentah.

## 2. Audit Kualitas, Loading & Safety Nets

- [ ] 0 error console dan 0 hydration warning.
- [ ] Hard reload pada Light maupun Dark tidak menimbulkan kedip warna salah.
- [ ] Skeleton shimmer cocok bentuk kartu/peta/tabel (CLS = 0); tidak ada delay buatan.
- [ ] Spam-klik Vote Pill, toggle tema, dan tombol submit tidak membuat state macet/ganda.
- [ ] Draft autosave di `/lapor` memulihkan ketikan setelah reload.
- [ ] Keyboard navigation (`Tab`, `/`, `Escape`) & `:focus-visible` tajam di kedua tema; `prefers-reduced-motion` dihormati.
