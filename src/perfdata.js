// Loads everything the Performance Analyst + Planner need (all through RLS, only own data).
import { sb, must } from './supabase.js';
import { listDocuments, getHeadings } from './docs.js';
import { topicsFromHeadings } from './ai.js';
import { topicStats, overall, streak, ymd } from './analytics.js';

export async function loadPerformance() {
  const docs = (await listDocuments()).filter((d) => d.page_count);
  const heads = await Promise.all(docs.map((d) => getHeadings(d.id)));
  const topics = docs.flatMap((d, i) => topicsFromHeadings(heads[i], d.page_count).map((t, k) => ({ ...t, key: `${d.id}:${k}`, document_id: d.id, doc_title: d.title })));
  const [att, cards, teach, sessions, reviews, prefs] = await Promise.all([
    sb.from('sc_question_attempts').select('verdict,time_ms,created_at,question_id').order('created_at').limit(5000).then(must),
    sb.from('sc_flashcards').select('document_id,page_number,state,stability,last_review,lapses,reps,due,suspended').limit(5000).then(must),
    sb.from('sc_chat_sessions').select('document_id,state,updated_at').eq('kind', 'teach').limit(1000).then(must),
    sb.from('sc_study_sessions').select('day,seconds,kind').gte('day', ymd(new Date(Date.now() - 90 * 86400000))).limit(5000).then(must),
    sb.from('sc_flashcard_reviews').select('reviewed_at').gte('reviewed_at', new Date(Date.now() - 90 * 86400000).toISOString()).limit(10000).then(must),
    sb.from('sc_learning_preferences').select('*').maybeSingle().then(must),
  ]);
  const qids = [...new Set(att.map((a) => a.question_id))];
  const qs = [];
  for (let i = 0; i < qids.length; i += 200) qs.push(...must(await sb.from('sc_questions').select('id,document_id,page_number,type').in('id', qids.slice(i, i + 200))));
  const qm = new Map(qs.map((q) => [q.id, q]));
  const attempts = att.map((a) => ({ ...a, q: qm.get(a.question_id) }));
  const studied = teach.map((t) => ({ document_id: t.document_id, page_from: t.state?.page_from, page_to: t.state?.page_to, at: t.updated_at }));
  const stats = topicStats(topics, attempts, cards.filter((c) => !c.suspended), studied);
  const active = new Set([...sessions.filter((s) => s.seconds >= 60).map((s) => s.day), ...attempts.map((a) => ymd(new Date(a.created_at))), ...reviews.map((r) => ymd(new Date(r.reviewed_at)))]);
  const perDay = new Map();
  for (const s of sessions) perDay.set(s.day, (perDay.get(s.day) || 0) + s.seconds);
  const done = attempts.filter((a) => a.verdict !== 'skipped');
  const acc = done.length ? done.reduce((s, a) => s + (a.verdict === 'correct' ? 1 : a.verdict === 'partial' ? 0.5 : 0), 0) / done.length : null;
  const objT = done.filter((a) => ['mcq', 'multi', 'tf', 'case'].includes(a.q?.type) && a.time_ms > 0).map((a) => a.time_ms);
  const reviewedCards = stats.reduce((s, t) => s + t.reviewed, 0);
  const retVals = stats.filter((t) => t.retention != null);
  const now = new Date().toISOString();
  return {
    docs, topics, stats, o: overall(stats), prefs: prefs || {},
    totals: {
      attempted: done.length, accuracy: acc, avgSec: objT.length ? Math.round(objT.reduce((a, b) => a + b, 0) / objT.length / 1000) : null,
      retention: retVals.length ? retVals.reduce((s, t) => s + t.retention * t.reviewed, 0) / Math.max(1, reviewedCards) : null,
      studySec: sessions.reduce((s, x) => s + x.seconds, 0), weekSec: sessions.filter((s) => s.day >= ymd(new Date(Date.now() - 6 * 86400000))).reduce((a, x) => a + x.seconds, 0),
      streak: streak([...active]), perDay,
      due: cards.filter((c) => !c.suspended && c.state !== 'new' && c.due <= now).length, fresh: cards.filter((c) => !c.suspended && c.state === 'new').length,
    },
  };
}
