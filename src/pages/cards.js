import { h, fill, spinner, errorBox, toast } from '../ui.js';
import { md } from '../md.js';
import { topicPicker, inBatches } from './picker.js';
import { speakButton, speak, autoSpeak } from '../speak.js';
import { previewIntervals, fmtInterval } from '../fsrs.js';
import {
  CARD_LABEL, generateCards, cardStats, dueCards, listCards, rateCard, saveCard, deleteCard,
  toAnkiTxt, toCsv, parseImport, importCards, download,
} from '../study.js';

const field = (l, el) => h('label', { class: 'field' }, h('span', {}, l), el);
// Cloze: front par {{c1::x}} → [...], back par x highlight
const clozeFront = (t) => t.replace(/\{\{c\d+::(.+?)(?:::(.+?))?\}\}/g, (_, a, hint) => `[ ${hint || '...'} ]`);
const clozeBack = (t) => t.replace(/\{\{c\d+::(.+?)(?:::.+?)?\}\}/g, '**$1**');
const faceFront = (c) => (c.type === 'cloze' ? clozeFront(c.front) : c.front);
const faceBack = (c) => (c.type === 'cloze' ? clozeBack(c.front) + (c.back ? '\n\n' + c.back : '') : c.back);

function editor(card, onSaved, onCancel) {
  const type = h('select', {}, Object.entries(CARD_LABEL).filter(([k]) => k !== 'image').map(([k, l]) => h('option', { value: k, selected: (card.type || 'qa') === k }, l)));
  const front = h('textarea', { rows: 3, maxlength: 2000 }); front.value = card.front || '';
  const back = h('textarea', { rows: 3, maxlength: 4000 }); back.value = card.back || '';
  const tags = h('input', { type: 'text', value: (card.tags || []).join(' '), placeholder: 'tags (space se alag)' });
  const save = async (e) => {
    e.preventDefault();
    if (!front.value.trim()) return toast('Front khaali hai', 'bad');
    if (type.value === 'cloze' && !/\{\{c\d+::.+?\}\}/.test(front.value)) return toast('Cloze me {{c1::chhupa hissa}} likhna zaroori hai', 'bad');
    if (type.value !== 'cloze' && !back.value.trim()) return toast('Back (jawab) khaali hai', 'bad');
    try { onSaved(await saveCard({ ...card, type: type.value, front: front.value, back: back.value, tags: tags.value.split(/\s+/).filter(Boolean).slice(0, 6) })); toast('Save ho gaya', 'good'); }
    catch (err) { toast(/duplicate|unique/i.test(err.message) ? 'Ye card pehle se hai' : err.message, 'bad'); }
  };
  return h('form', { class: 'card editor', onsubmit: save }, field('Type', type), field('Front (sawal)', front),
    field('Back (jawab)', back), h('p', { class: 'muted small' }, 'Cloze example: Broca area {{c1::inferior frontal gyrus}} me hota hai'), tags,
    h('div', { class: 'row gap' }, h('button', { class: 'btn primary', type: 'submit' }, 'Save'), h('button', { class: 'btn', type: 'button', onclick: onCancel }, 'Cancel')));
}

