// Phase 5 client calls (sc-plus Edge Function) + page → JPEG rendering for diagram explanation.
import { sb, must } from './supabase.js';
import { BUCKET } from './config.js';

export async function callPlus(body) {
  const { data, error } = await sb.functions.invoke('sc-plus', { body });
  if (error) {
    let msg = error.message;
    try { const j = await error.context?.json?.(); if (j?.error) msg = j.error; } catch {}
    if (/Failed to send|fetch/i.test(msg)) msg = 'Internet ya server se connection nahi hua. Dobara try karo.';
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

let pdfjsP;
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
const loadPdfjs = () => (pdfjsP ??= import(PDFJS + 'pdf.min.mjs').then((m) => { m.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs'; return m; }));
const pdfCache = new Map(); // storage_path → ArrayBuffer (same PDF ke pages ke liye dobara download na ho)

/** Render one PDF page to a JPEG (base64, max 1600px) for the vision model. */
export async function pageJpeg(doc, n) {
  const pdfjs = await loadPdfjs();
  let buf = pdfCache.get(doc.storage_path);
  if (!buf) {
    const { data, error } = await sb.storage.from(BUCKET).download(doc.storage_path);
    if (error) throw new Error('PDF download fail: ' + error.message);
    buf = await data.arrayBuffer();
    pdfCache.clear(); pdfCache.set(doc.storage_path, buf);
  }
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;
  try {
    const page = await pdf.getPage(n);
    const v1 = page.getViewport({ scale: 1 });
    const scale = Math.min(2.5, 1600 / Math.max(v1.width, v1.height));
    const vp = page.getViewport({ scale });
    const c = document.createElement('canvas');
    c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    const url = c.toDataURL('image/jpeg', 0.8);
    c.width = c.height = 0;
    return url.split(',')[1];
  } finally { await pdf.destroy().catch(() => {}); }
}

export async function getVisual(docId, n) {
  return must(await sb.from('sc_page_visuals').select('*').eq('document_id', docId).eq('page_number', n).maybeSingle());
}
const urlCache = new Map();
export async function imageUrl(path) {
  if (!path) return null;
  const c = urlCache.get(path);
  if (c && c.until > Date.now()) return c.url;
  const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(path, 3600);
  if (error) return null;
  urlCache.set(path, { url: data.signedUrl, until: Date.now() + 3000e3 });
  return data.signedUrl;
}
export async function loadGraph(docId) {
  const [concepts, links] = await Promise.all([
    sb.from('sc_concepts').select('id,name,summary,page_number,high_yield').eq('document_id', docId).limit(2000).then(must),
    sb.from('sc_concept_links').select('from_id,to_id,relation').eq('document_id', docId).limit(5000).then(must),
  ]);
  return { concepts, links };
}
