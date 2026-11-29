import test from 'node:test';
import assert from 'node:assert/strict';
import { topicStats, overall, streak, planDay, ymd } from '../src/analytics.js';

const now = new Date('2026-12-10T10:00:00+05:30');
const days = (n) => new Date(now.getTime() - n * 86400000).toISOString();
const topics = [
  { key: 'd:0', document_id: 'd', doc_title: 'NEURO', title: 'Stroke', page_from: 1, page_to: 5 },
  { key: 'd:1', document_id: 'd', doc_title: 'NEURO', title: 'Epilepsy', page_from: 6, page_to: 9 },
  { key: 'd:2', document_id: 'd', doc_title: 'NEURO', title: 'Parkinson', page_from: 10, page_to: 12 },
  { key: 'd:3', document_id: 'd', doc_title: 'NEURO', title: 'Myasthenia', page_from: 13, page_to: 15 },
];
const att = (page, verdict, ago = 1, type = 'mcq') => ({ verdict, time_ms: 20000, created_at: days(ago), q: { document_id: 'd', page_number: page, type } });

test('weak / strong / new / forgotten / insufficient data', () => {
  const attempts = [
    att(2, 'wrong'), att(3, 'wrong'), att(4, 'correct'), att(2, 'partial'),            // Stroke 37.5% → weak
    att(7, 'correct'), att(8, 'correct'), att(6, 'correct'), att(7, 'correct'),       // Epilepsy 100% → strong
    att(14, 'wrong', 30), att(14, 'partial', 30),                                      // Myasthenia: 2 attempts only, 30 days ago
  ];
  const s = topicStats(topics, attempts, [], [], now);
  const by = Object.fromEntries(s.map((x) => [x.title, x]));
  assert.equal(by.Stroke.status, 'weak');
  assert.equal(by.Stroke.accuracy, 0.375);
  assert.equal(by.Epilepsy.status, 'strong');
  assert.equal(by.Parkinson.status, 'new');
  assert.equal(by.Parkinson.mastery, null);
  assert.equal(by.Myasthenia.mastery, null);          // <3 answers → no fake mastery
  assert.equal(by.Myasthenia.status, 'forgotten');
  const o = overall(s);
  assert.equal(o.tested, 2); assert.equal(o.coverage, 0.5);
  assert.ok(Math.abs(o.mastery - (0.375 + 1) / 2) < 1e-9);
});

test('cards retention counts toward mastery', () => {
  const cards = [1, 2, 3].map((p) => ({ document_id: 'd', page_number: 11, state: 'review', stability: 10, last_review: days(10), lapses: 0, reps: 3 }));
  const s = topicStats(topics, [], cards, [], now).find((x) => x.title === 'Parkinson');
  assert.ok(Math.abs(s.retention - 0.9) < 0.01);
  assert.ok(Math.abs(s.mastery - 0.9) < 0.01);
  assert.equal(s.status, 'strong');
});

test('streak counts consecutive IST days', () => {
  const d = (n) => ymd(new Date(now.getTime() - n * 86400000));
  assert.equal(streak([d(0), d(1), d(2), d(4)], now), 3);
  assert.equal(streak([d(1), d(2)], now), 2);   // aaj abhi nahi padha, kal tak streak zinda
  assert.equal(streak([d(3)], now), 0);
});

test('plan: overdue revision first, fits the time, near-exam shifts to mocks', () => {
  const stats = topicStats(topics, [att(2, 'wrong'), att(3, 'wrong'), att(4, 'wrong')], [], [], now);
  const p = planDay({ minutes: 60, due: 30, fresh: 10, stats, now });
  assert.equal(p.items[0].kind, 'review');
  assert.equal(p.items[1].kind, 'weak');
  assert.equal(p.items.reduce((a, i) => a + i.minutes, 0) <= 60, true);
  assert.ok(p.items.some((i) => i.kind === 'new'));
  const near = planDay({ minutes: 90, due: 0, fresh: 50, stats, examDate: '2026-12-14', now });
  assert.equal(near.daysToExam, 5);
  assert.ok(near.items.some((i) => i.kind === 'mock'));
  assert.ok(near.items.filter((i) => i.kind === 'new').length <= 1);
  assert.ok(!near.items.some((i) => i.kind === 'review'));  // no new cards right before exam, nothing due
});
