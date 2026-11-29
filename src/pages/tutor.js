import { h, fill, spinner, errorBox, toast, fmtDate } from '../ui.js';
import { md } from '../md.js';
import { listDocuments, getDocument, getHeadings } from '../docs.js';
import { ask, teach, listSessions, getMessages, getSession, topicsFromHeadings } from '../ai.js';
import { startIndex, getIndexJob, subscribe } from '../jobs.js';
import { speakButton, speak, autoSpeak, setPref, speechSupported } from '../speak.js';
import { micButton } from '../voice.js';

const pageChips = (docId, pages) => pages?.length
  ? h('div', { class: 'chips' }, h('span', { class: 'muted small' }, 'Source:'), pages.map((p) => h('a', { class: 'chip', href: `#/doc/${docId}/page/${p}` }, `p${p}`)))
  : null;

export function readyNote(doc, onReady) {
  const j = getIndexJob(doc.id);
  if (doc.index_status === 'ready' && !j) return null;
  const txt = h('p', { class: 'small' });
  const btn = h('button', { class: 'btn primary', onclick: () => startIndex(doc.id, onReady) }, doc.pages_indexed ? 'Jaari karo' : 'AI ke liye taiyaar karo');
  const box = h('div', { class: 'card soft' }, h('b', {}, '🧠 AI ke liye taiyaari'), txt, btn);
  const paint = () => {
    const jj = getIndexJob(doc.id);
    if (jj?.state === 'running') { btn.hidden = true; txt.textContent = `Pages ${jj.done}/${jj.total || doc.page_count} AI ki memory me ja rahe hain…`; }
    else if (jj?.state === 'error') { btn.hidden = false; txt.textContent = 'Ruk gaya: ' + jj.error; }
    else if (jj?.state === 'done') { box.remove(); }
    else txt.textContent = `AI ko is PDF ko "yaad" karna padega (${doc.pages_indexed}/${doc.page_count} pages ho chuke). Ek baar karna hai.`;
  };
  paint();
  const un = subscribe(() => { if (!box.isConnected) return un(); paint(); });
  return box;
}

// #/tutor
export function tutorHome() {
  const root = h('div', {}, spinner());
  (async () => {
    try {
      const docs = (await listDocuments()).filter((d) => d.page_count);
      fill(root, h('h1', {}, '🧑‍🏫 AI Tutor'),
        h('div', { class: 'row gap wrap', style: 'margin-bottom:1rem' }, h('a', { class: 'btn', href: '#/viva' }, '🎙 Voice Viva'), h('a', { class: 'btn', href: '#/graph' }, '🕸 Knowledge Graph')),
        h('p', { class: 'muted' }, 'Kaunsi PDF padhni hai?'),
        docs.length ? h('ul', { class: 'list card' }, docs.map((d) => h('li', {}, h('a', { href: `#/tutor/${d.id}`, class: 'row between' },
          h('span', {}, h('b', {}, d.title), h('div', { class: 'muted small' }, `${d.page_count} pages`)),
          h('span', { class: `badge ${d.index_status === 'ready' ? 'good' : 'warn'}` }, d.index_status === 'ready' ? 'AI ready' : 'Taiyaari baaki')))))
          : h('div', { class: 'card' }, 'Pehle Library me PDF daalo.', h('div', {}, h('a', { class: 'btn', href: '#/library' }, 'Library kholo'))));
    } catch (e) { fill(root, errorBox(e.message)); }
  })();
  return root;
}

// #/tutor/<docId>
export function tutorDoc(ctx, docId) {
  const root = h('div', {}, spinner());
  const load = async () => {
    try {
      const [doc, heads, sessions] = await Promise.all([getDocument(docId), getHeadings(docId), listSessions(docId)]);
      const topics = topicsFromHeadings(heads, doc.page_count || 1);
      const ready = doc.index_status === 'ready';
      fill(root,
        h('a', { href: '#/tutor', class: 'muted small' }, '← AI Tutor'),
        h('h1', {}, doc.title),
        readyNote(doc, load),
        h('div', { class: 'card' }, h('h2', {}, '💬 Is PDF se sawal pucho'),
          h('p', { class: 'muted small' }, 'Jawab PDF se aayega, page number ke saath.'),
          h('a', { class: `btn primary ${ready ? '' : 'disabled'}`, href: ready ? `#/ask/${docId}` : null, 'aria-disabled': ready ? null : 'true' }, 'Sawal pucho')),
        h('div', { class: 'card' }, h('h2', {}, '📖 Mujhe padhao — topic chuno'),
          h('p', { class: 'muted small' }, 'AI chhote hisson me padhayega aur beech me sawal puchega.'),
          h('ul', { class: 'outline' }, topics.map((t) => h('li', { class: `lv${t.level}` },
            h('button', { class: 'linkrow', disabled: !ready, onclick: async (e) => {
              e.currentTarget.disabled = true; e.currentTarget.textContent = 'Shuru ho raha hai…';
              try { const r = await teach({ step: 'start', document_id: docId, title: t.title, page_from: t.page_from, page_to: t.page_to });
                sessionStorage.setItem('sc-first-' + r.session_id, JSON.stringify(r)); location.hash = `#/teach/${r.session_id}`; }
              catch (err) { toast(err.message, 'bad'); load(); }
            } }, t.title, h('span', { class: 'muted small' }, ` · p${t.page_from}${t.page_to > t.page_from ? '–' + t.page_to : ''}`)))))),
        sessions.length ? h('div', { class: 'card' }, h('h2', {}, 'Pichli padhai'),
          h('ul', { class: 'list' }, sessions.map((s) => h('li', {}, h('a', { href: s.kind === 'teach' ? `#/teach/${s.id}` : `#/ask/${docId}/${s.id}`, class: 'row between' },
            h('span', {}, s.kind === 'teach' ? '📖 ' : '💬 ', s.title), h('span', { class: 'muted small' }, fmtDate(s.updated_at))))))) : null);
    } catch (e) { fill(root, errorBox(e.message, load)); }
  };
  load();
  return root;
}

