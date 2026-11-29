// Pure validation for AI-generated questions and flashcards (unit-tested in Node).
export const Q_TYPES = ['mcq', 'multi', 'tf', 'fill', 'oneliner', 'viva', 'case', 'why'] as const;
export const CARD_TYPES = ['qa', 'cloze', 'clinical', 'comparison', 'numeric'] as const;
const DIFF = ['easy', 'medium', 'hard'];
const s = (x: unknown, n: number) => String(x ?? '').trim().slice(0, n);
export const key = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 200);

export type QIn = Record<string, unknown>;
export type QOut = {
  type: string; stem: string; options: string[] | null; answer: unknown; explanation: string;
  difficulty: string; topic: string | null; page_number: number | null; objective: string | null; source: string;
};

export function cleanQuestion(q: QIn, allowedPages: Set<number>, allowedTypes: string[], source = 'ai'): QOut | null {
  let type = s(q.type, 20).toLowerCase();
  if (type === 'sba' || type === 'single') type = 'mcq';
  if (type === 'truefalse' || type === 'true_false') type = 'tf';
  if (!(Q_TYPES as readonly string[]).includes(type)) return null;
  if (allowedTypes.length && !allowedTypes.includes(type) && !(type === 'case' && allowedTypes.includes('mcq'))) return null;
  const stem = s(q.stem ?? q.question, 4000);
  if (stem.length < 8) return null;
  let options: string[] | null = null;
  let answer: unknown = q.answer;
  const hasOpts = Array.isArray(q.options) && (q.options as unknown[]).length > 0;
  if (type === 'mcq' || type === 'multi' || (type === 'case' && hasOpts)) {
    if (!hasOpts) return null;
    options = (q.options as unknown[]).map((o) => s(o, 500).replace(/^[A-Ea-e][).:]\s+/, '')).filter(Boolean);
    if (options.length < 3 || options.length > 6 || new Set(options.map((o) => o.toLowerCase())).size !== options.length) return null;
    const toIdx = (a: unknown) => {
      if (typeof a === 'number') return a;
      const t = String(a).trim();
      if (/^[A-F]$/i.test(t)) return t.toUpperCase().charCodeAt(0) - 65;
      if (/^\d+$/.test(t)) return parseInt(t, 10);
      return options!.findIndex((o) => o.toLowerCase() === t.toLowerCase());
    };
    if (type === 'multi') {
      const arr = (Array.isArray(answer) ? answer : [answer]).map(toIdx);
      const uniq = [...new Set(arr)].filter((i) => i >= 0 && i < options!.length).sort();
      if (uniq.length < 1 || uniq.length !== arr.length) return null;
      answer = uniq;
    } else {
      const i = toIdx(Array.isArray(answer) ? answer[0] : answer);
      if (!(i >= 0 && i < options.length)) return null;
      answer = i;
    }
  } else if (type === 'tf') {
    const t = String(answer).trim().toLowerCase();
    if (['true', 't', 'sahi', 'yes', '1'].includes(t)) answer = true;
    else if (['false', 'f', 'galat', 'no', '0'].includes(t)) answer = false;
    else return null;
  } else {
    answer = s(answer, 3000);
    if (!answer) return null;
  }
  const page = parseInt(String(q.page ?? q.page_number ?? ''), 10);
  const diff = s(q.difficulty, 10).toLowerCase();
  return {
    type, stem, options, answer,
    explanation: s(q.explanation, 3000),
    difficulty: DIFF.includes(diff) ? diff : 'medium',
    topic: s(q.topic, 200) || null,
    page_number: allowedPages.has(page) ? page : null,   // never keep an invented page number
    objective: s(q.objective, 300) || null,
    source,
  };
}

export type CardOut = { type: string; front: string; back: string; tags: string[]; page_number: number | null };
export function cleanCard(c: QIn, allowedPages: Set<number>): CardOut | null {
  let type = s(c.type, 20).toLowerCase();
  if (!(CARD_TYPES as readonly string[]).includes(type)) type = 'qa';
  const front = s(c.front, 2000), back = s(c.back, 4000);
  if (front.length < 3) return null;
  if (type === 'cloze') { if (!/\{\{c\d+::.+?\}\}/.test(front)) return null; }
  else if (!back) return null;
  const tags = (Array.isArray(c.tags) ? c.tags : []).map((t) => s(t, 40).replace(/\s+/g, '_')).filter(Boolean).slice(0, 6);
  const page = parseInt(String(c.page ?? c.page_number ?? ''), 10);
  return { type, front, back, tags, page_number: allowedPages.has(page) ? page : null };
}

export function dedupe<T>(items: T[], getText: (x: T) => string, existing: Set<string>): T[] {
  const seen = new Set(existing);
  const out: T[] = [];
  for (const it of items) { const k = key(getText(it)); if (!k || seen.has(k)) continue; seen.add(k); out.push(it); }
  return out;
}
