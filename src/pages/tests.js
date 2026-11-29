import { h, fill, spinner, errorBox, toast, fmtDate } from '../ui.js';
import { md } from '../md.js';
import { topicPicker, inBatches } from './picker.js';
import { speakButton } from '../speak.js';
import { micButton } from '../voice.js';
import { imageUrl } from '../plus.js';
import {
  TYPE_LABEL, AUTO_GRADED, questionBank, generateQuestions, gradeLocal, evalAnswer, scoreTest, createTest, getTest,
  listTests, questionsByIds, saveAttempts, testAttempts, finishTest, toggleBookmark, wrongNotebook, bookmarks, practiceStats,
} from '../study.js';

const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const field = (l, el) => h('label', { class: 'field' }, h('span', {}, l), el);
const letter = (i) => String.fromCharCode(65 + i);

/** Make a test from the question bank; asks AI for more questions when the bank is short. */
export async function buildTest({ p, types = ['mcq', 'case'], n = 10, minutes = 0, negative = 0, difficulty = 'mixed', onlyPyq = false, onStatus = () => {} }) {
  onStatus('Question bank dekh raha hoon…');
  let bank = await questionBank(p.document_id, p.page_from, p.page_to, types, onlyPyq);
  if (difficulty !== 'mixed') bank = bank.filter((q) => q.difficulty === difficulty);
  if (bank.length < n && !onlyPyq) {
    const need = n - bank.length;
    onStatus(`AI ${need} naye sawal bana raha hai… (thoda time lagega)`);
    const made = await inBatches(need, 10, async (k) => (await generateQuestions({ document_id: p.document_id, page_from: p.page_from, page_to: p.page_to, count: k, types, difficulty })).questions,
      (d, t) => onStatus(`AI ne ${d}/${t} sawal banaye…`));
    bank = bank.concat(made);
  }
  if (!bank.length) throw new Error(onlyPyq ? 'Is topic me koi PYQ nahi mila. Pehle "PYQ PDF se sawal nikalo" karo.' : 'Sawal nahi ban paaye. Dobara try karo.');
  const qs = shuffle(bank).slice(0, n);
  return createTest({ document_id: p.document_id, title: `${p.doc?.title ?? p.doc_title ?? ''} · ${p.title}`.slice(0, 200),
    config: { count: qs.length, minutes, negative, types, page_from: p.page_from, page_to: p.page_to }, question_ids: qs.map((q) => q.id) });
}