function spoken(m) {
  const meta = m.meta || {};
  const v = meta.verdict;
  return [v === 'correct' ? 'Sahi jawab.' : v === 'partial' ? 'Aadha sahi.' : v === 'wrong' ? 'Galat.' : '', m.content,
    meta.missing?.length ? 'Chhoot gaya: ' + meta.missing.join(', ') + '.' : '',
    meta.misconception ? 'Galatfehmi: ' + meta.misconception : '',
    meta.question ? 'Sawal: ' + meta.question : '',
    meta.extra ? 'Extra jaankari, PDF se nahi: ' + meta.extra : ''].filter(Boolean).join(' ');
}

// Toggle: har naya AI jawab apne aap bolkar sunao (hands-free padhai)
function autoToggle() {
  if (!speechSupported()) return null;
  const cb = h('input', { type: 'checkbox', checked: autoSpeak() });
  cb.addEventListener('change', () => setPref('sc-tts-auto', cb.checked ? '1' : '0'));
  return h('label', { class: 'row gap small autospeak' }, cb, '🔊 Har jawab apne aap bolkar sunao');
}
const maybeSpeak = (m) => { if (autoSpeak()) speak(spoken(m), 'auto'); };

function bubble(docId, m) {
  const meta = m.meta || {};
  if (m.role === 'user') return h('div', { class: 'msg me' }, m.content);
  const v = meta.verdict;
  return h('div', { class: `msg ai ${v ? 'v-' + v : ''}` },
    v ? h('div', { class: `badge ${v === 'correct' ? 'good' : v === 'partial' ? 'warn' : 'bad'}` }, v === 'correct' ? '✅ Sahi' : v === 'partial' ? '🟡 Aadha sahi' : '❌ Galat') : null,
    md(m.content),
    meta.missing?.length ? h('div', { class: 'small' }, h('b', {}, 'Chhoot gaya: '), meta.missing.join(', ')) : null,
    meta.misconception ? h('div', { class: 'small bad' }, h('b', {}, 'Galatfehmi: '), meta.misconception) : null,
    meta.model_answer ? h('details', { class: 'small' }, h('summary', {}, 'Sahi jawab dekho'), md(meta.model_answer)) : null,
    meta.question ? h('div', { class: 'qbox' }, h('b', {}, '❓ Sawal: '), meta.question) : null,
    meta.found_in_pdf === false ? h('div', { class: 'badge warn' }, 'PDF me pakka jawab nahi mila') : null,
    meta.extra ? h('div', { class: 'extra' }, h('b', {}, 'ℹ️ Extra jaankari (PDF se nahi, AI ki general knowledge — verify karo):'), md(meta.extra)) : null,
    h('div', { class: 'row between wrap msgfoot' }, pageChips(docId, meta.pages) || h('span'), speakButton(() => spoken(m))));
}

// #/ask/<docId>[/<sessionId>]
export function askView(ctx, docId, sessionId) {
  let sid = sessionId || null;
  const log = h('div', { class: 'chat' });
  const input = h('textarea', { rows: 2, placeholder: 'Sawal likho… (jaise: PCOS me LH kyun badhta hai?)', maxlength: 2000 });
  const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Bhejo');
  const send = async (e) => {
    e.preventDefault();
    const q = input.value.trim(); if (!q) return;
    log.append(bubble(docId, { role: 'user', content: q }));
    const wait = h('div', { class: 'msg ai' }, spinner('Soch raha hoon…'));
    log.append(wait); wait.scrollIntoView({ block: 'end' });
    input.value = ''; btn.disabled = true;
    try {
      const r = await ask(docId, q, sid);
      if (!sid) { sid = r.session_id; history.replaceState(null, '', `#/ask/${docId}/${sid}`); }
      const am = { role: 'assistant', content: r.answer, meta: r };
      wait.replaceWith(bubble(docId, am)); maybeSpeak(am);
    } catch (err) { wait.replaceWith(h('div', { class: 'msg ai v-wrong' }, '⚠️ ' + err.message)); input.value = q; }
    btn.disabled = false; log.lastChild?.scrollIntoView({ block: 'end' });
  };
  const root = h('div', {},
    h('a', { href: `#/tutor/${docId}`, class: 'muted small' }, '← Wapas'),
    h('h1', {}, '💬 Sawal pucho'), autoToggle(), log,
    h('form', { class: 'composer', onsubmit: send }, input, micButton(input), btn));
  if (sid) getMessages(sid).then((ms) => { ms.forEach((m) => log.append(bubble(docId, m))); log.lastChild?.scrollIntoView({ block: 'end' }); })
    .catch((e) => log.append(errorBox(e.message)));
  return root;
}

