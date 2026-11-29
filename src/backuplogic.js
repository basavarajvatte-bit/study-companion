// Pure restore helpers (unit-tested).
// generated / identity columns that must not be sent back on restore
export const STRIP = { sc_questions: ['stem_key'], sc_flashcards: ['front_key'], sc_concepts: ['name_key'],
  sc_question_attempts: ['id'], sc_flashcard_reviews: ['id'], sc_chat_messages: ['id'] };
// natural keys for identity tables (to avoid duplicates when restoring twice)
export const NATURAL = { sc_question_attempts: ['question_id', 'created_at'], sc_flashcard_reviews: ['card_id', 'reviewed_at'], sc_chat_messages: ['session_id', 'created_at', 'role'] };

/** Pure: prepare rows of one table for restore into account `uid`. Exported for tests. */
export function prepareRows(table, rows, uid, existingKeys = new Set()) {
  const strip = STRIP[table] || [];
  const nat = NATURAL[table];
  const out = [];
  for (const r of rows || []) {
    const x = { ...r, user_id: uid };
    for (const c of strip) delete x[c];
    if (table === 'sc_documents') { x.index_status = 'none'; x.pages_indexed = 0; x.chunks_count = 0; }
    if (nat) { const k = nat.map((c) => String(r[c])).join('|'); if (existingKeys.has(k)) continue; existingKeys.add(k); }
    out.push(x);
  }
  return out;
}

