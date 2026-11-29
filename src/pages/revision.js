import { h, fill, spinner, errorBox, toast } from '../ui.js';
import { sb, must } from '../supabase.js';
import { loadPerformance } from '../perfdata.js';
import { planDay, ymd } from '../analytics.js';
import { practiceTopic, studyTopic, statusBadge, pct } from './performance.js';

const ICON = { review: '🃏', weak: '🩹', forgotten: '🔁', new: '📖', mock: '📝', custom: '✏️' };

// #/revision — aaj ka plan + revision queue
export function revisionView(ctx) {
  const root = h('div', {}, spinner('Aaj ka plan bana raha hoon…'));
  const today = ymd(new Date());
  (async () => {
    try {
      const D = await loadPerformance();
      const minutes = D.prefs.daily_minutes || 60;
      let saved = must(await sb.from('sc_study_plans').select('items').eq('day', today).maybeSingle());
      let items = saved?.items;
      let daysToExam = D.prefs.exam_date ? Math.ceil((new Date(D.prefs.exam_date + 'T23:59:59+05:30') - new Date()) / 86400000) : null;
      const save = async () => { try { must(await sb.from('sc_study_plans').upsert({ day: today, items })); } catch (e) { toast('Plan save nahi hua: ' + e.message, 'bad'); } };
      const regen = async () => {
        const p = planDay({ minutes, due: D.totals.due, fresh: D.totals.fresh, stats: D.stats, examDate: D.prefs.exam_date });
        items = p.items; daysToExam = p.daysToExam; await save(); draw();
      };
      if (!items) { const p = planDay({ minutes, due: D.totals.due, fresh: D.totals.fresh, stats: D.stats, examDate: D.prefs.exam_date }); items = p.items; await save(); }

      const exam = h('input', { type: 'date', value: D.prefs.exam_date || '' });
      const examName = h('input', { type: 'text', placeholder: 'Exam ka naam (jaise NEET PG)', value: D.prefs.exam_name || '', maxlength: 80 });
      const mins = h('input', { type: 'number', min: 5, max: 960, value: minutes });
      const saveExam = async () => {
        try {
          must(await sb.from('sc_learning_preferences').upsert({ user_id: ctx.user.id, exam_date: exam.value || null, exam_name: examName.value.trim() || null,
            daily_minutes: Math.min(960, Math.max(5, parseInt(mins.value, 10) || 60)) }));
          D.prefs.exam_date = exam.value || null; D.prefs.daily_minutes = +mins.value;
          toast('Save ho gaya — plan dobara bana raha hoon', 'good');
          location.reload();
        } catch (e) { toast(e.message, 'bad'); }
      };
      const list = h('div');
      const draw = () => {
        const total = items.reduce((a, i) => a + (i.done ? 0 : +i.minutes || 0), 0);
        const doneN = items.filter((i) => i.done).length;
        fill(list,
          h('div', { class: 'row between wrap' }, h('h2', {}, `Aaj ka plan (${doneN}/${items.length} ho gaye)`), h('span', { class: 'muted small' }, `${total} min baaki`)),
          h('div', { class: 'progress' }, h('div', { class: 'bar' }, h('i', { style: `width:${items.length ? Math.round((doneN / items.length) * 100) : 0}%` }))),
          items.map((it, idx) => {
            const cb = h('input', { type: 'checkbox', checked: !!it.done });
            cb.addEventListener('change', () => { it.done = cb.checked; save(); draw(); });
            const m = h('input', { type: 'number', min: 5, max: 300, value: it.minutes, class: 'mins', 'aria-label': 'Minute' });
            m.addEventListener('change', () => { it.minutes = Math.min(300, Math.max(5, +m.value || it.minutes)); save(); draw(); });
            const t = { document_id: it.document_id, page_from: it.page_from, page_to: it.page_to, title: it.title, doc_title: it.doc_title };
            const go = it.href ? h('a', { class: 'speak', href: it.href }, 'Shuru') : it.document_id
              ? h('button', { class: 'speak', onclick: (e) => (it.kind === 'new' || it.kind === 'weak' ? studyTopic(t, e.currentTarget) : practiceTopic(t, e.currentTarget)) }, it.kind === 'new' || it.kind === 'weak' ? 'Padho' : 'Practice')
              : null;
            return h('div', { class: `card planitem ${it.done ? 'done' : ''}` },
              h('div', { class: 'row gap' }, cb, h('div', { style: 'flex:1' },
                h('b', {}, `${ICON[it.kind] || '•'} ${it.title}`), it.doc_title ? h('div', { class: 'muted small' }, it.doc_title) : null,
                it.why ? h('div', { class: 'small' }, it.why) : null)),
              h('div', { class: 'row between wrap', style: 'margin-top:.5rem' },
                h('label', { class: 'row gap small' }, m, 'min'),
                h('span', { class: 'row gap' },
                  it.kind === 'weak' && it.document_id ? h('button', { class: 'speak', onclick: (e) => practiceTopic(t, e.currentTarget) }, 'Practice') : null,
                  go,
                  idx > 0 ? h('button', { class: 'speak', 'aria-label': 'Upar', onclick: () => { [items[idx - 1], items[idx]] = [items[idx], items[idx - 1]]; save(); draw(); } }, '↑') : null,
                  h('button', { class: 'speak', 'aria-label': 'Hatao', onclick: () => { items.splice(idx, 1); save(); draw(); } }, '✕'))));
          }),
          (() => {
            const inp = h('input', { type: 'text', placeholder: 'Apna kaam jodo (jaise: Harrison ch 12 padhna)', maxlength: 120 });
            return h('form', { class: 'row gap', onsubmit: (e) => { e.preventDefault(); if (!inp.value.trim()) return; items.push({ id: 'custom-' + Date.now(), kind: 'custom', title: inp.value.trim(), minutes: 20, done: false }); save(); draw(); } },
              inp, h('button', { class: 'btn', type: 'submit' }, '+ Jodo'));
          })());
      };

      const weakList = [...D.o.weak, ...D.o.forgotten];
      fill(root, h('h1', {}, '🔁 Revision'),
        daysToExam != null && daysToExam >= 0 ? h('div', { class: 'card soft' }, h('b', {}, `⏳ ${D.prefs.exam_name || 'Exam'}: ${daysToExam} din baaki`)) : null,
        h('div', { class: 'tiles' },
          h('a', { class: 'tile bad', href: '#/review' }, h('div', { class: 'num' }, D.totals.due), h('div', { class: 'muted small' }, 'Cards due')),
          h('div', { class: 'tile warn' }, h('div', { class: 'num' }, D.o.weak.length), h('div', { class: 'muted small' }, 'Kamzor topics')),
          h('div', { class: 'tile' }, h('div', { class: 'num' }, D.o.forgotten.length), h('div', { class: 'muted small' }, 'Bhool rahe'))),
        list,
        h('button', { class: 'btn', onclick: () => { if (confirm('Aaj ka plan dobara banayein? Aapke badlav hat jayenge.')) regen(); } }, '🔄 Plan dobara banao'),
        weakList.length ? h('div', { class: 'card', style: 'margin-top:1rem' }, h('h2', {}, 'Dhyan dene wale topics'),
          h('ul', { class: 'list' }, weakList.map((t) => h('li', { class: 'topicrow' }, h('div', { class: 'row between wrap' }, h('b', {}, t.title), statusBadge(t.status)),
            h('div', { class: 'muted small' }, `${t.doc_title} · Sahi ${pct(t.accuracy)} · Yaad ${pct(t.retention)}`),
            h('span', { class: 'row gap' }, h('button', { class: 'speak', onclick: (e) => studyTopic(t, e.currentTarget) }, 'Padho'), h('button', { class: 'speak', onclick: (e) => practiceTopic(t, e.currentTarget) }, 'Practice')))))) : null,
        h('details', { class: 'card' }, h('summary', {}, '⚙️ Exam date aur roz ka time'),
          h('label', { class: 'field' }, h('span', {}, 'Exam ka naam'), examName),
          h('label', { class: 'field' }, h('span', {}, 'Exam ki date'), exam),
          h('label', { class: 'field' }, h('span', {}, 'Roz kitne minute padhoge'), mins),
          h('button', { class: 'btn primary', onclick: saveExam }, 'Save')));
      draw();
    } catch (e) { fill(root, errorBox(e.message)); }
  })();
  return root;
}
