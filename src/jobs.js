// Background processing jobs that survive page navigation inside the app.
import { processDocument } from './docs.js';

const jobs = new Map(); // docId -> {done,total,msg,state,controller,error}
const subs = new Set();
const emit = () => subs.forEach((f) => { try { f(jobs); } catch {} });

export const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
export const getJob = (id) => jobs.get(id);
export const anyRunning = () => [...jobs.values()].some((j) => j.state === 'running');

export function startJob(docId, opts = {}) {
  if (jobs.get(docId)?.state === 'running') return;
  const controller = new AbortController();
  const job = { done: 0, total: 0, msg: 'Shuru…', state: 'running', controller, error: null, result: null };
  jobs.set(docId, job); emit();
  processDocument(docId, {
    ...opts, signal: controller.signal,
    onProgress: (d, t, m) => { job.done = d; job.total = t; job.msg = m; emit(); },
  }).then((r) => { job.state = 'done'; job.result = r; job.msg = 'Ho gaya'; emit(); opts.onDone?.(r); })
    .catch((e) => { job.state = 'error'; job.error = e.message; job.msg = e.message; emit(); opts.onDone?.(null, e); });
}

export function cancelJob(docId) { jobs.get(docId)?.controller.abort(); }

window.addEventListener('beforeunload', (e) => { if (anyRunning()) { e.preventDefault(); e.returnValue = ''; } });
