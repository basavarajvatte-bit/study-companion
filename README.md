# Study Companion 🩺

AI personal study companion — PDF se padhao, sawal pucho, flashcards, revision, exams.

- Live: GitHub Pages
- Backend: Supabase (Postgres + RLS + Storage + pgvector)
- Architecture & roadmap: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- DB migrations: `supabase/migrations/`
- AI backend: `supabase/functions/sc-ai` (tutor), `sc-study` (questions/flashcards), `sc-tts` (voice) (Edge Function; keys in Supabase secrets)

## Phase status
- [x] Phase 1 — Foundation (auth, upload, page-wise extraction, OCR, headings)
- [x] Phase 2 — RAG (Gemini embeddings + hybrid search), page-cited Q&A, Teaching Agent with check questions, hints, answer evaluation
- [x] Phase 3 — Question bank (8 types incl. clinical cases), PYQ extraction, timed tests with negative marking, AI grading of written answers, wrong-question notebook, bookmarks, flashcards with FSRS review, Anki/CSV export + import
- [x] Phase 4 — Performance analyst (per-topic mastery with evidence rule, weak/forgotten detection, retention, speed, streak, study time), adaptive daily planner (overdue first, exam-aware, editable)
- [x] Phase 5 — Voice viva (speak + listen), 🎤 mic in tutor/tests (phone speech or Gemini Hinglish transcription), diagram explainer + image questions (Gemini vision, no invented labels), AI re-read of bad OCR pages, knowledge graph coloured by mastery
- [x] Phase 6 — Security tests (RLS, auth, XSS), FK indexes, JSON backup/restore, System health monitoring, client error logging — see docs/DEPLOY.md and docs/SECURITY.md
