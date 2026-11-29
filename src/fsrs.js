// FSRS-5 spaced repetition scheduler.
// Ported from OpenTutor apps/api/services/spaced_repetition/fsrs.py (MIT, © 2026 Zijin Zhang).
// Modifications: JavaScript port; "Again" and first "Hard" re-show the card within the same session
// (10 min / 1 h) instead of next day, so recall is practised before leaving; interval preview helper.

export const W = [
  0.4, 0.6, 2.4, 5.8,
  4.93, 0.94, 0.86, 0.01,
  1.49, 0.14, 0.94,
  2.18, 0.05, 0.34, 1.26,
  0.29, 2.61,
  0.0, 0.0, 0.0,
  1.0,
];
const DAY = 86400000;
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);

const initS = (g) => Math.max(W[g - 1], 0.1);
const initD = (g) => clamp(W[4] - Math.exp(W[5] * (g - 1)) + 1, 1, 10);
function nextD(d, g) {
  const nd = d + (-W[6] * (g - 3)) * (10 - d) / 9;
  return clamp(W[7] * initD(4) + (1 - W[7]) * nd, 1, 10);
}
function nextS(d, s, r, g) {
  if (g === 1) return Math.max(W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp((1 - r) * W[14]), 0.1);
  const hard = g === 2 ? W[15] : 1, easy = g === 4 ? W[16] : 1;
  return Math.max(s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp((1 - r) * W[10]) - 1) * hard * easy), 0.1);
}
export function retrievability(elapsedDays, s) {
  if (s <= 0) return 0;
  const decay = W[20];
  return Math.pow(1 + elapsedDays / (9 * decay * s), -decay);
}

/** card: {state, stability, difficulty, reps, lapses, last_review}. Returns {card, log}. */
export function review(card, rating, now = new Date()) {
  if (![1, 2, 3, 4].includes(rating)) throw new Error('rating 1-4');
  const c = { ...card };
  const last = c.last_review ? new Date(c.last_review) : null;
  const elapsed = last ? Math.max((now - last) / DAY, 0) : 0;
  const before = c.state;
  if (c.state === 'new' || !c.reps) {
    c.difficulty = initD(rating);
    c.stability = initS(rating);
    c.state = rating < 3 ? 'learning' : 'review';
  } else {
    const r = retrievability(elapsed, c.stability);
    const nd = nextD(c.difficulty, rating);
    const ns = elapsed < 1 ? c.stability : nextS(c.difficulty, c.stability, r, rating); // same-day: no inflation
    c.difficulty = nd; c.stability = ns;
    if (rating === 1) { c.lapses = (c.lapses || 0) + 1; c.state = 'relearning'; } else c.state = 'review';
  }
  c.reps = (c.reps || 0) + 1;
  c.last_review = now.toISOString();
  let days;
  if (rating === 1) days = 10 / 1440;                         // 10 minute baad dobara
  else if (c.state === 'learning') days = rating === 2 ? 1 / 24 : 1; // Hard pehli baar: 1 ghante baad
  else days = Math.max(1, Math.round(c.stability));
  c.due = new Date(now.getTime() + days * DAY).toISOString();
  return { card: c, log: { rating, state_before: before, elapsed_days: elapsed, scheduled_days: days, stability: c.stability, difficulty: c.difficulty } };
}

export function previewIntervals(card, now = new Date()) {
  return [1, 2, 3, 4].map((g) => review(card, g, now).log.scheduled_days);
}

export function fmtInterval(days) {
  if (days < 1 / 24) return `${Math.round(days * 1440)} min`;
  if (days < 1) return `${Math.round(days * 24)} ghanta`;
  if (days < 30) return `${Math.round(days)} din`;
  if (days < 365) return `${Math.round(days / 30)} mahina`;
  return `${(days / 365).toFixed(1)} saal`;
}
