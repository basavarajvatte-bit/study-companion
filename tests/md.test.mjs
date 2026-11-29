import test from 'node:test';
import assert from 'node:assert/strict';
import { toHtml } from '../src/md.js';

test('HTML/script from PDF or AI is escaped (no XSS)', () => {
  const out = toHtml('<img src=x onerror=alert(1)> **bold** <script>alert(2)</script> "q" \'s\'');
  assert.ok(!/<img|<script/i.test(out));
  assert.match(out, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(out, /<b>bold<\/b>/);
});
test('markdown basics', () => {
  assert.equal(toHtml('- a\n- b'), '<ul><li>a</li><li>b</li></ul>');
  assert.equal(toHtml('1. x\n2. y'), '<ol><li>x</li><li>y</li></ol>');
  assert.equal(toHtml('# T'), '<h3>T</h3>');
  assert.equal(toHtml('use `<b>`'), '<p>use <code>&lt;b&gt;</code></p>');
});
