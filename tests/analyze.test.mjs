// Run: PDFJS=/path/to/pdfjs-dist node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { analyzePage, pageRecord, detectHeadings, summarize, validatePdfFile } from '../src/pdf/analyze.js';

const require = createRequire(import.meta.url);
// Text/operator extraction needs no canvas; stub what pdf.js checks for in Node.
globalThis.DOMMatrix ??= class DOMMatrix {};
globalThis.Path2D ??= class Path2D {};
const pdfjs = require((process.env.PDFJS || 'pdfjs-dist') + '/legacy/build/pdf.js');

async function readAll(path) {
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(path)), disableFontFace: true }).promise;
  const out = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const p = await pdf.getPage(n);
    const [tc, ops] = await Promise.all([p.getTextContent(), p.getOperatorList()]);
    out.push(analyzePage(tc.items, ops.fnArray, pdfjs.OPS));
  }
  return out;
}

const pages = await readAll(new URL('./fixtures/sample.pdf', import.meta.url).pathname);

test('every page is accounted for (no silent skip)', () => {
  assert.equal(pages.length, 4);
  const recs = pages.map((a, i) => pageRecord(i + 1, a, a.needsOcr ? { text: i === 2 ? 'SCANNED PAGE TEXT' : '', confidence: 88 } : null));
  assert.deepEqual(recs.map((r) => r.status), ['ok', 'ok', 'ocr', 'empty']);
  const s = summarize(recs, 4);
  assert.equal(s.status, 'processed');
  assert.equal(s.pages_text + s.pages_ocr + s.pages_empty + s.pages_failed, 4);
});

test('text extraction keeps numbers and order', () => {
  assert.match(pages[0].text, /^Chapter 1: Polycystic Ovary Syndrome/);
  assert.match(pages[0].text, /Line 19: Hyperinsulinemia/);
  assert.match(pages[1].text, /Cycles > 35 days/);
  assert.match(pages[1].text, />= 20 follicles/);
});

test('scanned page flagged for OCR and image counted', () => {
  assert.equal(pages[2].needsOcr, true);
  assert.equal(pages[2].imageCount, 1);
  assert.equal(pages[0].imageCount, 0);
});

test('table hint on table page only', () => {
  assert.equal(pages[1].tableHint, true);
  assert.equal(pages[0].tableHint, false);
});

test('headings detected with levels and pages', () => {
  const hs = detectHeadings(pages.map((p) => p.lines));
  const t = hs.map((x) => `${x.level}|${x.page_number}|${x.title}`);
  assert.ok(t.includes('1|1|Chapter 1: Polycystic Ovary Syndrome'), t.join(','));
  assert.ok(t.includes('2|1|Insulin Resistance'));
  assert.ok(t.includes('2|2|Rotterdam Criteria'));
  assert.ok(!hs.some((x) => x.title.startsWith('Line ')));
});

test('failed and missing pages make status partial/failed', () => {
  const ok = pageRecord(1, pages[0], null);
  const bad = pageRecord(3, pages[2], { error: 'OCR crash' });
  assert.equal(bad.status, 'failed');
  assert.equal(summarize([ok, bad], 4).status, 'partial');       // page 2,4 missing + 1 failed
  assert.equal(summarize([ok, bad], 4).pages_failed, 3);
  assert.equal(summarize([bad], 1).status, 'failed');
});

test('OCR off: scanned page is reported, not hidden', () => {
  const r = pageRecord(3, pages[2], null);
  assert.equal(r.status, 'empty');
  assert.ok(r.error);
});

test('file validation', () => {
  const pdf = [0x25, 0x50, 0x44, 0x46, 0x2d];
  assert.equal(validatePdfFile('a.pdf', 1000, pdf), null);
  assert.ok(validatePdfFile('a.exe', 1000, pdf));
  assert.ok(validatePdfFile('a.pdf', 60 * 1024 * 1024, pdf));
  assert.ok(validatePdfFile('a.pdf', 1000, [0x4d, 0x5a, 0, 0, 0]));
  assert.ok(validatePdfFile('a.pdf', 0, pdf));
});
