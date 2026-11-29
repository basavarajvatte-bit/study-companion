// Browser-side PDF reader agent: text per page, images count, OCR for scanned pages, headings.
import { analyzePage, pageRecord, detectHeadings } from './analyze.js';

const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';

let pdfjsP;
function loadPdfjs() {
  pdfjsP ??= import(PDFJS + 'pdf.min.mjs').then((m) => {
    m.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
    return m;
  });
  return pdfjsP;
}

let tessP;
function loadTesseract() {
  tessP ??= new Promise((res, rej) => {
    if (window.Tesseract) return res(window.Tesseract);
    const s = document.createElement('script');
    s.src = TESS; s.onload = () => res(window.Tesseract); s.onerror = () => rej(new Error('OCR library load nahi hui (internet check karo)'));
    document.head.appendChild(s);
  });
  return tessP;
}

async function makeOcrWorker() {
  const T = await loadTesseract();
  return T.createWorker('eng');
}

async function ocrPage(page, worker) {
  const vp = page.getViewport({ scale: 2 });
  const canvas = document.createElement('canvas');
  // iPad memory: canvas ko 2500px tak limit karo
  const k = Math.min(1, 2500 / Math.max(vp.width, vp.height));
  const v = page.getViewport({ scale: 2 * k });
  canvas.width = Math.floor(v.width); canvas.height = Math.floor(v.height);
  await page.render({ canvasContext: canvas.getContext('2d'), viewport: v }).promise;
  const { data } = await worker.recognize(canvas);
  canvas.width = canvas.height = 0;
  return { text: data.text, confidence: data.confidence };
}

async function bookmarkHeadings(pdf) {
  const out = [];
  let outline;
  try { outline = await pdf.getOutline(); } catch { return out; }
  if (!outline) return out;
  const walk = async (nodes, level) => {
    for (const n of nodes) {
      if (out.length >= 2000) return;
      let page = null;
      try {
        const dest = typeof n.dest === 'string' ? await pdf.getDestination(n.dest) : n.dest;
        if (dest && dest[0]) page = (await pdf.getPageIndex(dest[0])) + 1;
      } catch { /* destination unreadable */ }
      if (page && n.title?.trim()) out.push({ page_number: page, title: n.title.trim().slice(0, 300), level: Math.min(level, 6), source: 'bookmark', ord: out.length });
      if (n.items?.length) await walk(n.items, level + 1);
    }
  };
  await walk(outline, 1);
  return out;
}

/**
 * Process a PDF (ArrayBuffer). skipPages = Set of page numbers already saved OK.
 * onPage(record) is awaited for each processed page; onProgress(done,total,msg).
 */
export async function extractPdf(buffer, { ocr = true, skipPages = new Set(), onPage, onProgress, signal } = {}) {
  const pdfjs = await loadPdfjs();
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
  const total = pdf.numPages;
  const pagesLines = new Array(total).fill(null).map(() => []);
  let worker = null, ocrBroken = null;
  try {
    for (let n = 1; n <= total; n++) {
      if (signal?.aborted) throw new Error('Ruk gaya (user ne roka)');
      onProgress?.(n - 1, total, `Page ${n}/${total} padh raha hoon…`);
      let rec;
      let page;
      try {
        page = await pdf.getPage(n);
        const [tc, ops] = await Promise.all([page.getTextContent(), page.getOperatorList()]);
        const a = analyzePage(tc.items, ops.fnArray, pdfjs.OPS);
        pagesLines[n - 1] = a.lines;
        if (skipPages.has(n)) { page.cleanup(); continue; }
        let o = null;
        if (a.needsOcr && ocr) {
          if (ocrBroken) o = { error: ocrBroken };
          else {
            onProgress?.(n - 1, total, `Page ${n}: scanned hai, OCR chal raha hai…`);
            try { worker ??= await makeOcrWorker(); o = await ocrPage(page, worker); }
            catch (e) { o = { error: e.message || 'OCR fail' }; if (!worker) ocrBroken = o.error; }
          }
        }
        rec = pageRecord(n, a, o);
      } catch (e) {
        rec = { page_number: n, text: '', char_count: 0, method: 'none', status: 'failed', image_count: 0,
          table_hint: false, ocr_confidence: null, error: (e.message || 'Page read error').slice(0, 300) };
      }
      page?.cleanup();
      await onPage?.(rec);
    }
    onProgress?.(total, total, 'Headings dhoondh raha hoon…');
    let headings = await bookmarkHeadings(pdf);
    if (headings.length < 3) headings = detectHeadings(pagesLines);
    return { pageCount: total, headings };
  } finally {
    if (worker) await worker.terminate().catch(() => {});
    await pdf.destroy().catch(() => {});
  }
}
