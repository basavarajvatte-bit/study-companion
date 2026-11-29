import { h, fill, spinner, errorBox, badge, fmtDate } from '../ui.js';
import { stats } from '../docs.js';

export function homeView(ctx) {
  const root = h('div', {}, spinner());
  const load = async () => {
    fill(root, spinner());
    try {
      const s = await stats();
      const tile = (n, label) => h('div', { class: 'tile' }, h('div', { class: 'num' }, n), h('div', { class: 'muted small' }, label));
      fill(root, 
        h('h1', {}, `Namaste${ctx.user.email ? ', ' + ctx.user.email.split('@')[0] : ''} 👋`),
        h('p', { class: 'muted' }, 'Aaj kya padhna hai? Pehle apni PDF library me daalo.'),
        h('div', { class: 'tiles' },
          tile(s.docs, 'PDFs'), tile(s.pages, 'Total pages'), tile(s.processed, 'Poori padhi gayi'), tile(s.needAttention, 'Dhyan chahiye')),
        h('div', { class: 'card' },
          h('div', { class: 'row between' }, h('h2', {}, 'Haal ki PDFs'), h('a', { class: 'btn', href: '#/library' }, '+ PDF daalo')),
          s.recent.length ? h('ul', { class: 'list' }, s.recent.map((d) =>
            h('li', {}, h('a', { href: `#/doc/${d.id}`, class: 'row between' },
              h('span', {}, h('b', {}, d.title), h('div', { class: 'muted small' }, `${d.page_count ?? '?'} pages · ${fmtDate(d.created_at)}`)),
              badge(d.status)))))
            : h('p', { class: 'muted' }, 'Abhi koi PDF nahi. Library me jaake pehli PDF upload karo.')),
        h('div', { class: 'card soft' }, h('b', {}, 'Mastery score, flashcards, revision '),
          'Phase 3–4 me aayenge. Tab tak yahan sirf asli data dikhega — koi fake number nahi.'));
    } catch (e) { fill(root, errorBox(e.message, load)); }
  };
  load();
  return root;
}
