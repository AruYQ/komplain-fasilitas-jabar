# `.agents/` — Workspace Rules & Skills (Antigravity)

Direktori ini berisi seluruh kustomisasi Antigravity tingkat proyek yang otomatis ditemukan dari akar repositori (`AGENTS.md`, `GEMINI.md`, `.agents/rules/*.md`, dan `.agents/skills/*/SKILL.md`).

Seluruh aturan di sini merupakan turunan operasional dari dokumen sumber kebenaran di `AGENTS.md`, `design/tokens.css`, dan `docs/01`–`docs/07`. Jika terjadi konflik, keputusan terkunci di `docs/07-DECISIONS-OPEN-QUESTIONS.md` dan `AGENTS.md` menjadi acuan utama.

## Rules (`.agents/rules/`)

| File | Trigger | Cakupan |
| --- | --- | --- |
| `00-general-workflow-and-governance.md` | `always_on` | Disiplin 1 fase/sesi, batas MVP, bahasa UI vs kode, kejujuran data, privasi/zero secrets, Git & DoD |
| `01-general-design-system.md` | `always_on` | Adaptasi morphism `iciclee.cv` (Obsidian & Braun), larangan visual keras, tipografi, guardrail kontras WCAG AA, alive-but-light |
| `feature-navbar-and-ui-shell.md` | `model_decision` | Navbar notch bawah simetris, socket lingkaran identik, mobile top bar + drawer, toggle tema, primitives UI (Fase 0–1) |
| `feature-database-auth-storage.md` | `model_decision` | Skema 9 tabel Supabase, seed 27 wilayah & 9 kategori, RLS semua tabel, Auth, Storage foto & strip EXIF di server (Fase 2) |
| `feature-feed-reports-voting.md` | `model_decision` | Feed laporan, sortir/filter/cari, vote disc cekung idempoten, form lapor, detail, komentar, riwayat status (Fase 3) |
| `feature-map-3d.md` | `model_decision` | Peta tile 3D isometrik 27 kab/kota custom ringan, tinggi/warna urgensi, state "belum ada data", daftar peringkat aksesibel (Fase 4) |
| `feature-statistics.md` | `model_decision` | Statistik provinsi & daerah dari query nyata, eksklusi `is_seed`/`disembunyikan`, aturan sampel `< 5`, bias partisipasi (Fase 5) |
| `feature-moderation-and-safety.md` | `model_decision` | Panel `/admin`, status `selesai` wajib foto bukti, audit alasan sembunyikan, `content_reports`, rate limit, `/aturan` (Fase 6–7) |

## Skills (`.agents/skills/`)

### General Skills

| Skill (`name`) | Kapan Digunakan |
| --- | --- |
| `phase-execution` | Menjalankan setiap fase roadmap dari pra-cek `docs/07`, rencana kerja, implementasi, sampai update checklist `docs/05` |
| `ui-render-and-qa-verification` | Wajib sebelum menyatakan perubahan UI selesai (Desktop+Mobile × Obsidian+Braun, console 0 error, spam-klik, WCAG AA, reduced-motion) |
| `project-setup-fase-0` | Menjalankan Fase 0: konfirmasi stack, scaffold Next.js + TS strict, token CSS, font, toggle tema anti-FOUC, `.env.example`, deploy Vercel |

### Per-Feature Skills

| Skill (`name`) | Fase Roadmap | Fitur Major |
| --- | --- | --- |
| `build-design-system-navbar` | Fase 1 | Design system morphism, komponen inti, navbar notch simetris terukur DOM, mobile drawer |
| `setup-supabase-db-auth-storage` | Fase 2 | Migrasi SQL 9 tabel, seed 27 wilayah & 9 kategori, RLS, Auth, upload foto strip EXIF di server |
| `build-report-feed-workflow` | Fase 3 | Feed (Trending/Terbaru/Didukung), filter & pencarian, buat laporan, detail, vote disc, komentar |
| `build-3d-tile-map` | Fase 4 | Peta tile 3D isometrik 27 kab/kota, tooltip, klik filter feed, daftar peringkat aksesibel |
| `build-statistics-dashboard` | Fase 5 | Dashboard statistik provinsi & daerah, SQL views nyata, aturan sampel `< 5`, uji silang SQL mentah |
| `build-moderation-and-safety` | Fase 6 & 7 | Panel `/admin`, bukti foto selesai, report konten, rate limit, `/aturan`, audit RLS & checklist rilis |