// #/flashcards
export function cardsHome(ctx, params = {}) {
  const root = h('div', {}, spinner());
  (async () => {
    try {
      const [st, pick] = await Promise.all([cardStats(), topicPicker()]);
      const count = h('select', {}, [10, 20, 30, 50].map((n) => h('option', { value: n, selected: n === 20 }, `${n} tak`)));
      const status = h('p', { class: 'small muted' });
      const listBox = h('div', {}, spinner());
      const search = h('input', { type: 'search', placeholder: '🔍 Card dhoondho…' });
      let cards = [];

      const gen = async (from) => {
        const p = pick.value();
        status.textContent = from === 'wrong' ? 'Galat sawalon se cards bana raha hoon…' : 'AI cards bana raha hai…';
        try {
          const made = from === 'wrong'
            ? (await generateCards({ from: 'wrong', count: 20 })).cards
            : await inBatches(+count.value, 25, async (k) => (await generateCards({ document_id: p.document_id, page_from: p.page_from, page_to: p.page_to, count: k })).cards,
              (d, t) => { status.textContent = `${d}/${t} cards bane…`; });
          status.textContent = made.length ? `✅ ${made.length} naye cards bane (duplicate apne aap hata diye).` : 'Koi naya card nahi bana — is hisse ke cards shayad pehle se bane hain.';
          toast(`${made.length} cards bane`, made.length ? 'good' : 'info');
          refresh();
        } catch (e) { status.textContent = ''; toast(e.message, 'bad'); }
      };

      const paintList = () => {
        const q = search.value.trim().toLowerCase();
        const shown = cards.filter((c) => !q || c.front.toLowerCase().includes(q) || c.back.toLowerCase().includes(q) || (c.tags || []).some((t) => t.toLowerCase().includes(q)));
        fill(listBox, shown.length ? h('ul', { class: 'list' }, shown.slice(0, 300).map((c) => {
          const li = h('li', { class: 'cardrow' });
          const view = () => fill(li,
            h('div', { class: 'row between wrap' }, h('span', { class: 'badge muted' }, CARD_LABEL[c.type] || c.type),
              h('span', { class: 'muted small' }, c.state === 'new' ? 'Naya' : `Agla: ${new Date(c.due).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`)),
            h('div', { class: 'small' }, md(faceFront(c))), h('div', { class: 'small muted' }, md(faceBack(c))),
            h('div', { class: 'row gap wrap small' }, (c.tags || []).map((t) => h('span', { class: 'chip' }, '#' + t)),
              c.page_number && c.document_id ? h('a', { class: 'chip', href: `#/doc/${c.document_id}/page/${c.page_number}` }, `p${c.page_number}`) : null),
            h('div', { class: 'row gap' },
              h('button', { class: 'speak', onclick: () => fill(li, editor(c, (n) => { Object.assign(c, n); view(); }, view)) }, '✏️ Edit'),
              h('button', { class: 'speak', onclick: async () => { if (!confirm('Ye card delete karein?')) return; try { await deleteCard(c.id); cards = cards.filter((x) => x !== c); li.remove(); } catch (e) { toast(e.message, 'bad'); } } }, '🗑 Delete')));
          view(); return li;
        })) : h('p', { class: 'muted' }, cards.length ? 'Kuch nahi mila.' : 'Abhi koi card nahi. Upar se banao.'));
      };
      const refresh = async () => { try { cards = await listCards(); paintList(); } catch (e) { fill(listBox, errorBox(e.message)); } };
      search.addEventListener('input', paintList);

      const fileIn = h('input', { type: 'file', accept: '.txt,.csv,.tsv,text/plain,text/csv', hidden: true });
      fileIn.addEventListener('change', async () => {
        const f = fileIn.files[0]; if (!f) return;
        if (f.size > 5 * 1024 * 1024) return toast('File 5 MB se badi hai', 'bad');
        if (/\.apkg$/i.test(f.name)) return toast('.apkg abhi support nahi. Anki me "Export → Notes in Plain Text" karke .txt daalo.', 'bad');
        try {
          const parsed = parseImport(await f.text());
          if (!parsed.length) return toast('File me koi card nahi mila', 'bad');
          const added = await importCards(parsed);
          toast(`${added} cards import hue (${parsed.length - added} duplicate chhode)`, 'good'); refresh();
        } catch (e) { toast(e.message, 'bad'); }
        fileIn.value = '';
      });

      fill(root, h('h1', {}, '🃏 Flashcards'),
        h('div', { class: 'tiles' },
          h('div', { class: 'tile bad' }, h('div', { class: 'num' }, st.due), h('div', { class: 'muted small' }, 'Aaj revision')),
          h('div', { class: 'tile info' }, h('div', { class: 'num' }, st.fresh), h('div', { class: 'muted small' }, 'Naye')),
          h('div', { class: 'tile' }, h('div', { class: 'num' }, st.total), h('div', { class: 'muted small' }, 'Kul cards'))),
        h('a', { class: `btn primary full ${st.due + st.fresh ? '' : 'disabled'}`, href: st.due + st.fresh ? '#/review' : null }, st.due + st.fresh ? `▶ Review shuru karo (${st.due} revision + ${Math.min(20, st.fresh)} naye)` : 'Aaj ka review khatam 🎉'),
        h('div', { class: 'card' }, h('h2', {}, '✨ AI se cards banao'),
          pick.empty ? pick.el : h('div', {}, pick.el, field('Kitne cards', count),
            h('div', { class: 'row gap wrap' }, h('button', { class: 'btn primary', onclick: (e) => { e.target.disabled = true; gen('pages').finally(() => { e.target.disabled = false; }); } }, 'Is topic se banao'),
              h('button', { class: 'btn', onclick: (e) => { e.target.disabled = true; gen('wrong').finally(() => { e.target.disabled = false; }); } }, 'Galat sawalon se banao'))),
          status),
        h('div', { class: 'card' }, h('div', { class: 'row between wrap' }, h('h2', {}, 'Mere cards'),
          h('div', { class: 'row gap wrap' },
            h('button', { class: 'speak', onclick: () => { const box = h('div'); listBox.before(box); fill(box, editor({}, (n) => { cards.unshift(n); box.remove(); paintList(); }, () => box.remove())); } }, '➕ Naya'),
            h('button', { class: 'speak', onclick: () => cards.length ? download('study-companion-anki.txt', toAnkiTxt(cards)) : toast('Koi card nahi', 'bad') }, '⬇️ Anki'),
            h('button', { class: 'speak', onclick: () => cards.length ? download('study-companion-cards.csv', toCsv(cards), 'text/csv') : toast('Koi card nahi', 'bad') }, '⬇️ CSV'),
            h('button', { class: 'speak', onclick: () => fileIn.click() }, '⬆️ Import'), fileIn)),
          h('p', { class: 'muted small' }, 'Anki file: Anki me File → Import karo. Import: Anki ki "Notes in Plain Text" .txt ya CSV (front,back).'),
          search, listBox));
      refresh();
      if (params.from === 'wrong') gen('wrong');
    } catch (e) { fill(root, errorBox(e.message)); }
  })();
  return root;
}

