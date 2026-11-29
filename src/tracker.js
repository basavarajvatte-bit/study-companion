// Counts real study time: only while the app is visible AND you touched it in the last 2 minutes.
import { sb } from './supabase.js';
import { ymd } from './analytics.js';

const TICK = 15000, IDLE = 120000;
let kind = null, docId = null, rowId = null, rowDay = null, total = 0, pending = 0, lastTouch = Date.now(), lastFlush = Date.now();
['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach((e) => addEventListener(e, () => { lastTouch = Date.now(); }, { passive: true, capture: true }));

async function flush() {
  if (!kind || pending <= 0) return;
  const add = Math.round(pending / 1000); pending = 0; lastFlush = Date.now();
  const day = ymd(new Date());
  try {
    if (!rowId || rowDay !== day) {
      const { data } = await sb.from('sc_study_sessions').insert({ kind, document_id: docId, day, seconds: add }).select('id').single();
      rowId = data?.id ?? null; rowDay = day; total = add;
    } else {
      total += add;
      await sb.from('sc_study_sessions').update({ seconds: Math.min(total, 86400) }).eq('id', rowId);
    }
  } catch { /* offline — next flush */ }
}

setInterval(() => {
  if (!kind || document.visibilityState !== 'visible' || Date.now() - lastTouch > IDLE) return;
  pending += TICK;
  if (Date.now() - lastFlush > 60000) flush();
}, TICK);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });

/** Call on every route change. k = null for pages that are not study. */
export function trackRoute(k, d = null) {
  if (k === kind && d === docId) return;
  flush();
  kind = k; docId = d; rowId = null; total = 0; pending = 0;
}
