// Pure page-analysis logic (no browser APIs) — shared by the app and the tests.

export const MIN_TEXT_CHARS = 30;      // isse kam text = scanned/image page → OCR
export const MIN_OCR_CHARS = 10;

const fontSize = (it) => Math.round(Math.hypot(it.transform[2], it.transform[3]) * 10) / 10;

// Group pdf.js text items into visual lines (top → bottom, left → right).
export function toLines(items) {
  const rows = [];
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const y = it.transform[5], x = it.transform[4], size = fontSize(it);
    let row = rows.find((r) => Math.abs(r.y - y) <= Math.max(2, size * 0.4));
    if (!row) { row = { y, parts: [] }; rows.push(row); }
    row.parts.push({ x, str: it.str, size, w: it.width || it.str.length * size * 0.5 });
  }
  rows.sort((a, b) => b.y - a.y);
  return rows.map((r) => {
    r.parts.sort((a, b) => a.x - b.x);
    let text = '', gaps = 0, prevEnd = null;
    const size = Math.max(...r.parts.map((p) => p.size));
    for (const p of r.parts) {
      if (prevEnd !== null) {
        const gap = p.x - prevEnd;
        if (gap > size * 2) gaps++;
        if (gap > size * 0.15 && !text.endsWith(' ') && !p.str.startsWith(' ')) text += ' ';
      }
      text += p.str;
      prevEnd = p.x + p.w;
    }
    return { text: text.replace(/\s+/g, ' ').trim(), size, gaps, y: r.y };
  }).filter((l) => l.text);
}

// Image-drawing operator codes (pdf.js OPS enum is passed in).
export function countImages(fnArray, OPS) {
  const codes = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject,
    OPS.paintImageMaskXObject, OPS.paintImageXObjectRepeat, OPS.paintJpegXObject].filter((c) => c !== undefined));
  let n = 0;
  for (const f of fnArray) if (codes.has(f)) n++;
  return n;
}

export function analyzePage(textItems, fnArray, OPS) {
  const lines = toLines(textItems);
  const text = lines.map((l) => l.text).join('\n');
  const charCount = text.replace(/\s/g, '').length;
  const tableLines = lines.filter((l) => l.gaps >= 2).length;
  return {
    lines, text, charCount,
    imageCount: countImages(fnArray, OPS),
    tableHint: tableLines >= 4,
    needsOcr: charCount < MIN_TEXT_CHARS,
  };
}

// Body font size = most common size weighted by characters.
export function bodyFontSize(pagesLines) {
  const w = new Map();
  for (const lines of pagesLines) for (const l of lines) w.set(l.size, (w.get(l.size) || 0) + l.text.length);
  let best = 0, bestW = -1;
  for (const [s, c] of w) if (c > bestW) { best = s; bestW = c; }
  return best;
}

// Font-size based heading detection. pagesLines[i] = lines of page i+1.
export function detectHeadings(pagesLines, maxPerPage = 6) {
  const body = bodyFontSize(pagesLines);
  if (!body) return [];
  const cands = [];
  pagesLines.forEach((lines, i) => {
    let k = 0;
    for (const l of lines) {
      const t = l.text;
      if (l.size < body * 1.15) continue;
      if (t.length < 3 || t.length > 120) continue;
      if (/^[\d\s.,:;\-–—]+$/.test(t)) continue;           // sirf numbers
      if (/[.;,]$/.test(t) && t.split(' ').length > 12) continue; // sentence jaisa
      cands.push({ page: i + 1, title: t, size: l.size });
      if (++k >= maxPerPage) break;
    }
  });
  const sizes = [...new Set(cands.map((c) => c.size))].sort((a, b) => b - a).slice(0, 3);
  return cands
    .filter((c) => sizes.includes(c.size))
    .map((c, ord) => ({ page_number: c.page, title: c.title, level: sizes.indexOf(c.size) + 1, source: 'font', ord }));
}

export function pageRecord(pageNumber, a, ocr) {
  if (!a.needsOcr) {
    return { page_number: pageNumber, text: a.text, char_count: a.charCount, method: 'text', status: 'ok',
      image_count: a.imageCount, table_hint: a.tableHint, ocr_confidence: null, error: null };
  }
  if (!ocr) {
    return { page_number: pageNumber, text: a.text, char_count: a.charCount, method: 'none',
      status: a.charCount ? 'ok' : 'empty', image_count: a.imageCount, table_hint: a.tableHint, ocr_confidence: null,
      error: a.charCount ? null : 'Text nahi mila; OCR band tha' };
  }
  if (ocr.error) {
    return { page_number: pageNumber, text: a.text, char_count: a.charCount, method: 'ocr', status: 'failed',
      image_count: a.imageCount, table_hint: a.tableHint, ocr_confidence: null, error: String(ocr.error).slice(0, 300) };
  }
  const t = (ocr.text || '').trim();
  const cc = t.replace(/\s/g, '').length;
  return { page_number: pageNumber, text: t, char_count: cc, method: 'ocr', status: cc >= MIN_OCR_CHARS ? 'ocr' : 'empty',
    image_count: a.imageCount, table_hint: a.tableHint, ocr_confidence: ocr.confidence ?? null,
    error: cc >= MIN_OCR_CHARS ? null : 'Page khaali lagta hai (OCR ko bhi text nahi mila)' };
}

export function summarize(records, pageCount) {
  const s = { pages_text: 0, pages_ocr: 0, pages_empty: 0, pages_failed: 0, images_total: 0 };
  for (const r of records) {
    if (r.status === 'ok') s.pages_text++;
    else if (r.status === 'ocr') s.pages_ocr++;
    else if (r.status === 'empty') s.pages_empty++;
    else s.pages_failed++;
    s.images_total += r.image_count;
  }
  const missing = pageCount - records.length;
  s.pages_failed += Math.max(0, missing);
  s.status = s.pages_failed === pageCount ? 'failed' : s.pages_failed > 0 ? 'partial' : 'processed';
  return s;
}

// PDF file checks before upload.
export const MAX_BYTES = 50 * 1024 * 1024;
export function validatePdfFile(name, size, firstBytes) {
  if (!/\.pdf$/i.test(name || '')) return 'Sirf .pdf file chalegi';
  if (!size) return 'File khaali hai';
  if (size > MAX_BYTES) return 'File 50 MB se badi hai';
  const head = String.fromCharCode(...firstBytes.slice(0, 5));
  if (head !== '%PDF-') return 'Ye asli PDF file nahi lagti';
  return null;
}
