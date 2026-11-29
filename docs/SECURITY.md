# Security checklist (Phase 6, 29 Nov 2026)

| Check | Result |
|---|---|
| RLS on every `sc_*` table + storage folder = user id | ✅ verified with `tests/security.sql`: owner sees own 23 pages; stranger sees 0 rows in every table, 0 storage objects, 0 search results; anonymous sees 0 |
| Write into another user's data | ✅ blocked ("new row violates row-level security policy"); update of another user's document changes nothing |
| Edge functions without login | ✅ all 4 return 401 |
| API keys | ✅ only publishable key in frontend; Gemini key only in Edge Function secrets |
| Uploads | ✅ `.pdf` + `%PDF-` magic bytes + 50 MB (client) and bucket MIME/size limits (server) |
| Prompt injection from PDFs | PDF text always wrapped in `<document>` and declared DATA in every system prompt; AI output is JSON-validated; invented page numbers are dropped |
| XSS | ✅ all AI/PDF text rendered via `textContent` or escaped markdown (`tests/md.test.mjs`) |
| Rate limiting | per-user limits in every AI function (20–30 calls/min) |
| Audit log | upload, processing, delete, test finish, card import, backup export/restore, client errors |
| Supabase advisors | security: only "leaked password protection" (needs paid plan); performance: FK indexes added (migration 006) |
| Paid services | none; no automatic switch to paid AI |
