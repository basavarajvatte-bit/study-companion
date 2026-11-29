// Calls the sc-ai Edge Function (AI keys live only on the server).
import { sb, must } from './supabase.js';

export async function callAI(body) {
  const { data, error } = await sb.functions.invoke('sc-ai', { body });
  if (error) {
    let msg = error.message;
    try { const j = await error.context?.json?.(); if (j?.error) msg = j.error; } catch {}
    if (/Failed to send|fetch/i.test(msg)) msg = 'Internet ya server se connection nahi hua. Dobara try karo.';
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

// Index a document page-batch by page-batch until done (resumable).
export async function indexDocument(docId, onProgress, signal) {
  for (let guard = 0; guard < 500; guard++) {
    if (signal?.aborted) throw new Error('Ruk gaya');
    const r = await callAI({ action: 'index', document_id: docId });
    onProgress?.(r.pages_indexed, r.page_count);
    if (r.done) return r;
  }
  throw new Error('Indexing bahut lambi chal gayi');
}

export const ask = (document_id, question, session_id) => callAI({ action: 'ask', document_id, question, session_id });
export const teach = (payload) => callAI({ action: 'teach', ...payload });

export async function listSessions(docId) {
  return must(await sb.from('sc_chat_sessions').select('id,kind,title,updated_at,state').eq('document_id', docId)
    .order('updated_at', { ascending: false }).limit(20));
}
export async function getMessages(sessionId) {
  return must(await sb.from('sc_chat_messages').select('role,content,meta,created_at').eq('session_id', sessionId).order('id'));
}
export async function getSession(id) {
  return must(await sb.from('sc_chat_sessions').select('*').eq('id', id).single());
}

// Topic list from headings: each heading covers pages until the next heading.
export function topicsFromHeadings(heads, pageCount) {
  const top = heads.filter((h) => h.level <= 2);
  const list = (top.length ? top : heads).slice().sort((a, b) => a.page_number - b.page_number);
  if (!list.length) {
    const out = [];
    for (let p = 1; p <= pageCount; p += 8) out.push({ title: `Pages ${p}–${Math.min(pageCount, p + 7)}`, page_from: p, page_to: Math.min(pageCount, p + 7), level: 1 });
    return out;
  }
  const out = list.map((h, i) => {
    const next = list.slice(i + 1).find((x) => x.page_number > h.page_number);
    return { title: h.title, level: h.level, page_from: h.page_number, page_to: next ? Math.max(h.page_number, next.page_number - 1) : pageCount };
  });
  // Pehli heading se pehle ke pages bhi kisi topic me aayein (koi page chhoote nahi)
  if (list[0].page_number > 1) out.unshift({ title: `Shuruati pages (p1–${list[0].page_number - 1})`, level: 1, page_from: 1, page_to: list[0].page_number - 1 });
  return out;
}
