# Deploy, backup & recovery

## Live setup (₹0)
| Part | Where |
|---|---|
| Frontend (PWA, no build) | GitHub Pages → `main` branch, root |
| Database, Auth, Storage | Supabase project `study-companion` (ap-south-1) |
| AI backend | Supabase Edge Functions: `sc-ai` (tutor/RAG), `sc-study` (questions, flashcards), `sc-plus` (vision, graph, speech-to-text), `sc-tts` (voice) |
| Secrets | Supabase → Edge Functions → Secrets: `GEMINI_API_KEY` (required), `GROQ_API_KEY` (optional), `GEMINI_MODELS` (optional override, comma list) |

## Rebuild everything from zero (disaster recovery)
1. New Supabase project → run `supabase/migrations/001…006` in order (SQL editor).
2. Deploy the 4 functions from `supabase/functions/*` (verify JWT = on).
3. Add secret `GEMINI_API_KEY`.
4. Put the new project URL + publishable key in `src/config.js`, push.
5. Supabase → Authentication → URL Configuration → Site URL = the GitHub Pages URL.
6. Log in → Settings → **⬆️ Backup se wapas laao** with the latest backup JSON.
7. Re-upload original PDFs if needed (backup keeps their extracted text, not the PDF files), then "AI ke liye taiyaar karo" on each PDF.

## Backups
- Free Supabase plan has no downloadable automatic backups, so the app has **Settings → 💾 Backup** (JSON of all your rows; RLS means it only ever contains your own data).
- Recommended: download weekly and keep in iCloud Files / Google Drive.
- Free projects pause after ~7 days without use → Supabase dashboard → **Restore project** (data is kept).

## Monitoring
- **Settings → 🩺 System health**: AI calls / failures / busy-model count (24 h), which model won, average AI time, storage used vs 1 GB, PDFs needing attention, last app errors.
- Supabase dashboard → Edge Functions → Logs for server errors; Advisors for security/performance lints.

## Tests
- `npm test` — FSRS, grading, negative marking, Anki export/import, analytics/planner, graph layout, markdown XSS escaping, backup restore, AI-output validation (33 tests, Node built-in runner, no installs).
- `PDFJS=/path/to/pdfjs-dist npm run test:pdf` — PDF extraction (page count, OCR flagging, tables, headings).
- `tests/security.sql` — Row Level Security: stranger sees 0 rows, cannot write into another user's data; anonymous sees nothing.
