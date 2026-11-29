import { h, fill, spinner, errorBox, badge, fmtDate } from '../ui.js';
import { stats } from '../docs.js';
import { cardStats, practiceStats } from '../study.js';

export function homeView(ctx) {
  const root = h('div', {}, spinner());
  const load = async () => {
    fill(root, spinner());
    try {
      const [s, cs, ps] = await Promise.all([stats(), cardStats(), practiceStats()]);
      const tile = (n, label) => h('div', { class: 'tile' }, h('div', { class: 'num' }, n), h('div', { class: 'muted small' }, label));
      fill(root, 
        h('div', { class: 'row between' }, h('h1', {}, `Namaste${ctx.user.email ? ', ' + ctx.user.email.split('@')[0] : ''} 👋`), h('a', { class: 'speak', href: '#/settings', 'aria-label': 'Settings' }, '⚙️')),
        h('p', { class: 'muted' }, 'Aaj kya padhna hai? Pehle apni PDF library me daalo.'),
        h('div', { class: 'tiles' },
          tile(s.docs, 'PDFs'), tile(s.pages, 'Total pages'), tile(cs.due, 'Aaj card revision'), tile(cs.total, 'Flashcards'),
          tile(ps.attempted, 'Sawal kiye'), tile(ps.accuracy == null ? '—' : ps.accuracy + '%', 'Accuracy')),
        cs.due + cs.fresh ? h('a', { class: 'btn primary full', href: '#/review', style: 'margin-bottom:1rem' }, `▶ Aaj ke ${cs.due + Math.min(20, cs.fresh)} cards revise karo`) : null,
        h('div', { class: 'card' },
          h('div', { class: 'row between' }, h('h2', {}, 'Haal ki PDFs'), h('a', { class: 'btn', href: '#/library' }, '+ PDF daalo')),
          s.recent.length ? h('ul', { class: 'list' }, s.recent.map((d) =>
            h('li', {}, h('a', { href: `#/doc/${d.id}`, class: 'row between' },
              h('span', {}, h('b', {}, d.title), h('div', { class: 'muted small' }, `${d.page_count ?? '?'} pages · ${fmtDate(d.created_at)}`)),
              badge(d.status)))))
            : h('p', { class: 'muted' }, 'Abhi koi PDF nahi. Library me jaake pehli PDF upload karo.')),
        h('div', { class: 'card soft' }, h('b', {}, 'Mastery score aur weak topics '),
          'Phase 4 me aayenge. Yahan sirf asli data dikhta hai — koi fake number nahi.'));
    } catch (e) { fill(root, errorBox(e.message, load)); }
  };
  load();
  return root;
}
