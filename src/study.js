// Phase 3 data layer: question bank, tests, attempts, flashcards (FSRS), Anki export/import.
import { sb, must, audit } from './supabase.js';
import { review } from './fsrs.js';
import { gradeLocal, scoreTest, toAnkiTxt, toCsv, parseImport } from './studylogic.js';
export { gradeLocal, scoreTest, toAnkiTxt, toCsv, parseImport };

export async function callStudy(body) {
  const { data, error } = await sb.functions.invoke('sc-study', { body });
  if (error) {
    let msg = error.message;
    try { const j = await error.context?.json?.(); if (j?.error) msg = j.error; } catch {}
    if (/Failed to send|fetch/i.test(msg)) msg = 'Internet ya server se connection nahi hua. Dobara try karo.';
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

// ---------- Questions ----------
export const TYPE_LABEL = { mcq: 'MCQ (single best)', multi: 'Multiple correct', tf: 'True/False', fill: 'Fill in the blank',
  oneliner: 'One-liner', viva: 'Viva', case: 'Clinical case', why: 'Why / How' };
export const AUTO_GRADED = ['mcq', 'multi', 'tf', 'case'];

export async function questionBank(docId, pf, pt, types, onlyPyq = false) {
  let q = sb.from('sc_questions').select('*').eq('document_id', docId);
  if (pf) q = q.or(`page_number.is.null,and(page_number.gte.${pf},page_number.lte.${pt})`);
  if (types?.length) q = q.in('type', types);
  if (onlyPyq) q = q.eq('source', 'pyq');
  return must(await q.limit(1000));
}
export const generateQuestions = (p) => callStudy({ action: 'gen_questions', ...p });
export const evalAnswer = (question_id, answer) => callStudy({ action: 'eval_answer', question_id, answer });

export async function createTest(row) { return must(await sb.from('sc_tests').insert(row).select().single()); }
export async function getTest(id) { return must(await sb.from('sc_tests').select('*').eq('id', id).single()); }
export async function listTests() { return must(await sb.from('sc_tests').select('*').order('started_at', { ascending: false }).limit(20)); }
export async function questionsByIds(ids) {
  if (!ids.length) return [];
  const rows = must(await sb.from('sc_questions').select('*').in('id', ids));
  const m = new Map(rows.map((r) => [r.id, r]));
  return ids.map((i) => m.get(i)).filter(Boolean);
}
export async function saveAttempts(rows) { if (rows.length) must(await sb.from('sc_question_attempts').insert(rows)); }
export async function testAttempts(testId) { return must(await sb.from('sc_question_attempts').select('*').eq('test_id', testId)); }
export async function finishTest(id, s) {
  must(await sb.from('sc_tests').update({ finished_at: new Date().toISOString(), score: s.score, max_score: s.max, correct: s.correct, wrong: s.wrong, skipped: s.skipped }).eq('id', id));
  audit('test.finish', 'test', id, s);
}
export async function toggleBookmark(q) {
  must(await sb.from('sc_questions').update({ bookmarked: !q.bookmarked }).eq('id', q.id));
  q.bookmarked = !q.bookmarked; return q.bookmarked;
}
export async function wrongNotebook() {
  const att = must(await sb.from('sc_question_attempts').select('question_id,verdict,created_at').order('created_at', { ascending: false }).limit(1000));
  const latest = new Map();
  for (const a of att) if (!latest.has(a.question_id)) latest.set(a.question_id, a.verdict);
  const misses = new Map();
  for (const a of att) if (a.verdict === 'wrong' || a.verdict === 'partial') misses.set(a.question_id, (misses.get(a.question_id) || 0) + 1);
  const ids = [...misses.keys()].slice(0, 200);
  const qs = await questionsByIds(ids);
  return qs.map((q) => ({ ...q, misses: misses.get(q.id), fixed: latest.get(q.id) === 'correct' }));
}
export async function bookmarks() { return must(await sb.from('sc_questions').select('*').eq('bookmarked', true).order('created_at', { ascending: false }).limit(300)); }

// ---------- Flashcards ----------
export const CARD_LABEL = { qa: 'Sawal-Jawab', cloze: 'Cloze (khaali jagah)', clinical: 'Clinical', comparison: 'Comparison', numeric: 'Number/Value', image: 'Image' };
export const generateCards = (p) => callStudy({ action: 'gen_cards', ...p });
export async function cardStats() {
  const now = new Date().toISOString();
  const [{ count: total }, { count: due }, { count: fresh }] = await Promise.all([
    sb.from('sc_flashcards').select('id', { count: 'exact', head: true }).eq('suspended', false),
    sb.from('sc_flashcards').select('id', { count: 'exact', head: true }).eq('suspended', false).neq('state', 'new').lte('due', now),
    sb.from('sc_flashcards').select('id', { count: 'exact', head: true }).eq('suspended', false).eq('state', 'new'),
  ]);
  return { total: total || 0, due: due || 0, fresh: fresh || 0 };
}
export async function dueCards(limitNew = 20) {
  const now = new Date().toISOString();
  const due = must(await sb.from('sc_flashcards').select('*').eq('suspended', false).neq('state', 'new').lte('due', now).order('due').limit(200));
  const fresh = must(await sb.from('sc_flashcards').select('*').eq('suspended', false).eq('state', 'new').order('created_at').limit(limitNew));
  return [...due, ...fresh]; // pehle overdue revision, phir naye cards
}
export async function listCards({ search = '', tag = '' } = {}) {
  let q = sb.from('sc_flashcards').select('*').order('created_at', { ascending: false }).limit(500);
  if (search) q = q.or(`front.ilike.%${search.replace(/[%,()]/g, ' ')}%,back.ilike.%${search.replace(/[%,()]/g, ' ')}%`);
  if (tag) q = q.contains('tags', [tag]);
  return must(await q);
}
export async function rateCard(card, rating, timeMs) {
  const { card: c, log } = review(card, rating);
  must(await sb.from('sc_flashcards').update({ state: c.state, due: c.due, stability: c.stability, difficulty: c.difficulty,
    reps: c.reps, lapses: c.lapses, last_review: c.last_review }).eq('id', card.id));
  must(await sb.from('sc_flashcard_reviews').insert({ card_id: card.id, rating, state_before: log.state_before, elapsed_days: log.elapsed_days,
    scheduled_days: log.scheduled_days, stability: log.stability, difficulty: log.difficulty, time_ms: timeMs ?? null }));
  return c;
}
export async function saveCard(card) {
  const row = { type: card.type, front: card.front.trim(), back: (card.back || '').trim(), tags: card.tags || [] };
  if (card.id) return must(await sb.from('sc_flashcards').update(row).eq('id', card.id).select().single());
  return must(await sb.from('sc_flashcards').insert({ ...row, source: 'user' }).select().single());
}
export async function deleteCard(id) { must(await sb.from('sc_flashcards').delete().eq('id', id)); }

export async function importCards(cards) {
  let added = 0;
  for (let i = 0; i < cards.length; i += 200) {
    const res = must(await sb.from('sc_flashcards').upsert(cards.slice(i, i + 200), { onConflict: 'user_id,front_key', ignoreDuplicates: true }).select('id'));
    added += res.length;
  }
  audit('cards.import', 'flashcards', null, { tried: cards.length, added });
  return added;
}
export function download(name, text, mime = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type: mime + ';charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ---------- Overview numbers (only real data) ----------
export async function practiceStats() {
  const att = must(await sb.from('sc_question_attempts').select('verdict').limit(5000));
  const done = att.filter((a) => a.verdict !== 'skipped');
  const correct = done.filter((a) => a.verdict === 'correct').length + 0.5 * done.filter((a) => a.verdict === 'partial').length;
  return { attempted: done.length, accuracy: done.length ? Math.round((correct / done.length) * 100) : null };
}
