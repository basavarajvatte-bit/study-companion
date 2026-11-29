// Phase 4 — Performance Analyst + Revision planner. Pure, deterministic code (no AI), unit-tested.
import { retrievability } from './fsrs.js';

const DAY = 86400000;
export const verdictScore = (v) => (v === 'correct' ? 1 : v === 'partial' ? 0.5 : 0);

/** topics: [{key, document_id, title, page_from, page_to, doc_title}] → find topic for a page. */
export function topicIndex(topics) {
  const byDoc = new Map();
  for (const t of topics) { if (!byDoc.has(t.document_id)) byDoc.set(t.document_id, []); byDoc.get(t.document_id).push(t); }
  return (docId, page) => {
    const list = byDoc.get(docId);
    if (!list || !page) return null;
    let best = null;
    for (const t of list) if (page >= t.page_from && page <= t.page_to && (!best || t.page_to - t.page_from < best.page_to - best.page_from)) best = t;
    return best;
  };
}

/**
 * attempts: [{verdict, time_ms, created_at, q: {document_id, page_number, type}}]
 * cards:    [{document_id, page_number, state, stability, last_review, lapses, reps}]
 * studied:  [{document_id, page_from, page_to, at}]  (teach sessions)
 */
export function topicStats(topics, attempts, cards, studied, now = new Date()) {
  const find = topicIndex(topics);
  const S = new Map(topics.map((t) => [t.key, { ...t, att: [], cards: [], studiedAt: null }]));
  for (const a of attempts) { const t = find(a.q?.document_id, a.q?.page_number); if (t && a.verdict !== 'skipped') S.get(t.key).att.push(a); }
  for (const c of cards) { const t = find(c.document_id, c.page_number); if (t) S.get(t.key).cards.push(c); }
  for (const s of studied) {
    for (const t of topics) if (t.document_id === s.document_id && s.page_from >= t.page_from && s.page_from <= t.page_to) {
      const x = S.get(t.key); if (!x.studiedAt || s.at > x.studiedAt) x.studiedAt = s.at;
    }
  }
  const out = [];
  for (const x of S.values()) {
    x.att.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    const recent = x.att.slice(-10);
    const accuracy = recent.length ? recent.reduce((s, a) => s + verdictScore(a.verdict), 0) / recent.length : null;
    const reviewed = x.cards.filter((c) => c.reps > 0 && c.last_review && c.stability > 0);
    const rets = reviewed.map((c) => retrievability((now - new Date(c.last_review)) / DAY, c.stability));
    const retention = rets.length ? rets.reduce((a, b) => a + b, 0) / rets.length : null;
    const objTimes = x.att.filter((a) => ['mcq', 'multi', 'tf', 'case'].includes(a.q?.type) && a.time_ms > 0).map((a) => a.time_ms);
    const times = [x.att.at(-1)?.created_at, ...reviewed.map((c) => c.last_review), x.studiedAt].filter(Boolean).map((d) => new Date(d).getTime());
    const last = times.length ? Math.max(...times) : null;
    // Honest mastery: only with enough evidence (>=3 answers or >=3 reviewed cards)
    const hasQ = recent.length >= 3, hasC = rets.length >= 3;
    const mastery = hasQ && hasC ? 0.6 * accuracy + 0.4 * retention : hasQ ? accuracy : hasC ? retention : null;
    const idle = last ? (now - last) / DAY : null;
    let status = 'new';
    if (last) status = 'learning';
    if ((hasQ && accuracy < 0.6) || (hasC && retention < 0.7)) status = 'weak';
    if (idle != null && idle > 14 && ((retention != null && retention < 0.6) || (accuracy != null && accuracy < 0.7) || mastery == null)) status = 'forgotten';
    if (mastery != null && mastery >= 0.8 && status === 'learning') status = 'strong';
    out.push({ key: x.key, document_id: x.document_id, doc_title: x.doc_title, title: x.title, page_from: x.page_from, page_to: x.page_to,
      attempts: x.att.length, accuracy, retention, cards: x.cards.length, reviewed: reviewed.length,
      lapses: x.cards.reduce((s, c) => s + (c.lapses || 0), 0), avgTimeSec: objTimes.length ? Math.round(objTimes.reduce((a, b) => a + b, 0) / objTimes.length / 1000) : null,
      last, idleDays: idle == null ? null : Math.floor(idle), studied: !!x.studiedAt, mastery, status });
  }
  return out;
}