// #/tests
export function testsHome() {
  const root = h('div', {}, spinner());
  (async () => {
    try {
      const [pick, tests, st] = await Promise.all([topicPicker(), listTests(), practiceStats()]);
      const count = h('select', {}, [5, 10, 20, 30, 50].map((n) => h('option', { value: n, selected: n === 10 }, `${n} sawal`)));
      const mins = h('select', {}, [['0', 'Bina timer'], ['5', '5 min'], ['10', '10 min'], ['20', '20 min'], ['30', '30 min'], ['60', '60 min']].map(([v, l]) => h('option', { value: v, selected: v === '10' }, l)));
      const neg = h('select', {}, [['0', 'Nahi'], ['0.25', '−¼ (NEET PG jaisa)'], ['0.33', '−⅓'], ['1', '−1']].map(([v, l]) => h('option', { value: v }, l)));
      const diff = h('select', {}, [['mixed', 'Mix'], ['easy', 'Aasaan'], ['medium', 'Medium'], ['hard', 'Mushkil']].map(([v, l]) => h('option', { value: v }, l)));
      const boxes = Object.entries(TYPE_LABEL).map(([k, l]) => {
        const cb = h('input', { type: 'checkbox', value: k, checked: k === 'mcq' || k === 'case' });
        return h('label', { class: 'row gap small chk' }, cb, l, AUTO_GRADED.includes(k) ? null : h('span', { class: 'muted' }, ' (AI check)'));
      });
      const onlyPyq = h('input', { type: 'checkbox' });
      const status = h('p', { class: 'small muted' });
      const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Test shuru karo');

      const start = async (e) => {
        e.preventDefault();
        const p = pick.value();
        const types = boxes.map((b) => b.querySelector('input')).filter((c) => c.checked).map((c) => c.value);
        if (!types.length) return toast('Kam se kam ek type chuno', 'bad');
        const n = +count.value;
        btn.disabled = true;
        try {
          const t = await buildTest({ p, types, n, minutes: +mins.value, negative: +neg.value, difficulty: diff.value, onlyPyq: onlyPyq.checked, onStatus: (m) => { status.textContent = m; } });
          location.hash = `#/test/${t.id}`;
        } catch (err) { toast(err.message, 'bad'); status.textContent = ''; }
        btn.disabled = false;
      };

      const pyqBtn = h('button', { class: 'btn', type: 'button', onclick: async (e) => {
        const p = pick.value(); const b = e.currentTarget; b.disabled = true; status.textContent = 'PDF se purane exam ke sawal nikal raha hoon…';
        try {
          const r = await generateQuestions({ document_id: p.document_id, page_from: p.page_from, page_to: p.page_to, pyq: true });
          toast(`${r.questions.length} PYQ mile aur save hue`, 'good'); status.textContent = `${r.questions.length} PYQ save hue (${r.rejected} chhode — adhure/duplicate the).`;
        } catch (err) { toast(err.message, 'bad'); status.textContent = ''; }
        b.disabled = false;
      } }, '📄 Ye PDF PYQ hai — sawal jaise hain waise nikalo');

      fill(root, h('h1', {}, '📝 Practice Tests'),
        h('div', { class: 'tiles' },
          h('div', { class: 'tile' }, h('div', { class: 'num' }, st.attempted), h('div', { class: 'muted small' }, 'Sawal kiye')),
          h('div', { class: 'tile' }, h('div', { class: 'num' }, st.accuracy == null ? '—' : st.accuracy + '%'), h('div', { class: 'muted small' }, 'Sahi')),
          h('a', { class: 'tile', href: '#/notebook' }, h('div', { class: 'num' }, '📕'), h('div', { class: 'muted small' }, 'Galat sawal notebook')),
          h('a', { class: 'tile', href: '#/bookmarks' }, h('div', { class: 'num' }, '🔖'), h('div', { class: 'muted small' }, 'Bookmarks'))),
        pick.empty ? h('div', { class: 'card' }, pick.el) : h('form', { class: 'card', onsubmit: start },
          h('h2', {}, 'Naya test'), pick.el,
          h('div', { class: 'grid2' }, field('Kitne sawal', count), field('Timer', mins), field('Negative marking', neg), field('Difficulty', diff)),
          h('div', { class: 'field' }, h('span', {}, 'Sawal ke type'), h('div', { class: 'chks' }, boxes)),
          h('label', { class: 'row gap small chk' }, onlyPyq, 'Sirf asli PYQ (AI wale nahi)'),
          h('div', { class: 'row gap wrap' }, btn, pyqBtn), status),
        tests.length ? h('div', { class: 'card' }, h('h2', {}, 'Pichle test'), h('ul', { class: 'list' }, tests.map((t) => h('li', {},
          h('a', { href: t.finished_at ? `#/test/${t.id}/result` : `#/test/${t.id}`, class: 'row between' },
            h('span', {}, h('b', {}, t.title), h('div', { class: 'muted small' }, fmtDate(t.started_at))),
            t.finished_at ? h('span', { class: 'badge info' }, `${t.score}/${t.max_score}`) : h('span', { class: 'badge warn' }, 'Adhoora')))))) : null);
    } catch (e) { fill(root, errorBox(e.message)); }
  })();
  return root;
}

function qImage(q) {
  if (!q.image_path) return null;
  const img = h('img', { class: 'pageimg', alt: 'Sawal ki image' });
  imageUrl(q.image_path).then((u) => { if (u) img.src = u; else img.remove(); });
  return img;
}

function srcBadge(q) { return q.source === 'pyq' ? h('span', { class: 'badge good' }, 'Asli PYQ') : h('span', { class: 'badge muted' }, 'AI practice'); }

