import test from 'node:test';
import assert from 'node:assert/strict';
import { layout } from '../src/graphlayout.js';

test('layout keeps nodes inside, spread apart, linked nodes closer', () => {
  const nodes = Array.from({ length: 20 }, (_, i) => ({ id: 'n' + i }));
  const edges = [{ from_id: 'n0', to_id: 'n1' }, { from_id: 'n1', to_id: 'n2' }, { from_id: 'x', to_id: 'n3' }];
  const p = layout(nodes, edges, 800, 600);
  assert.equal(p.length, 20);
  for (const q of p) { assert.ok(q.x >= 60 && q.x <= 740 && q.y >= 30 && q.y <= 570); }
  let minD = Infinity;
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) minD = Math.min(minD, Math.hypot(p[i].x - p[j].x, p[i].y - p[j].y));
  assert.ok(minD > 15, 'nodes overlap: ' + minD);
  const d = (a, b) => Math.hypot(p[a].x - p[b].x, p[a].y - p[b].y);
  const avg = p.reduce((s, _, i) => s + d(0, i), 0) / 19;
  assert.ok(d(0, 1) < avg);
});
test('empty graph', () => { assert.deepEqual(layout([], []), []); });
