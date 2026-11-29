import test from 'node:test';
import assert from 'node:assert/strict';
import { review, previewIntervals, retrievability, fmtInterval } from '../src/fsrs.js';

const fresh = { state: 'new', stability: 0, difficulty: 5, reps: 0, lapses: 0, last_review: null };
const t0 = new Date('2026-12-01T09:00:00Z');

test('new card: Again soon, Good/Easy go further', () => {
  const iv = previewIntervals(fresh, t0);
  assert.ok(iv[0] < 0.01);                 // Again → 10 min
  assert.ok(iv[1] < 1);                    // Hard → 1 h
  assert.equal(iv[2], 2);                  // Good → round(2.4)
  assert.equal(iv[3], 6);                  // Easy → round(5.8)
});

test('successful reviews grow the interval; lapse resets', () => {
  let c = review(fresh, 3, t0).card;
  let t = new Date(c.due);
  const r2 = review(c, 3, t); c = r2.card;
  assert.ok(r2.log.scheduled_days > 2, String(r2.log.scheduled_days));
  t = new Date(c.due);
  const r3 = review(c, 3, t);
  assert.ok(r3.log.scheduled_days > r2.log.scheduled_days);
  const lapse = review(r3.card, 1, new Date(r3.card.due));
  assert.equal(lapse.card.state, 'relearning');
  assert.equal(lapse.card.lapses, 1);
  assert.ok(lapse.card.stability < r3.card.stability);
});

test('difficulty moves with rating and stays in 1..10', () => {
  let c = review(fresh, 3, t0).card;
  const hard = review(c, 2, new Date(c.due)).card;
  const easy = review(c, 4, new Date(c.due)).card;
  assert.ok(hard.difficulty > easy.difficulty);
  for (let i = 0, x = c; i < 30; i++) { x = review(x, 1, new Date(x.due)).card; assert.ok(x.difficulty <= 10 && x.difficulty >= 1); }
});

test('same-day review does not inflate stability', () => {
  const c = review(fresh, 3, t0).card;
  const again = review(c, 4, new Date(t0.getTime() + 3600e3)).card;
  assert.equal(again.stability, c.stability);
});

test('retrievability ~90% at t = S', () => {
  assert.ok(Math.abs(retrievability(10, 10) - 0.9) < 0.001);
  assert.equal(fmtInterval(10 / 1440), '10 min');
  assert.equal(fmtInterval(3), '3 din');
});
