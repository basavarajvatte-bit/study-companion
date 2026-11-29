// Background processing jobs that survive page navigation inside the app.
import { processDocument } from './docs.js';
import { indexDocument } from './ai.js';

const jobs = new Map(); // docId -> {done,total,msg,state,controller,error}
const subs = new Set();
const emit = () => subs.forEach((f) => { try { f(jobs); } catch {} });

export const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
export const getJob = (id) => jobs.get(id);
export const anyRunning = () => [...jobs.values(), ...ijobs.values()].some((j) => j.state === 'running');

export function startJob(docId, opts = {}) {
  if (jobs.get(docId)?.state === 'running') return;
  const controller = new AbortController();
  const job = { done: 0, total: 0, msg: 'Shuru…', state: 'running', controller, error: null, result: null };
  jobs.set(docId, job); emit();
  processDocument(docId, {
    ...opts, signal: controller.signal,
    onProgress: (d, t, m) => { job.done = d; job.total = t; job.msg = m; emit(); },
  }).then((r) => {
    job.state = 'done'; job.result = r; job.msg = 'Ho gaya'; emit(); opts.onDone?.(r);
    if (r.status !== 'failed') startIndex(docId); // seedha AI ke liye taiyaar karo
  })
    .catch((e) => { job.state = 'error'; job.error = e.message; job.msg = e.message; emit(); opts.onDone?.(null, e); });
}

// AI indexing (chunks + embeddings) jobs
const ijobs = new Map();
export const getIndexJob = (id) => ijobs.get(id);
export function startIndex(docId, onDone) {
  if (ijobs.get(docId)?.state === 'running') return;
  const j = { state: 'running', done: 0, total: 0, error: null };
  ijobs.set(docId, j); emit();
  indexDocument(docId, (d, t) => { j.done = d; j.total = t; emit(); })
    .then(() => { j.state = 'done'; emit(); onDone?.(); })
    .catch((e) => { j.state = 'error'; j.error = e.message; emit(); });
}

export function cancelJob(docId) { jobs.get(docId)?.controller.abort(); }

window.addEventListener('beforeunload', (e) => { if (anyRunning()) { e.preventDefault(); e.returnValue = ''; } });
