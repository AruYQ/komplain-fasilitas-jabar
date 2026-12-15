# Contributing — Cara Kerja Berdua

## Alur kerja

- Branch utama: `main` (selalu dalam keadaan bisa dijalankan).
- Kerja di branch fitur: `feat/<singkat>`, `fix/<singkat>`, `docs/<singkat>`.
- Satu pull request per tugas/fase kecil; minta review pasangan sebelum merge.
- Commit message Bahasa Inggris, format singkat:
  `feat: add report creation form`, `fix: navbar notch centering`.
- Agent (Antigravity dll.) mengikuti `AGENTS.md`; hasil kerja agent tetap
  direview manusia sebelum merge.

## Sebelum merge

- [ ] Berjalan lokal tanpa error console
- [ ] Desktop + mobile, Obsidian + Braun sudah dilihat
- [ ] Tidak ada secret/`.env` ikut ter-commit
- [ ] Checklist fase di `docs/05-ROADMAP-TASKS.md` diperbarui bila relevan
- [ ] Keputusan baru dicatat di `docs/07-DECISIONS-OPEN-QUESTIONS.md`

## Menambah kolaborator

Pemilik repo: GitHub → repo ini → Settings → Collaborators → Add people.
Kolaborator mendapat akses tulis; peran moderator/admin di aplikasi
diatur terpisah lewat data `profiles.role`.
