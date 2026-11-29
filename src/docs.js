// Document service: upload → store → extract → save pages. Data access goes through RLS.
import { sb, audit, must } from './supabase.js';
import { BUCKET } from './config.js';
import { validatePdfFile, summarize } from './pdf/analyze.js';
import { extractPdf } from './pdf/extract.js';

export async function listDocuments() {
  return must(await sb.from('sc_documents').select('*').order('created_at', { ascending: false }));
}
export async function getDocument(id) {
  return must(await sb.from('sc_documents').select('*').eq('id', id).single());
}
export async function getPages(id) {
  return must(await sb.from('sc_document_pages')
    .select('page_number,char_count,method,status,image_count,table_hint,ocr_confidence,error')
    .eq('document_id', id).order('page_number'));
}
export async function getPage(id, n) {
  return must(await sb.from('sc_document_pages').select('*').eq('document_id', id).eq('page_number', n).maybeSingle());
}
export async function getHeadings(id) {
  return must(await sb.from('sc_document_headings').select('page_number,level,title,source').eq('document_id', id).order('ord'));
}

export async function uploadPdf(file, title, uid) {
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  const err = validatePdfFile(file.name, file.size, head);
  if (err) throw new Error(err);
  const id = crypto.randomUUID();
  const path = `${uid}/${id}.pdf`;
  must(await sb.from('sc_documents').insert({
    id, title: (title || file.name.replace(/\.pdf$/i, '')).slice(0, 200), file_name: file.name.slice(0, 250),
    storage_path: path, file_size: file.size, status: 'uploaded',
  }));
  const up = await sb.storage.from(BUCKET).upload(path, file, { contentType: 'application/pdf', upsert: false });
  if (up.error) {
    await sb.from('sc_documents').delete().eq('id', id);
    throw new Error('Upload fail: ' + up.error.message);
  }
  audit('document.upload', 'document', id, { size: file.size, name: file.name });
  return id;
}

async function loadBuffer(doc, file) {
  if (file) return file.arrayBuffer();
  const { data, error } = await sb.storage.from(BUCKET).download(doc.storage_path);
  if (error) throw new Error('PDF download fail: ' + error.message);
  return data.arrayBuffer();
}

/**
 * Extract the PDF and save every page. Resumable: pages already saved as ok/ocr are skipped;
 * failed/empty pages are retried.
 */
export async function processDocument(docId, { file, ocr = true, onProgress, signal } = {}) {
  const doc = await getDocument(docId);
  must(await sb.from('sc_documents').update({ status: 'processing', error: null }).eq('id', docId));
  try {
    const existing = await getPages(docId);
    const skip = new Set(existing.filter((p) => p.status === 'ok' || p.status === 'ocr').map((p) => p.page_number));
    const buf = await loadBuffer(doc, file);
    let batch = [];
    const flush = async () => {
      if (!batch.length) return;
      const rows = batch.map((r) => ({ ...r, document_id: docId }));
      batch = [];
      must(await sb.from('sc_document_pages').upsert(rows, { onConflict: 'document_id,page_number' }));
    };
    const { pageCount, headings } = await extractPdf(buf, {
      ocr, skipPages: skip, signal, onProgress,
      onPage: async (rec) => { batch.push(rec); if (batch.length >= 10) await flush(); },
    });
    await flush();

    must(await sb.from('sc_document_headings').delete().eq('document_id', docId));
    for (let i = 0; i < headings.length; i += 200) {
      must(await sb.from('sc_document_headings').insert(headings.slice(i, i + 200).map((x) => ({ ...x, document_id: docId }))));
    }
    const all = await getPages(docId);
    const s = summarize(all, pageCount);
    const { status, ...counts } = s;
    must(await sb.from('sc_documents').update({
      ...counts, status, page_count: pageCount, processed_at: new Date().toISOString(),
      error: status === 'processed' ? null : `${s.pages_failed} page(s) fail hue — "Fail pages dobara" dabao`,
    }).eq('id', docId));
    audit('document.processed', 'document', docId, s);
    return s;
  } catch (e) {
    await sb.from('sc_documents').update({ status: 'failed', error: (e.message || 'Processing error').slice(0, 500) }).eq('id', docId);
    throw e;
  }
}

export async function deleteDocument(doc) {
  const rm = await sb.storage.from(BUCKET).remove([doc.storage_path]);
  if (rm.error) throw new Error('File delete fail: ' + rm.error.message);
  must(await sb.from('sc_documents').delete().eq('id', doc.id));
  audit('document.delete', 'document', doc.id, { title: doc.title });
}

export async function signedUrl(doc, page) {
  const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(doc.storage_path, 600);
  if (error) throw new Error(error.message);
  return data.signedUrl + (page ? `#page=${page}` : '');
}

export async function stats() {
  const docs = await listDocuments();
  const sum = (k) => docs.reduce((a, d) => a + (d[k] || 0), 0);
  return {
    docs: docs.length,
    pages: sum('page_count'),
    processed: docs.filter((d) => d.status === 'processed').length,
    needAttention: docs.filter((d) => ['partial', 'failed', 'uploaded', 'processing'].includes(d.status)).length,
    recent: docs.slice(0, 5),
  };
}