// #/review
export function reviewSession() {
  const root = h('div', {}, spinner());
  (async () => {
    try {
      const queue = await dueCards(20);
      let done = 0, again = 0;
      const total = queue.length;
      const next = () => {
        const c = queue.shift();
        if (!c) {
          fill(root, h('h1', {}, '🎉 Review khatam!'), h('p', {}, `${done} cards dekhe${again ? `, ${again} baar "Again"` : ''}.`),
            h('p', { class: 'muted small' }, 'Jo "Again" kiye wo 10 minute baad phir aayenge. Kal ke cards kal dikhenge.'),
            h('a', { class: 'btn primary', href: '#/flashcards' }, 'Flashcards'));
          return;
        }
        const t0 = Date.now();
        const backBox = h('div', { class: 'back', hidden: true }, md(faceBack(c)),
          c.page_number && c.document_id ? h('a', { class: 'chip', href: `#/doc/${c.document_id}/page/${c.page_number}` }, `p${c.page_number}`) : null);
        const iv = previewIntervals(c);
        const rate = async (g) => {
          try {
            const updated = await rateCard(c, g, Date.now() - t0);
            done++;
            if (g === 1) { again++; queue.push({ ...c, ...updated }); } // isi session me phir se
            next();
          } catch (e) { toast(e.message, 'bad'); }
        };
        const btns = h('div', { class: 'rate', hidden: true },
          [[1, 'Again', 'bad'], [2, 'Hard', 'warn'], [3, 'Good', 'good'], [4, 'Easy', 'info']].map(([g, l, k]) =>
            h('button', { class: `btn r-${k}`, onclick: () => rate(g) }, h('b', {}, l), h('span', { class: 'small' }, fmtInterval(iv[g - 1])))));
        const show = h('button', { class: 'btn primary full', onclick: () => {
          backBox.hidden = false; btns.hidden = false; show.hidden = true;
          if (autoSpeak()) speak(faceBack(c), 'card');
        } }, 'Jawab dikhao');
        fill(root, h('div', { class: 'row between' }, h('a', { href: '#/flashcards', class: 'muted small' }, '← Band karo'),
          h('span', { class: 'muted small' }, `${done}/${total}${queue.length ? ` · ${queue.length + 1} baaki` : ''}`)),
          h('div', { class: 'card flash' }, h('span', { class: 'badge muted' }, CARD_LABEL[c.type] || c.type), md(faceFront(c)),
            h('div', { class: 'row', style: 'justify-content:flex-end' }, speakButton(() => faceFront(c))), backBox),
          show, btns,
          h('p', { class: 'muted small center' }, 'Pehle dimag me jawab socho, phir "Jawab dikhao" dabao. Imaandari se rate karo.'));
        if (autoSpeak()) speak(faceFront(c), 'card');
      };
      if (!total) { fill(root, h('h1', {}, 'Aaj koi card due nahi 🎉'), h('a', { class: 'btn', href: '#/flashcards' }, 'Flashcards')); return; }
      next();
    } catch (e) { fill(root, errorBox(e.message)); }
  })();
  return root;
}
