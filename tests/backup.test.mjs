import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareRows } from '../src/backuplogic.js';

test('restore rewrites owner, strips generated/identity cols, resets AI index', () => {
  const docs = prepareRows('sc_documents', [{ id: 'd', user_id: 'old', index_status: 'ready', pages_indexed: 8, chunks_count: 7, title: 'X' }], 'new');
  assert.deepEqual(docs[0], { id: 'd', user_id: 'new', index_status: 'none', pages_indexed: 0, chunks_count: 0, title: 'X' });
  const q = prepareRows('sc_questions', [{ id: 'q', user_id: 'old', stem: 'S', stem_key: 's' }], 'new');
  assert.equal('stem_key' in q[0], false);
});
test('identity tables: no id sent, duplicates skipped on second restore', () => {
  const existing = new Set(['q1|2026-12-01T00:00:00Z']);
  const rows = [{ id: 5, question_id: 'q1', created_at: '2026-12-01T00:00:00Z', verdict: 'correct' }, { id: 6, question_id: 'q2', created_at: '2026-12-01T00:00:00Z', verdict: 'wrong' }];
  const out = prepareRows('sc_question_attempts', rows, 'u', existing);
  assert.equal(out.length, 1); assert.equal(out[0].question_id, 'q2'); assert.equal('id' in out[0], false);
});
