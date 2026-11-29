import { h, fill, spinner, errorBox, badge, fmtDate } from '../ui.js';
import { stats } from '../docs.js';
import { loadPerformance } from '../perfdata.js';
import { pct, hrs } from './performance.js';

export function homeView(ctx) {
  const root = h('div', {}, spinner());
  const load = async () => {
    fill(root, spinner());
    try {
      const [s, D] = await Promise.all([stats(), loadPerformance()]);
      const cs = { due: D.totals.due, fresh: D.totals.fresh, total: null };
      const tile = (n, label) => h('div', { class: 'tile' }, h('div', { class: 'num' }, n), h('div', { class: 'muted small' }, label));
      fill(root, 
        h('div', { class: 'row between' }, h('h1', {}, `Namaste${ctx.user.email ? ', ' + ctx.user.email.split('@')[0] : ''} 👋`), h('a', { class: 'speak', href: '#/settings', 'aria-label': 'Settings' }, '⚙️')),
        h('p', { class: 'muted' }, 'Aaj kya padhna hai? Pehle apni PDF library me daalo.'),
        h('div', { class: 'tiles' },
          tile(`${D.totals.streak} 🔥`, 'Din lagataar'), tile(cs.due, 'Aaj card revision'), tile(pct(D.o.mastery), `Mastery (${D.o.tested}/${D.o.topics} topics)`),
          tile(pct(D.totals.accuracy), `Accuracy (${D.totals.attempted} sawal)`), tile(hrs(D.totals.studySec), 'Kul padhai'), tile(s.docs, 'PDFs')),
        h('div', { class: 'row gap wrap', style: 'margin-bottom:1rem' }, h('a', { class: 'btn', href: '#/revision' }, '🔁 Aaj ka plan'), h('a', { class: 'btn', href: '#/library' }, '📚 My Library'), h('a', { class: 'btn', href: '#/performance' }, '📈 Performance'), h('a', { class: 'btn', href: '#/viva' }, '🎙 Viva'), h('a', { class: 'btn', href: '#/graph' }, '🕸 Graph')),
        cs.due + cs.fresh ? h('a', { class: 'btn primary full', href: '#/review', style: 'margin-bottom:1rem' }, `▶ Aaj ke ${cs.due + Math.min(20, cs.fresh)} cards revise karo`) : null,
        h('div', { class: 'card' },
          h('div', { class: 'row between' }, h('h2', {}, 'Haal ki PDFs'), h('a', { class: 'btn', href: '#/library' }, '+ PDF daalo')),
          s.recent.length ? h('ul', { class: 'list' }, s.recent.map((d) =>
            h('li', {}, h('a', { href: `#/doc/${d.id}`, class: 'row between' },
              h('span', {}, h('b', {}, d.title), h('div', { class: 'muted small' }, `${d.page_count ?? '?'} pages · ${fmtDate(d.created_at)}`)),
              badge(d.status)))))
            : h('p', { class: 'muted' }, 'Abhi koi PDF nahi. Library me jaake pehli PDF upload karo.')),
        D.o.weak.length ? h('div', { class: 'card soft' }, h('b', {}, '🩹 Kamzor topics: '), D.o.weak.slice(0, 4).map((t) => t.title).join(', '), ' — ', h('a', { href: '#/revision' }, 'Revision me dekho')) : null);
    } catch (e) { fill(root, errorBox(e.message, load)); }
  };
  load();
  return root;
}
