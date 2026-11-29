# Study Companion — Architecture

## 0. Open-source integration decision (29 Nov 2026)

Teeno repos ka code inspect kiya:
- **OpenTutor (MIT)** — FastAPI + Next.js + SQLite, LangGraph agents, FSRS, flashcards, quiz, hybrid search, Marker PDF parser, Ollama/Gemini/Groq router. Best features, par **Python server + Marker (GPU/8–16 GB RAM)** chahiye.
- **StudyForge (MIT)** — FastAPI + Next.js, FSRS-6, weak-concept re-teaching. Same server problem.
- **Aula (AGPL-3.0)** — Electron desktop app. Code copy nahi; sirf ideas.

User ke paas **sirf mobile + iPad** hai, koi computer nahi. Isliye OpenTutor ko as-is chalana possible nahi (Ollama/Marker/local server). Faisla:
- Base = ye PWA (iPad/phone par chalta, Supabase free backend).
- OpenTutor + StudyForge ke MIT modules (FSRS, search fusion, prompts, re-teaching) **JS/Deno me port** honge, attribution ke saath (THIRD_PARTY_LICENSES.md).
- Local AI (Ollama) ki jagah free cloud AI (Gemini / Groq) Edge Functions ke through; model abstraction layer rahega taaki future me computer mile to Ollama jod sakein.

## 1. Technical architecture (aur original spec se kya badla, kyun)

| Spec me tha | Hum kya use kar rahe | Kyun |
|---|---|---|
| React + TS + Vite + Tailwind + shadcn | Plain ES-module JS + apna CSS, koi build step nahi | iPad-only kaam, GitHub Pages par seedha chalta hai; build tools free hosting/iPad par mushkil. Phase 6 me zarurat ho to Vite par shift kar sakte hain. |
| FastAPI + Celery + Docling + Tesseract server | **PDF processing browser me** (pdf.js + tesseract.js) + **Supabase Edge Functions** (AI calls) | Free server par Docling/OCR/embeddings ke liye RAM nahi milti (free tiers ~512 MB). Browser me processing = ₹0, data user ke device par. |
| Redis / Celery queue | Browser job queue (resumable) + DB status | Har page turant save hota hai; tab band ho to "jaari karo" se wahi se shuru. |
| Local embeddings (bge-small) | Phase 2: bge-small-en-v1.5 browser me (transformers.js) **ya** Gemini embedding — test karke chunenge | Dono free; 384-dim vector pgvector me. |

```
 iPad / Android / Laptop (PWA)
 ┌──────────────────────────────────────────┐
 │ UI (Home, Library, Tutor, Flashcards…)   │
 │ PDF Reader Agent: pdf.js + tesseract.js  │──► Supabase Storage (private bucket sc-pdfs)
 │ Job queue (resumable)                    │──► Postgres + RLS + pgvector (sc_* tables)
 └──────────────┬───────────────────────────┘
                │ JWT (user login)
                ▼
 Supabase Edge Functions (Phase 2+)  ← AI provider keys sirf yahan (secrets)
   Master Tutor → Model Router → Gemini Flash / Groq / OpenRouter free / (local Ollama optional)
   Agents: Organizer, Teacher, Question Gen, Evaluator, Flashcard, Revision(FSRS), Examiner, Analyst
```

Agents = alag prompts + JSON schema + tools, ek **Master Tutor** state machine (custom, LangGraph jaisa) unhe chalata hai. LangGraph Python hai — Edge Functions Deno par chalti hain, isliye simple custom orchestrator.

## 2. Free AI models (limits badalti rehti hain — app quota khud track karega)

| Kaam | Pehli choice | Backup | Limitation |
|---|---|---|---|
| Teaching / Q&A | Gemini Flash (free dev tier) | Groq (Llama / Qwen open models) | Free quota roz/minute limited; free tier data training me use ho sakta hai |
| Evaluation / hard reasoning | Gemini Flash (thinking) | Groq bada open model | Rate limits; medical accuracy 100% nahi — source page dikhana zaroori |
| Flashcard / MCQ JSON | Gemini (JSON mode) | Groq (JSON mode) | Schema validation code me karenge |
| Image/diagram | Gemini Flash vision | Qwen2.5-VL (OpenRouter free, agar mile) | Sirf diagram wale pages bhejenge; labels guess nahi karega |
| Embeddings | bge-small-en-v1.5 (local) | Gemini embedding | Local = device par thoda time |
| Local fallback | Ollama + Qwen/Llama | — | Laptop/PC chahiye; iPad par nahi chalega |

Rule: koi paid API apne aap ON nahi hogi. Quota khatam → user ko saaf message.

## 3. Database schema (sab tables `sc_` prefix, RLS ON)

Phase 1 (bana): `sc_documents`, `sc_document_pages`, `sc_document_headings`, `sc_learning_preferences`, `sc_audit_logs` + storage bucket `sc-pdfs`.

Aage ke phases: `sc_chunks (embedding vector(384))`, `sc_chapters`, `sc_topics`, `sc_concepts`, `sc_knowledge_relationships`, `sc_chat_sessions`, `sc_chat_messages`, `sc_questions`, `sc_question_attempts`, `sc_flashcards`, `sc_flashcard_reviews`, `sc_revision_schedule`, `sc_study_sessions`, `sc_exam_attempts`, `sc_user_performance`, `sc_bookmarks`, `sc_ai_usage`.
Har table me `user_id` + policy `user_id = auth.uid()`.

## 4. Roadmap

1. **Foundation** ✅: auth, PWA, upload, page-wise extraction, OCR, headings, status, delete, settings.
2. ✅ AI learning: chunks + embeddings, hybrid search, page-cited Q&A, chapters/topics, Teaching Agent (step-by-step, buttons: explain again / example / deeper / continue).
3. ✅ Active learning: question generator, evaluator (progressive hints), flashcards, Anki CSV export.
4. ✅ Memory: FSRS, daily queue, analytics, weak topics, study planner.
5. ✅ Advanced: voice (browser speech + Whisper option), diagram explanation, knowledge graph.
6. ✅ Production: security tests, backups, monitoring, performance.

## 5. Infrastructure (₹0 start)

- GitHub Pages: frontend hosting.
- Supabase free: Postgres 500 MB, Storage 1 GB, Edge Functions. **1 GB storage ≈ 30–100 textbook PDFs** — bade books ke liye baad me paid ya PDF delete.
- Free Supabase project 1 hafta inactive rahe to pause hota hai (dashboard se Restore).
- AI: free tiers (upar). Device: OCR ke liye iPad/phone par app khula rakhna.

## 6. Security

- Supabase Auth (email+password, reset link). RLS har table par; storage folder = user id.
- Frontend me sirf publishable key. AI keys sirf Edge Function secrets me.
- Upload: .pdf extension + `%PDF-` magic bytes + 50 MB limit (client + bucket dono jagah).
- PDF ka text = **data**, kabhi instruction nahi: Phase 2 prompts me PDF text `<document>` tags me, system prompt alag; output JSON schema-validated.
- `textContent` only (no innerHTML) → XSS se bachav. Audit log: upload, process, delete.
- Rate limiting + quota: Edge Function me per-user counter (Phase 2).
- Malware scan: free option nahi; PDF browser ke pdf.js sandbox me hi khulti hai.

## 7. Tests

`node --test tests/` (pdf.js chahiye): page count, no silent skip, numbers preserved, OCR flagging, image count, table hint, headings, partial/failed status, file validation.
