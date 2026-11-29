import { h, fill, spinner, errorBox, toast } from '../ui.js';
import { loadPerformance } from '../perfdata.js';
import { buildTest } from './tests.js';
import { teach } from '../ai.js';
import { ymd } from '../analytics.js';

export const pct = (x) => (x == null ? '—' : Math.round(x * 100) + '%');
export const hrs = (sec) => (sec >= 3600 ? `${(sec / 3600).toFixed(1)} ghante` : `${Math.round(sec / 60)} min`);
const STATUS = { weak: ['Kamzor', 'bad'], forgotten: ['Bhool rahe', 'warn'], strong: ['Mazboot', 'good'], learning: ['Seekh rahe', 'info'], new: ['Shuru nahi', 'muted'] };
export const statusBadge = (s) => { const [l, k] = STATUS[s] || [s, 'muted']; return h('span', { class: `badge ${k}` }, l); };

export async function practiceTopic(t, btn) {
  if (btn) { btn.disabled = true; btn.textContent = 'Ban raha hai…'; }
  try {
    const test = await buildTest({ p: { document_id: t.document_id, page_from: t.page_from, page_to: t.page_to, title: t.title, doc_title: t.doc_title }, n: 10, types: ['mcq', 'case', 'tf'] });
    location.hash = `#/test/${test.id}`;
  } catch (e) { toast(e.message, 'bad'); if (btn) { btn.disabled = false; btn.textContent = 'Practice'; } }
}
export async function studyTopic(t, btn) {
  if (btn) { btn.disabled = true; btn.textContent = 'Shuru…'; }
  try {
    const r = await teach({ step: 'start', document_id: t.document_id, title: t.title, page_from: t.page_from, page_to: t.page_to });
    sessionStorage.setItem('sc-first-' + r.session_id, JSON.stringify(r));
    location.hash = `#/teach/${r.session_id}`;
  } catch (e) { toast(e.message, 'bad'); if (btn) { btn.disabled = false; btn.textContent = 'Padho'; } }
}
export const topicActions = (t) => h('span', { class: 'row gap' },
  h('button', { class: 'speak', onclick: (e) => studyTopic(t, e.currentTarget) }, 'Padho'),
  h('button', { class: 'speak', onclick: (e) => practiceTopic(t, e.currentTarget) }, 'Practice'));

function bars(perDay) {
  const days = [...Array(14)].map((_, i) => ymd(new Date(Date.now() - (13 - i) * 86400000)));
  const max = Math.max(60, ...days.map((d) => perDay.get(d) || 0));
  return h('div', { class: 'bars' }, days.map((d) => {
    const s = perDay.get(d) || 0;
    return h('div', { class: 'barcol', title: `${d}: ${Math.round(s / 60)} min` },
      h('div', { class: 'barfill', style: `height:${Math.max(2, (s / max) * 100)}%` }), h('span', {}, d.slice(8)));
  }));
}

function advice(D) {
  const out = [];
  const { o, totals } = D;
  if (totals.due > 0) out.push(`Sabse pehle ${totals.due} overdue flashcards revise karo — overdue rehne se yaad tezi se girti hai.`);
  for (const t of o.weak.slice(0, 3)) out.push(`"${t.title}" kamzor hai (${pct(t.accuracy ?? t.retention)}). AI Tutor me "Dobara samjhao" se padho, phir 10 sawal ka practice.`);
  for (const t of o.forgotten.slice(0, 2)) out.push(`"${t.title}" ${t.idleDays} din se nahi dekha — 10 minute ka revision karo.`);
  if (totals.avgSec != null && totals.avgSec > 60) out.push(`MCQ par average ${totals.avgSec} sec lag rahe hain. Exam me ~60 sec milta hai — timed tests do.`);
  if (o.coverage < 0.5 && o.topics) out.push(`Sirf ${o.tested}/${o.topics} topics test hue hain. Mastery number tabhi sahi hoga jab baaki topics ke bhi sawal karoge.`);
  if (!out.length) out.push('Badhiya chal raha hai! Roz ke cards revise karte raho aur naye topic shuru karo.');
  return out;
}

// #/performance
export function performanceView() {
  const root = h('div', {}, spinner('Hisaab laga raha hoon…'));
  (async () => {
    try {
      const D = await loadPerformance();
      const { o, totals, stats } = D;
      const tile = (n, l, k = '') => h('div', { class: `tile ${k}` }, h('div', { class: 'num' }, n), h('div', { class: 'muted small' }, l));
      const byDoc = new Map();
      for (const t of stats) { if (!byDoc.has(t.document_id)) byDoc.set(t.document_id, []); byDoc.get(t.document_id).push(t); }
      fill(root, h('h1', {}, '📈 Performance'),
        h('div', { class: 'tiles' },
          tile(pct(o.mastery), `Mastery (${o.tested}/${o.topics} topics test hue)`, o.mastery == null ? '' : o.mastery >= 0.8 ? 'good' : o.mastery < 0.6 ? 'bad' : 'info'),
          tile(pct(totals.accuracy), `Accuracy (${totals.attempted} sawal)`),
          tile(pct(totals.retention), 'Yaad (card retention)'),
          tile(`${totals.streak} 🔥`, 'Din lagataar'),
          tile(hrs(totals.weekSec), 'Is hafte padhai'),
          tile(totals.avgSec == null ? '—' : `${totals.avgSec}s`, 'Har MCQ par time')),
        h('p', { class: 'muted small' }, 'Mastery sirf un topics ka hai jinme kam se kam 3 sawal ya 3 revise kiye cards hain — pages padhne se mastery nahi badhti.'),
        h('div', { class: 'card' }, h('h2', {}, '🧭 Sudhaar plan'), h('ul', {}, advice(D).map((a) => h('li', {}, a)))),
        h('div', { class: 'card' }, h('h2', {}, 'Pichhle 14 din ki padhai'), bars(totals.perDay), h('p', { class: 'muted small' }, `Kul (90 din): ${hrs(totals.studySec)}. Sirf tab gina jaata hai jab app khula ho aur aap use kar rahe ho.`)),
        [...byDoc.entries()].map(([docId, list]) => h('div', { class: 'card' }, h('h2', {}, list[0].doc_title),
          h('ul', { class: 'list' }, list.map((t) => h('li', { class: 'topicrow' },
            h('div', { class: 'row between wrap' }, h('b', {}, t.title), statusBadge(t.status)),
            h('div', { class: 'muted small' }, `p${t.page_from}–${t.page_to} · Mastery ${pct(t.mastery)} · Sahi ${pct(t.accuracy)} (${t.attempts}) · Yaad ${pct(t.retention)} (${t.reviewed} cards)${t.idleDays != null ? ` · ${t.idleDays} din pehle` : ''}`),
            topicActions(t)))))),
        !stats.length ? h('p', { class: 'muted' }, 'Abhi data nahi hai. PDF upload karo, padho aur test do.') : null);
    } catch (e) { fill(root, errorBox(e.message)); }
  })();
  return root;
}
