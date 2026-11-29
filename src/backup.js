// Backup & restore of the user's own data (JSON). PDFs themselves and AI search memory (chunks) are not
// included: PDFs stay in Storage, chunks are rebuilt with "AI ke liye taiyaar karo".
import { sb, must, audit } from './supabase.js';
import { prepareRows, NATURAL } from './backuplogic.js';

export const TABLES = [
  ['sc_learning_preferences', 'user_id'], ['sc_documents', 'id'], ['sc_document_pages', 'id'], ['sc_document_headings', 'id'],
  ['sc_questions', 'id'], ['sc_tests', 'id'], ['sc_question_attempts', null], ['sc_flashcards', 'id'], ['sc_flashcard_reviews', null],
  ['sc_chat_sessions', 'id'], ['sc_chat_messages', null], ['sc_study_sessions', 'id'], ['sc_study_plans', 'user_id,day'],
  ['sc_concepts', 'id'], ['sc_concept_links', 'id'], ['sc_page_visuals', 'id'],
];
async function readAll(table) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const rows = must(await sb.from(table).select('*').range(from, from + 999));
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

export async function exportAll(onStep) {
  const data = {};
  for (const [t] of TABLES) { onStep?.(t); data[t] = await readAll(t); }
  audit('backup.export', null, null, Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length])));
  return { app: 'study-companion', version: 1, exported_at: new Date().toISOString(), data };
}

export async function restoreAll(backup, uid, onStep) {
  if (backup?.app !== 'study-companion' || !backup.data) throw new Error('Ye Study Companion ki backup file nahi hai');
  const report = {};
  for (const [t, pk] of TABLES) {
    const rows = backup.data[t];
    if (!rows?.length) continue;
    onStep?.(t);
    let existing = new Set();
    if (NATURAL[t]) {
      const cur = await readAll(t);
      existing = new Set(cur.map((r) => NATURAL[t].map((c) => String(r[c])).join('|')));
    }
    const prepared = prepareRows(t, rows, uid, existing);
    let done = 0;
    for (let i = 0; i < prepared.length; i += 300) {
      const part = prepared.slice(i, i + 300);
      const q = pk ? sb.from(t).upsert(part, { onConflict: pk, ignoreDuplicates: true }) : sb.from(t).insert(part);
      must(await q);
      done += part.length;
    }
    report[t] = done;
  }
  audit('backup.restore', null, null, report);
  return report;
}