// #/teach/<sessionId>
export function teachView(ctx, sessionId) {
  const root = h('div', {}, spinner());
  (async () => {
    try {
      const s = await getSession(sessionId);
      const docId = s.document_id;
      const log = h('div', { class: 'chat' });
      const bar = h('div', { class: 'bar' }, h('i'));
      const controls = h('div', { class: 'controls' });
      const answer = h('textarea', { rows: 2, placeholder: 'Apna jawab likho…', maxlength: 2000 });
      const ansForm = h('form', { class: 'composer' }, answer, micButton(answer), h('button', { class: 'btn primary', type: 'submit' }, 'Jawab do'));
      let state = s.state || {};
      let busy = false;

      const pub = (st) => ({ progress: st.total ? Math.min(1, ((st.piece?.to) ?? st.cursor) / st.total) : (st.progress ?? 0),
        has_question: st.has_question ?? !!st.question, finished: !!st.finished });
      let cur = pub(state);

      const act = async (step, extra = {}) => {
        if (busy) return; busy = true; paint();
        const wait = h('div', { class: 'msg ai' }, spinner(step === 'answer' ? 'Jawab check kar raha hoon…' : 'Padhane ki taiyaari…'));
        log.append(wait); wait.scrollIntoView({ block: 'end' });
        try {
          const r = await teach({ step, session_id: sessionId, ...extra });
          const am = { role: 'assistant', content: r.text, meta: r };
          wait.replaceWith(bubble(docId, am)); maybeSpeak(am);
          cur = { progress: r.state.progress, has_question: r.state.has_question, finished: r.state.finished, suggest: r.suggest_reteach };
          if (step === 'answer') answer.value = '';
        } catch (err) { wait.replaceWith(h('div', { class: 'msg ai v-wrong' }, '⚠️ ' + err.message)); }
        busy = false; paint(); log.lastChild?.scrollIntoView({ block: 'end' });
      };
      ansForm.addEventListener('submit', (e) => {
        e.preventDefault(); const a = answer.value.trim(); if (!a) return toast('Pehle jawab likho', 'bad');
        log.append(bubble(docId, { role: 'user', content: a })); act('answer', { answer: a });
      });
      const b = (label, step, cls = '') => h('button', { class: `btn ${cls}`, disabled: busy, onclick: () => act(step) }, label);
      const paint = () => {
        bar.firstChild.style.width = `${Math.round((cur.progress || 0) * 100)}%`;
        ansForm.hidden = !cur.has_question || cur.finished;
        fill(controls,
          cur.finished ? h('p', { class: 'good small' }, '🎉 Topic khatam! Upar ke self-check sawal khud try karo.') : null,
          cur.suggest ? h('p', { class: 'warn small' }, 'Lagta hai ye hissa thoda mushkil hai — "Dobara samjhao" dabao, phir aage badho.') : null,
          !cur.finished ? b('Aage badho ▶', 'continue', 'primary') : null,
          b('Dobara samjhao', 'again'), b('Example do', 'example'), b('Aur gehraai', 'deeper'),
          cur.has_question && !cur.finished ? b('💡 Hint', 'hint') : null);
      };

      fill(root,
        h('a', { href: `#/tutor/${docId}`, class: 'muted small' }, '← Topics'),
        h('h1', {}, '📖 ', s.title),
        h('div', { class: 'progress' }, bar, h('div', { class: 'muted small' }, `Pages ${state.page_from}–${state.page_to}`)),
        autoToggle(), log, ansForm, controls);

      const first = sessionStorage.getItem('sc-first-' + sessionId);
      const msgs = await getMessages(sessionId);
      msgs.forEach((m) => log.append(bubble(docId, m)));
      if (first) { sessionStorage.removeItem('sc-first-' + sessionId); const r = JSON.parse(first); cur = { progress: r.state.progress, has_question: r.state.has_question, finished: r.state.finished }; }
      paint();
      log.lastChild?.scrollIntoView({ block: 'end' });
    } catch (e) { fill(root, errorBox(e.message)); }
  })();
  return root;
}
