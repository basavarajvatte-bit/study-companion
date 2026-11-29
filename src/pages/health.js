// 🩺 System health / monitoring: AI usage & quota, storage use, processing problems, recent app errors.
import { h, fill, spinner, errorBox, fmtBytes, fmtDate } from '../ui.js';
import { sb, must } from '../supabase.js';
import { callAI } from '../ai.js';

const FREE_STORAGE = 1024 * 1024 * 1024; // Supabase free plan: 1 GB storage
const count = async (t) => (await sb.from(t).select('*', { count: 'exact', head: true })).count ?? 0;

export function healthView() {
  const root = h('div', {}, spinner('Check kar raha hoon…'));
  (async () => {
    try {
      const since = new Date(Date.now() - 86400000).toISOString();
      const [usage, docs, errs, server, nPages, nChunks, nQ, nCards] = await Promise.all([
        sb.from('sc_ai_usage').select('kind,model,ok,error,created_at').gte('created_at', since).order('created_at', { ascending: false }).limit(2000).then(must),
        sb.from('sc_documents').select('id,title,file_size,status,index_status,pages_failed,page_count').then(must),
        sb.from('sc_audit_logs').select('action,meta,created_at').eq('action', 'client.error').order('created_at', { ascending: false }).limit(10).then(must),
        callAI({ action: 'health' }).catch((e) => ({ error: e.message })),
        count('sc_document_pages'), count('sc_chunks'), count('sc_questions'), count('sc_flashcards'),
      ]);
      const ok = usage.filter((u) => u.ok), bad = usage.filter((u) => !u.ok);
      const quota = bad.filter((u) => /429|quota|exhaust|rate|high demand/i.test(u.error || ''));
      const byKind = new Map(); for (const u of usage) { const k = byKind.get(u.kind) || { ok: 0, bad: 0 }; u.ok ? k.ok++ : k.bad++; byKind.set(u.kind, k); }
      const wins = new Map(); for (const u of ok) wins.set(u.model, (wins.get(u.model) || 0) + 1);
      const times = ok.map((u) => parseInt(/won in (\d+)ms/.exec(u.error || '')?.[1] || '0', 10)).filter(Boolean);
      const used = docs.reduce((a, d) => a + (d.file_size || 0), 0);
      const problems = docs.filter((d) => d.status !== 'processed' || d.index_status !== 'ready');
      const tile = (n, l, k = '') => h('div', { class: `tile ${k}` }, h('div', { class: 'num' }, n), h('div', { class: 'muted small' }, l));
      fill(root, h('a', { href: '#/settings', class: 'muted small' }, '← Settings'), h('h1', {}, '🩺 System health'),
        h('div', { class: 'tiles' },
          tile(ok.length, 'AI kaam (24 ghante)', 'good'), tile(bad.length, 'AI model fail (agla model chala)', bad.length > ok.length ? 'bad' : ''),
          tile(quota.length, 'Busy / limit wale jawab', quota.length ? 'warn' : ''), tile(times.length ? `${(times.reduce((a, b) => a + b, 0) / times.length / 1000).toFixed(1)}s` : '—', 'AI jawab ka avg time'),
          tile(fmtBytes(used), `Storage (free 1 GB ka ${Math.round((used / FREE_STORAGE) * 100)}%)`, used / FREE_STORAGE > 0.8 ? 'bad' : ''),
          tile(problems.length, 'PDF jinme dhyan chahiye', problems.length ? 'warn' : 'good')),
        h('div', { class: 'card' }, h('h2', {}, '🤖 AI server'),
          server.error ? h('p', { class: 'bad' }, 'Server se baat nahi hui: ' + server.error)
            : h('div', { class: 'small' }, h('p', {}, `Gemini key: ${server.gemini_key ? '✅ lagi hai' : '❌ nahi'} · Groq key: ${server.groq_key ? '✅' : '— (optional)'}`),
              h('p', {}, 'Model kram: ', (server.models || []).join(' → ')),
              server.gemini_status && server.gemini_status !== 200 ? h('p', { class: 'bad' }, `Google API status ${server.gemini_status}`) : null),
          wins.size ? h('p', { class: 'small' }, h('b', {}, 'Kaunsa model jeeta (24 ghante): '), [...wins.entries()].sort((a, b) => b[1] - a[1]).map(([m, n]) => `${m} ×${n}`).join(', ')) : null,
          h('p', { class: 'muted small' }, 'Free models kabhi busy hote hain — tab app apne aap agla model chalata hai. Paid AI kabhi apne aap chalu nahi hota.')),
        byKind.size ? h('div', { class: 'card' }, h('h2', {}, 'Kaam ke hisaab se (24 ghante)'), h('ul', { class: 'list' }, [...byKind.entries()].map(([k, v]) =>
          h('li', { class: 'row between' }, h('span', {}, k), h('span', { class: 'small' }, `✅ ${v.ok}  ·  ⚠️ ${v.bad}`))))) : null,
        bad.length ? h('details', { class: 'card' }, h('summary', {}, 'Aakhri AI errors'), h('ul', { class: 'small' }, bad.slice(0, 8).map((u) => h('li', {}, `${fmtDate(u.created_at)} · ${u.model}: ${(u.error || '').slice(0, 140)}`)))) : null,
        h('div', { class: 'card' }, h('h2', {}, '🗄 Data'), h('p', { class: 'small' }, `${docs.length} PDFs · ${nPages} pages · ${nChunks} AI memory tukde · ${nQ} sawal · ${nCards} flashcards`)),
        problems.length ? h('div', { class: 'card' }, h('h2', {}, 'PDF jinme dhyan chahiye'), h('ul', { class: 'list' }, problems.map((d) => h('li', {},
          h('a', { href: `#/doc/${d.id}`, class: 'row between' }, h('span', {}, d.title), h('span', { class: 'small muted' },
            d.status !== 'processed' ? `padhai: ${d.status}${d.pages_failed ? ` (${d.pages_failed} fail)` : ''}` : `AI taiyaari: ${d.index_status}`)))))) : null,
        h('div', { class: 'card' }, h('h2', {}, '🐞 App errors'), errs.length ? h('ul', { class: 'small' }, errs.map((e) => h('li', {}, `${fmtDate(e.created_at)} · ${String(e.meta?.msg || '').slice(0, 160)}`)))
          : h('p', { class: 'muted small' }, 'Koi error record nahi hua 👍')));
    } catch (e) { fill(root, errorBox(e.message)); }
  })();
  return root;
}
