# Study Companion 🩺

AI personal study companion — PDF se padhao, sawal pucho, flashcards, revision, exams.

- Live: GitHub Pages
- Backend: Supabase (Postgres + RLS + Storage + pgvector)
- Architecture & roadmap: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- DB migrations: `supabase/migrations/`
- AI backend: `supabase/functions/sc-ai` (Edge Function; keys in Supabase secrets)

## Phase status
- [x] Phase 1 — Foundation (auth, upload, page-wise extraction, OCR, headings)
- [x] Phase 2 — RAG (Gemini embeddings + hybrid search), page-cited Q&A, Teaching Agent with check questions, hints, answer evaluation
- [ ] Phase 3 — Questions, evaluation, flashcards
- [ ] Phase 4 — FSRS revision, analytics
- [ ] Phase 5 — Voice, images, knowledge graph
- [ ] Phase 6 — Production hardening
