# Contributing — Cara Kerja Berdua

## Alur kerja

- Branch utama: `main` (selalu dalam keadaan bisa dijalankan).
- Kerja di branch fitur: `feat/<singkat>`, `fix/<singkat>`, `docs/<singkat>`.
- Satu pull request per tugas atau fase kecil. Jika pemilik meminta deploy,
  agent menjalankan rilis sesuai `docs/11-RELEASE-WORKFLOW.md`. Tugas lain
  tetap melalui review pasangan sebelum merge.
- Commit message Bahasa Inggris, format singkat:
  `feat: add report creation form`, `fix: navbar notch centering`.
- Agent mengikuti `AGENTS.md` dan mencatat hasil verifikasi di pull request.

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
