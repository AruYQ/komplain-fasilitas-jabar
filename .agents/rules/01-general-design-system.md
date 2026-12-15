---
trigger: always_on
description: >-
  Aturan sistem desain terkunci adaptasi iciclee.cv (Obsidian & Braun, warm morphism,
  tipografi, kontras WCAG AA, dan anggaran performa alive-but-light).
---

# General Rule — Design System & Visual Integrity (`iciclee.cv`)

Sumber kebenaran token: `design/tokens.css`. Spesifikasi lengkap: `docs/02-DESIGN-SYSTEM.md`.

## 1. Genre & Identitas Terkunci

- **Warm morphism adalah tema utama** dengan dua tema setara: **Obsidian** (gelap hangat, default) dan **Braun** (terang hangat). Dilarang mengganti genre ke SaaS flat, brutalist, neon, atau glassmorphism generik.
- Gunakan token dari `design/tokens.css` (`--bg`, `--surface`, `--surface-hover`, `--well`, `--text`, `--secondary`, `--muted`, `--accent`, `--accent-strong`, `--raised`, `--inset`, `--pressed`, `--icon-well`, `--spot`, `--edge-sheen`, dll.). Dilarang mengarang palet warna baru di luar token.
- **Lantai background terkunci:** `html` dan `body` wajib memakai `--bg` dan menerapkan `data-theme` sebelum first paint agar tidak pernah terjadi kedip putih saat load, reload, toggle tema, atau overscroll.

## 2. Daftar Larangan Keras (Hard No)

- **Tanpa elemen LED** (titik menyala/berkedip).
- **Tanpa dekorasi garis/stroke/outline** sebagai pembeda kartu atau pemisah visual; kedalaman dibangun dari shadow ganda (`--raised`/`--inset`) dan sheen.
- **Tanpa progress bar** sebagai dekorasi chrome.
- **Tanpa centang dan tanpa angka/nomor section** di navbar, drawer, atau bar mobile. State aktif dibaca dari tone dan ketebalan label.
- **Tanpa semburan aksen merah:** Merah bata (`--accent`/`--accent-strong`) dipakai hemat hanya pada state aktif dan penanda urgensi. Cahaya/spotlight kartu wajib netral krem (`--spot`), tidak boleh menyembur merah di sudut kursor mana pun.
- **Tanpa kursor custom** dan tanpa lingkaran warna besar yang mengikuti pointer.
- **Tanpa scroll hijacking:** Wajib **scroll native**. Dilarang membajak event wheel/touch untuk inertia custom atau menerapkan skew/blur pada kontainer besar.
- **Tanpa `backdrop-filter` area luas:** Panel besar wajib memakai *fake glass* (fill translusen `--glass-bg` + gradien sheen).

## 3. Tipografi & Hierarki Material

- **Archivo** untuk seluruh teks manusia; **IBM Plex Mono** khusus label kecil dan angka/data statistik (`font-variant-numeric: tabular-nums`).
- Dilarang memasang eyebrow ALL-CAPS ber-tracking lebar di atas setiap heading.
- **Hanya 1–2 elemen terpenting yang semi-3D:** Peta tile 3D dan laporan teratas. Sisanya adalah baris/kartu morphism tenang. Hindari grid kartu seragam ala template.
- Ikon SVG inline duduk di wadah cekung (`--icon-well`, lebih dalam saat ditekan: `--icon-well-deep`).

## 4. Guardrail Kontras WCAG AA (Audit Token)

Semua teks dan kontrol wajib lolos **WCAG 2.1 AA (≥ 4.5:1 teks normal, ≥ 3:1 teks besar/ikon)** di kedua tema:
- **Obsidian:** Jangan gunakan `--accent-strong` (`#d95768`) untuk teks kecil di atas `--surface` (`4.37:1`). Gunakan `--accent` (`#e87385`, `5.72:1`) untuk teks aksen; simpan `--accent-strong` untuk fill/ikon besar.
- **Braun:** Jangan gunakan `--muted` (`#5e5a51`, `4.28:1`) atau `--accent` (`#a62b3a`, `4.32:1`) untuk teks kecil/placeholder di dalam `--well` (`#cfccc4`). Gunakan `--secondary` (`#504c45`, `5.32:1`) di atas `--well`.
- Jangan membedakan status hanya dengan warna — selalu pasangkan tone dengan label teks.

## 5. Anggaran Performa (*Alive-but-Light*)

- Hanya animasikan properti compositor (`transform`, `opacity`).
- Hentikan animasi ambient/reaktif saat keluar viewport (`IntersectionObserver`) atau saat scroll cepat; lanjutkan tanpa lompatan.
- Hormati `prefers-reduced-motion: reduce` dan perangkat `@media (hover: none)` dengan versi tenang yang tetap fungsional penuh.
- Fokus keyboard (`:focus-visible`) harus selalu terlihat jelas di kedua tema.
