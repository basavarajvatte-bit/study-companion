// Pure logic (no network) — unit-tested in tests/study.test.mjs
const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
/** Deterministic grading for objective types; returns null when AI grading is needed. */
export function gradeLocal(q, ans) {
  if (ans === undefined || ans === null || ans === '' || (Array.isArray(ans) && !ans.length)) return 'skipped';
  if (q.type === 'mcq' || (q.type === 'case' && Array.isArray(q.options))) return Number(ans) === Number(q.answer) ? 'correct' : 'wrong';
  if (q.type === 'multi') {
    const a = [...ans].map(Number).sort().join(','), k = [...q.answer].map(Number).sort().join(',');
    return a === k ? 'correct' : 'wrong';
  }
  if (q.type === 'tf') return Boolean(ans) === Boolean(q.answer) ? 'correct' : 'wrong';
  if (q.type === 'fill' && norm(ans) && norm(ans) === norm(q.answer)) return 'correct';
  return null;
}
export function scoreTest(verdicts, negative = 0) {
  let score = 0, correct = 0, wrong = 0, skipped = 0, partial = 0;
  for (const v of verdicts) {
    if (v === 'correct') { score += 1; correct++; }
    else if (v === 'partial') { score += 0.5; partial++; }
    else if (v === 'wrong') { score -= negative; wrong++; }
    else skipped++;
  }
  return { score: Math.round(score * 100) / 100, max: verdicts.length, correct, wrong, skipped, partial };
}

// Anki import file: tab-separated with header lines (Anki 2.1.55+ understands these).
export function toAnkiTxt(cards) {
  const esc = (s) => String(s ?? '').replace(/\t/g, ' ').replace(/\r?\n/g, '<br>');
  const lines = ['#separator:tab', '#html:true', '#notetype column:1', '#tags column:4'];
  for (const c of cards) {
    const tags = [...(c.tags || []), 'study_companion', c.page_number ? `p${c.page_number}` : ''].filter(Boolean).join(' ');
    if (c.type === 'cloze') lines.push(['Cloze', esc(c.front), esc(c.back), tags].join('\t'));
    else lines.push(['Basic', esc(c.front), esc(c.back), tags].join('\t'));
  }
  return lines.join('\n') + '\n';
}
export function toCsv(cards) {
  const q = (s) => '"' + String(s ?? '').replace(/"/g, '""') + '"';
  return ['front,back,type,tags,page', ...cards.map((c) => [q(c.front), q(c.back), c.type, q((c.tags || []).join(' ')), c.page_number ?? ''].join(','))].join('\n') + '\n';
}
/** Parse Anki/Quizlet style text: front<TAB>back[<TAB>tags] or front,back CSV. Skips # header lines. */
export function parseImport(text) {
  const out = [];
  for (const raw of String(text).split(/\r?\n/)) {
    if (!raw.trim() || raw.startsWith('#') || /^"?front"?\s*[,\t]\s*"?back/i.test(raw)) continue;
    let cols = raw.split('\t');
    if (cols.length < 2) { const m = raw.match(/^"((?:[^"]|"")*)"\s*,\s*"((?:[^"]|"")*)"/) || raw.match(/^([^,]+),(.+)$/); if (!m) continue; cols = [m[1].replace(/""/g, '"'), m[2].replace(/""/g, '"')]; }
    let [a, b, c, d] = cols.map((x) => x.replace(/<br\s*\/?>/gi, '\n').trim());
    let type = 'qa';
    if (/^(basic|cloze)$/i.test(a) && cols.length >= 3) { type = /cloze/i.test(a) ? 'cloze' : 'qa'; [a, b, c] = [b, c, d]; }
    if (/\{\{c\d+::/.test(a)) type = 'cloze';
    if (!a || (!b && type !== 'cloze')) continue;
    out.push({ type, front: a.slice(0, 2000), back: (b || '').slice(0, 4000), tags: (c || '').split(/\s+/).filter(Boolean).slice(0, 6), source: 'import' });
  }
  return out;
}