export function overall(stats) {
  const tested = stats.filter((s) => s.mastery != null);
  return {
    topics: stats.length,
    tested: tested.length,
    mastery: tested.length ? tested.reduce((a, s) => a + s.mastery, 0) / tested.length : null,
    coverage: stats.length ? tested.length / stats.length : 0,
    weak: stats.filter((s) => s.status === 'weak'),
    forgotten: stats.filter((s) => s.status === 'forgotten'),
    strong: stats.filter((s) => s.status === 'strong'),
  };
}

const ymd = (d) => { const x = new Date(d.getTime() + 5.5 * 3600e3); return x.toISOString().slice(0, 10); }; // IST din
export { ymd };
export function streak(activeDays, now = new Date()) {
  const set = new Set(activeDays);
  let n = 0, d = new Date(now);
  if (!set.has(ymd(d))) d = new Date(d.getTime() - DAY); // aaj abhi nahi padha to kal se gino
  while (set.has(ymd(d))) { n++; d = new Date(d.getTime() - DAY); }
  return n;
}

/**
 * Daily plan. Overdue revision first (never skipped), then weak → forgotten → new content.
 * Close to the exam: fewer new topics, more mixed tests.
 */
export function planDay({ minutes = 60, due = 0, fresh = 0, stats = [], examDate = null, now = new Date() }) {
  const items = [];
  let left = Math.max(10, minutes);
  const add = (it) => { items.push({ id: `${it.kind}-${items.length}`, done: false, ...it }); left -= it.minutes; };
  const daysToExam = examDate ? Math.ceil((new Date(examDate + 'T23:59:59+05:30') - now) / DAY) : null;
  const nearExam = daysToExam != null && daysToExam >= 0 && daysToExam <= 7;

  const cardCount = due + Math.min(fresh, nearExam ? 0 : 20);
  if (cardCount > 0) {
    const m = Math.max(5, Math.ceil(cardCount * 0.3)); // ~18 sec per card
    add({ kind: 'review', title: `${due} revision cards${!nearExam && fresh ? ` + ${Math.min(fresh, 20)} naye` : ''}`, minutes: Math.min(m, Math.max(5, Math.round(minutes * 0.5))), href: '#/review',
      why: due ? 'Overdue revision sabse pehle — warna bhoolne lagoge' : 'Naye cards yaad karne ke liye' });
  }
  const weak = stats.filter((s) => s.status === 'weak').sort((a, b) => (a.mastery ?? 0) - (b.mastery ?? 0));
  for (const s of weak.slice(0, 3)) {
    if (left < 10) break;
    add({ kind: 'weak', title: s.title, doc_title: s.doc_title, document_id: s.document_id, page_from: s.page_from, page_to: s.page_to, minutes: 15,
      why: `Kamzor topic (${s.accuracy != null ? Math.round(s.accuracy * 100) + '% sahi' : 'cards bhool rahe ho'}) — dobara samjho + 10 sawal` });
  }
  for (const s of stats.filter((x) => x.status === 'forgotten').slice(0, 2)) {
    if (left < 10) break;
    add({ kind: 'forgotten', title: s.title, doc_title: s.doc_title, document_id: s.document_id, page_from: s.page_from, page_to: s.page_to, minutes: 10,
      why: `${s.idleDays} din se nahi dekha — jaldi revise karo` });
  }
  if (nearExam && left >= 20) add({ kind: 'mock', title: `Mixed mock test (exam ${daysToExam} din me)`, minutes: Math.min(45, left), href: '#/tests', why: 'Exam paas hai — timed practice' });
  const fresh2 = stats.filter((s) => s.status === 'new');
  for (const s of fresh2.slice(0, nearExam ? 1 : 4)) {
    if (left < 15) break;
    add({ kind: 'new', title: s.title, doc_title: s.doc_title, document_id: s.document_id, page_from: s.page_from, page_to: s.page_to, minutes: Math.min(25, left),
      why: 'Naya topic — AI Tutor se padho, phir check-questions' });
  }
  if (left >= 10) add({ kind: 'mock', title: 'Mixed practice test', minutes: left, href: '#/tests', why: 'Bacha hua time — padhe hue topics ka practice' });
  return { items, daysToExam };
}