// #/test/<id>
export function testRun(ctx, id) {
  const root = h('div', {}, spinner());
  let timerId;
  (async () => {
    try {
      const t = await getTest(id);
      if (t.finished_at) { location.hash = `#/test/${id}/result`; return; }
      const qs = await questionsByIds(t.question_ids);
      const keyS = 'sc-test-' + id;
      let saved = {}; try { saved = JSON.parse(sessionStorage.getItem(keyS) || '{}'); } catch {}
      const ans = saved.ans || {}, times = saved.times || {};
      let i = saved.i || 0, shownAt = Date.now();
      const endAt = t.config.minutes ? new Date(t.started_at).getTime() + t.config.minutes * 60000 : null;
      const persist = () => { try { sessionStorage.setItem(keyS, JSON.stringify({ ans, times, i })); } catch {} };
      const clock = h('span', { class: 'badge info' });
      const body = h('div');
      const palette = h('div', { class: 'palette' });

      const track = () => { const q = qs[i]; times[q.id] = (times[q.id] || 0) + (Date.now() - shownAt); shownAt = Date.now(); };
      const go = (n) => { track(); i = Math.max(0, Math.min(qs.length - 1, n)); persist(); draw(); };

      const draw = () => {
        const q = qs[i];
        const a = ans[q.id];
        let input;
        if (Array.isArray(q.options) && q.options.length) {
          input = h('div', { class: 'opts' }, q.options.map((o, k) => {
            const sel = q.type === 'multi' ? (a || []).includes(k) : a === k;
            return h('button', { type: 'button', class: `opt ${sel ? 'sel' : ''}`, onclick: () => {
              if (q.type === 'multi') { const s = new Set(a || []); s.has(k) ? s.delete(k) : s.add(k); ans[q.id] = [...s].sort(); }
              else ans[q.id] = a === k ? undefined : k;
              persist(); draw();
            } }, h('b', {}, letter(k) + '. '), o);
          }));
        } else if (q.type === 'tf') {
          input = h('div', { class: 'opts two' }, [[true, 'True / Sahi'], [false, 'False / Galat']].map(([v, l]) =>
            h('button', { type: 'button', class: `opt ${a === v ? 'sel' : ''}`, onclick: () => { ans[q.id] = a === v ? undefined : v; persist(); draw(); } }, l)));
        } else {
          input = h('textarea', { rows: 3, placeholder: 'Apna jawab likho…', maxlength: 2000 });
          input.value = a || '';
          input.addEventListener('input', () => { ans[q.id] = input.value; persist(); paintPalette(); });
          input = h('div', {}, input, h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:.4rem' }, micButton(input, { label: '🎤 Bolkar likho' })));
        }
        fill(body,
          h('div', { class: 'row between wrap' }, h('span', { class: 'muted small' }, `Sawal ${i + 1} / ${qs.length} · ${TYPE_LABEL[q.type]}${q.type === 'multi' ? ' (ek se zyada sahi)' : ''}`), srcBadge(q)),
          h('div', { class: 'card qcard' }, qImage(q), md(q.stem), input),
          h('div', { class: 'row between' },
            h('button', { class: 'btn', disabled: i === 0, onclick: () => go(i - 1) }, '← Pichla'),
            i < qs.length - 1 ? h('button', { class: 'btn primary', onclick: () => go(i + 1) }, 'Agla →')
              : h('button', { class: 'btn primary', onclick: () => submit(false) }, 'Submit ✓')));
        paintPalette();
      };
      const paintPalette = () => fill(palette, qs.map((q, k) => {
        const a = ans[q.id]; const done = !(a === undefined || a === '' || (Array.isArray(a) && !a.length));
        return h('button', { class: `pal ${done ? 'done' : ''} ${k === i ? 'cur' : ''}`, onclick: () => go(k) }, k + 1);
      }));

      let submitting = false;
      const submit = async (auto) => {
        if (submitting) return;
        const left = qs.filter((q) => { const a = ans[q.id]; return a === undefined || a === '' || (Array.isArray(a) && !a.length); }).length;
        if (!auto && left && !confirm(`${left} sawal khaali hain. Phir bhi submit karein?`)) return;
        submitting = true; track(); clearInterval(timerId);
        fill(root, spinner('Check kar raha hoon…'));
        try {
          const rows = [];
          let k = 0;
          for (const q of qs) {
            const a = ans[q.id];
            let verdict = gradeLocal(q, a), feedback = null;
            if (verdict === null) {
              k++; fill(root, spinner(`AI likhe hue jawab check kar raha hai… (${k})`));
              try { const r = await evalAnswer(q.id, a); verdict = r.verdict; feedback = [r.feedback, r.missing?.length ? 'Chhoot gaya: ' + r.missing.join(', ') : '', r.misconception ? 'Galatfehmi: ' + r.misconception : ''].filter(Boolean).join('\n'); }
              catch (e) { verdict = 'partial'; feedback = 'AI check nahi ho paaya (' + e.message + ') — model answer se khud milao.'; }
            }
            rows.push({ question_id: q.id, test_id: id, answer: a === undefined ? null : a, verdict, time_ms: Math.round(times[q.id] || 0), feedback });
          }
          await saveAttempts(rows);
          await finishTest(id, scoreTest(rows.map((r) => r.verdict), t.config.negative || 0));
          sessionStorage.removeItem(keyS);
          location.hash = `#/test/${id}/result`;
        } catch (e) { submitting = false; fill(root, errorBox(e.message, () => submit(true))); }
      };

      if (endAt) {
        const tick = () => {
          const ms = endAt - Date.now();
          if (ms <= 0) { clock.textContent = '⏰ 0:00'; submit(true); return; }
          clock.textContent = `⏱ ${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
          clock.classList.toggle('bad', ms < 60000);
        };
        tick(); timerId = setInterval(tick, 1000);
        window.addEventListener('hashchange', () => clearInterval(timerId), { once: true });
      }
      fill(root, h('div', { class: 'row between' }, h('h1', {}, '📝 Test'), endAt ? clock : null),
        h('p', { class: 'muted small' }, t.title, t.config.negative ? ` · galat par −${t.config.negative}` : ''),
        body, h('details', { class: 'card', open: true }, h('summary', {}, 'Sab sawal'), palette),
        h('button', { class: 'btn danger', onclick: () => submit(false) }, 'Test khatam karo'));
      draw();
    } catch (e) { fill(root, errorBox(e.message)); }
  })();
  return root;
}

function answerText(q, a) {
  if (a === null || a === undefined || a === '') return '—';
  if (Array.isArray(q.options) && q.options.length) return (Array.isArray(a) ? a : [a]).map((k) => `${letter(k)}. ${q.options[k] ?? ''}`).join(', ');
  if (q.type === 'tf') return a ? 'True' : 'False';
  return String(a);
}
function correctText(q) {
  if (Array.isArray(q.options) && q.options.length) return answerText(q, q.answer);
  if (q.type === 'tf') return q.answer ? 'True' : 'False';
  return String(q.answer);
}

export function reviewItem(q, att) {
  const v = att?.verdict;
  const bm = h('button', { class: 'speak', type: 'button', onclick: async () => { try { await toggleBookmark(q); bm.textContent = q.bookmarked ? '🔖 Saved' : '🔖 Save'; } catch (e) { toast(e.message, 'bad'); } } }, q.bookmarked ? '🔖 Saved' : '🔖 Save');
  const spoken = `Sawal: ${q.stem}. Sahi jawab: ${correctText(q)}. ${q.explanation || ''}`;
  return h('div', { class: `card rv ${v ? 'v-' + v : ''}` },
    h('div', { class: 'row between wrap' }, v ? h('span', { class: `badge ${v === 'correct' ? 'good' : v === 'partial' ? 'warn' : v === 'wrong' ? 'bad' : 'muted'}` },
      { correct: '✅ Sahi', partial: '🟡 Aadha', wrong: '❌ Galat', skipped: '⏭ Chhoda' }[v]) : h('span'), srcBadge(q)),
    qImage(q), md(q.stem),
    att ? h('p', { class: 'small' }, h('b', {}, 'Aapka jawab: '), answerText(q, att.answer)) : null,
    h('p', { class: 'small good' }, h('b', {}, 'Sahi jawab: '), correctText(q)),
    att?.feedback ? h('div', { class: 'small' }, md(att.feedback)) : null,
    q.explanation ? h('details', { class: 'small' }, h('summary', {}, 'Explanation'), md(q.explanation)) : null,
    h('div', { class: 'row between wrap msgfoot' },
      q.page_number && q.document_id ? h('a', { class: 'chip', href: `#/doc/${q.document_id}/page/${q.page_number}` }, `p${q.page_number}`) : h('span', { class: 'muted small' }, 'page ref nahi'),
      h('span', { class: 'row gap' }, bm, speakButton(spoken))));
}

// #/test/<id>/result
export function testResult(ctx, id) {
  const root = h('div', {}, spinner());
  (async () => {
    try {
      const t = await getTest(id);
      const [qs, atts] = await Promise.all([questionsByIds(t.question_ids), testAttempts(id)]);
      const am = new Map(atts.map((a) => [a.question_id, a]));
      const pct = t.max_score ? Math.round((Math.max(0, t.score) / t.max_score) * 100) : 0;
      const avgSec = atts.length ? Math.round(atts.reduce((s, a) => s + (a.time_ms || 0), 0) / atts.length / 1000) : 0;
      const filterSel = h('select', {}, [['all', 'Sab'], ['wrong', 'Sirf galat/aadhe'], ['skipped', 'Chhode hue']].map(([v, l]) => h('option', { value: v }, l)));
      const list = h('div');
      const paint = () => fill(list, qs.filter((q) => {
        const v = am.get(q.id)?.verdict;
        return filterSel.value === 'all' || (filterSel.value === 'wrong' ? v === 'wrong' || v === 'partial' : v === 'skipped');
      }).map((q) => reviewItem(q, am.get(q.id))));
      filterSel.addEventListener('change', paint);
      fill(root, h('a', { href: '#/tests', class: 'muted small' }, '← Practice Tests'), h('h1', {}, 'Result'),
        h('p', { class: 'muted small' }, t.title),
        h('div', { class: 'tiles' },
          h('div', { class: 'tile' }, h('div', { class: 'num' }, `${t.score}/${t.max_score}`), h('div', { class: 'muted small' }, `Score (${pct}%)`)),
          h('div', { class: 'tile good' }, h('div', { class: 'num' }, t.correct), h('div', { class: 'muted small' }, 'Sahi')),
          h('div', { class: 'tile bad' }, h('div', { class: 'num' }, t.wrong), h('div', { class: 'muted small' }, 'Galat')),
          h('div', { class: 'tile' }, h('div', { class: 'num' }, t.skipped), h('div', { class: 'muted small' }, 'Chhode')),
          h('div', { class: 'tile' }, h('div', { class: 'num' }, `${avgSec}s`), h('div', { class: 'muted small' }, 'Har sawal par')),
        ),
        t.config.negative ? h('p', { class: 'small muted' }, `Negative marking: galat par −${t.config.negative}. Likhe hue jawab me "aadha sahi" = ½ number.`) : null,
        h('div', { class: 'row gap wrap' }, h('a', { class: 'btn primary', href: '#/flashcards?from=wrong' }, '🃏 Galtiyon se flashcards banao'), h('a', { class: 'btn', href: '#/tests' }, 'Naya test')),
        h('div', { class: 'row between', style: 'margin:1rem 0 .5rem' }, h('h2', {}, 'Har sawal'), filterSel), list);
      paint();
    } catch (e) { fill(root, errorBox(e.message)); }
  })();
  return root;
}

// #/notebook and #/bookmarks
export function notebookView(ctx, kind = 'wrong') {
  const root = h('div', {}, spinner());
  (async () => {
    try {
      const items = kind === 'wrong' ? await wrongNotebook() : await bookmarks();
      fill(root, h('a', { href: '#/tests', class: 'muted small' }, '← Practice Tests'),
        h('h1', {}, kind === 'wrong' ? '📕 Galat sawal notebook' : '🔖 Bookmarks'),
        kind === 'wrong' ? h('p', { class: 'muted small' }, 'Jo sawal kabhi galat ya aadhe hue. ✅ = baad me sahi kar liya.') : null,
        kind === 'wrong' && items.length ? h('a', { class: 'btn primary', href: '#/flashcards?from=wrong' }, '🃏 Inse flashcards banao') : null,
        items.length ? items.map((q) => h('div', {}, kind === 'wrong' ? h('p', { class: 'small muted' }, `${q.misses}× galat ${q.fixed ? '· ✅ ab sahi' : ''}`) : null, reviewItem(q, null)))
          : h('p', { class: 'muted' }, kind === 'wrong' ? 'Abhi koi galat sawal nahi. Test do!' : 'Koi bookmark nahi. Result me 🔖 dabao.'));
    } catch (e) { fill(root, errorBox(e.message)); }
  })();
  return root;
}
