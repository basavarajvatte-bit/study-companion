import test from 'node:test';
import assert from 'node:assert/strict';
import { gradeLocal, scoreTest, toAnkiTxt, parseImport } from '../src/studylogic.js';

test('objective grading', () => {
  assert.equal(gradeLocal({ type: 'mcq', answer: 2 }, 2), 'correct');
  assert.equal(gradeLocal({ type: 'mcq', answer: 2 }, 1), 'wrong');
  assert.equal(gradeLocal({ type: 'mcq', answer: 2 }, undefined), 'skipped');
  assert.equal(gradeLocal({ type: 'multi', answer: [0, 2] }, [2, 0]), 'correct');
  assert.equal(gradeLocal({ type: 'multi', answer: [0, 2] }, [0]), 'wrong');
  assert.equal(gradeLocal({ type: 'tf', answer: false }, false), 'correct');
  assert.equal(gradeLocal({ type: 'fill', answer: 'Broca area' }, 'broca-area'), 'correct');
  assert.equal(gradeLocal({ type: 'fill', answer: 'Broca area' }, 'Brocas'), null);   // AI decides
  assert.equal(gradeLocal({ type: 'viva', answer: 'x' }, 'something'), null);
});

test('negative marking', () => {
  const s = scoreTest(['correct', 'correct', 'wrong', 'skipped', 'partial'], 0.25);
  assert.equal(s.score, 2.25); assert.equal(s.max, 5); assert.equal(s.wrong, 1); assert.equal(s.skipped, 1);
  assert.equal(scoreTest(['wrong', 'wrong'], 0).score, 0);
});

test('Anki export → import round trip', () => {
  const cards = [
    { type: 'qa', front: 'TIA duration?', back: '< 24 hours\nusually < 1 h', tags: ['stroke'], page_number: 3 },
    { type: 'cloze', front: 'Broca area: {{c1::inferior frontal gyrus}}', back: '', tags: [] },
  ];
  const txt = toAnkiTxt(cards);
  assert.match(txt, /^#separator:tab/);
  assert.match(txt, /Basic\tTIA duration\?\t< 24 hours<br>usually < 1 h\tstroke study_companion p3/);
  const back = parseImport(txt);
  assert.equal(back.length, 2);
  assert.equal(back[0].back, '< 24 hours\nusually < 1 h');
  assert.equal(back[1].type, 'cloze');
});

test('import CSV and plain TSV', () => {
  const r = parseImport('front,back\n"What is TIA?","Transient ""mini"" stroke"\nQ2\tA2\ttag1 tag2\n');
  assert.equal(r.length, 2);                 // header row skipped
  assert.equal(r[0].back, 'Transient "mini" stroke');
  assert.deepEqual(r[1].tags, ['tag1', 'tag2']);
});
