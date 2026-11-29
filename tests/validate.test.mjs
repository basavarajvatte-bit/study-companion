// Run: node --experimental-strip-types --test tests/validate.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanQuestion, cleanCard, dedupe } from '../supabase/functions/sc-study/validate.ts';

const pages = new Set([3, 4]);

test('mcq: letter answer → index, invented page dropped', () => {
  const q = cleanQuestion({ type: 'sba', stem: 'Most common site of hypertensive bleed?', options: ['A) Putamen', 'B) Pons', 'C) Cerebellum', 'D) Thalamus'], answer: 'A', page: 9, difficulty: 'hard' }, pages, ['mcq']);
  assert.equal(q.type, 'mcq'); assert.equal(q.answer, 0); assert.equal(q.options[0], 'Putamen');
  assert.equal(q.page_number, null); assert.equal(q.difficulty, 'hard');
});
test('mcq: bad answer index or duplicate options rejected', () => {
  assert.equal(cleanQuestion({ type: 'mcq', stem: 'Question text here?', options: ['a', 'b', 'c', 'd'], answer: 7 }, pages, []), null);
  assert.equal(cleanQuestion({ type: 'mcq', stem: 'Question text here?', options: ['a', 'a', 'c', 'd'], answer: 0 }, pages, []), null);
});
test('multi, tf, text types', () => {
  assert.deepEqual(cleanQuestion({ type: 'multi', stem: 'Which are UMN signs?', options: ['Spasticity', 'Fasciculation', 'Babinski', 'Atrophy'], answer: ['C', 'A'], page: 3 }, pages, []).answer, [0, 2]);
  assert.equal(cleanQuestion({ type: 'tf', stem: 'Broca aphasia is fluent.', answer: 'False' }, pages, []).answer, false);
  assert.equal(cleanQuestion({ type: 'viva', stem: 'Define TIA and its time limit', answer: 'Transient deficit <24h', page: 4 }, pages, []).page_number, 4);
  assert.equal(cleanQuestion({ type: 'viva', stem: 'Define TIA', answer: '' }, pages, []), null);
});
test('type filter respected', () => {
  assert.equal(cleanQuestion({ type: 'tf', stem: 'Statement to judge here', answer: true }, pages, ['mcq']), null);
});
test('cards: cloze needs marker, qa needs back', () => {
  assert.ok(cleanCard({ type: 'cloze', front: 'Broca area lies in {{c1::inferior frontal gyrus}}' }, pages));
  assert.equal(cleanCard({ type: 'cloze', front: 'no cloze here' }, pages), null);
  assert.equal(cleanCard({ type: 'qa', front: 'What is TIA?', back: '' }, pages), null);
  assert.deepEqual(cleanCard({ front: 'What is TIA?', back: '<24h deficit', tags: ['stroke basics'], page: 3 }, pages).tags, ['stroke_basics']);
});
test('dedupe ignores punctuation/case and existing keys', () => {
  const out = dedupe([{ f: 'What is TIA?' }, { f: 'what is tia' }, { f: 'Old one' }], (x) => x.f, new Set(['oldone']));
  assert.equal(out.length, 1);
});
