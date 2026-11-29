// 🎙 Voice viva: AI bolkar sawal puchta hai, aap bolkar jawab dete ho, AI check karke bolkar batata hai.
import { h, fill, spinner, errorBox, toast } from '../ui.js';
import { md } from '../md.js';
import { topicPicker, inBatches } from './picker.js';
import { speakAsync, stop as stopSpeak } from '../speak.js';
import { micButton, micSupported } from '../voice.js';
import { questionBank, generateQuestions, evalAnswer, createTest, saveAttempts, finishTest, scoreTest } from '../study.js';

const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);

// #/viva
export function vivaView() {
  const root = h('div', {}, spinner());
  (async () => {
    try {
      const pick = await topicPicker();
      const count = h('select', {}, [5, 10, 15].map((n) => h('option', { value: n }, `${n} sawal`)));
      const status = h('p', { class: 'small muted' });
      const start = async (btn) => {
        const p = pick.value(); btn.disabled = true;
        try {
          status.textContent = 'Viva ke sawal dhoondh raha hoon…';
          const types = ['viva', 'oneliner', 'why'];
          let bank = await questionBank(p.document_id, p.page_from, p.page_to, types);
          const n = +count.value;
          if (bank.length < n) {
            status.textContent = 'AI viva sawal bana raha hai…';
            bank = bank.concat(await inBatches(n - bank.length, 10, async (k) => (await generateQuestions({ document_id: p.document_id, page_from: p.page_from, page_to: p.page_to, count: k, types })).questions));
          }
          if (!bank.length) throw new Error('Sawal nahi ban paaye, dobara try karo.');
          const qs = shuffle(bank).slice(0, n);
          const test = await createTest({ document_id: p.document_id, title: `🎙 Viva · ${p.title}`.slice(0, 200), config: { count: qs.length, minutes: 0, negative: 0, types, viva: true }, question_ids: qs.map((q) => q.id) });
          run(qs, test);
        } catch (e) { toast(e.message, 'bad'); status.textContent = ''; btn.disabled = false; }
      };

      const run = (qs, test) => {
        let i = 0; const rows = [];
        const next = async () => {
          if (i >= qs.length) {
            const s = scoreTest(rows.map((r) => r.verdict), 0);
            await saveAttempts(rows).catch((e) => toast(e.message, 'bad'));
            await finishTest(test.id, s).catch(() => {});
            const msg = `Viva khatam. ${qs.length} me se ${s.correct} sahi, ${s.partial} aadhe sahi.`;
            fill(root, h('h1', {}, '🎙 Viva khatam'), h('div', { class: 'tiles' },
              h('div', { class: 'tile good' }, h('div', { class: 'num' }, s.correct), h('div', { class: 'muted small' }, 'Sahi')),
              h('div', { class: 'tile warn' }, h('div', { class: 'num' }, s.partial), h('div', { class: 'muted small' }, 'Aadhe')),
              h('div', { class: 'tile bad' }, h('div', { class: 'num' }, s.wrong + s.skipped), h('div', { class: 'muted small' }, 'Galat/chhode'))),
              h('div', { class: 'row gap wrap' }, h('a', { class: 'btn primary', href: `#/test/${test.id}/result` }, 'Har jawab dekho'), h('a', { class: 'btn', href: '#/viva' }, 'Naya viva')));
            speakAsync(msg);
            return;
          }
          const q = qs[i]; const t0 = Date.now();
          const box = h('textarea', { rows: 3, placeholder: '🎤 dabakar bolo, ya yahan likho…', maxlength: 2000 });
          const feedback = h('div');
          const submitBtn = h('button', { class: 'btn primary', type: 'button' }, 'Jawab check karo');
          const check = async () => {
            stopSpeak();
            submitBtn.disabled = true; fill(feedback, spinner('Examiner check kar raha hai…'));
            let r;
            try { r = await evalAnswer(q.id, box.value.trim()); }
            catch (e) { r = { verdict: 'partial', feedback: 'AI check nahi ho paaya: ' + e.message, missing: [] }; }
            rows.push({ question_id: q.id, test_id: test.id, answer: box.value.trim() || null, verdict: r.verdict, time_ms: Date.now() - t0,
              feedback: [r.feedback, r.missing?.length ? 'Chhoot gaya: ' + r.missing.join(', ') : '', r.misconception ? 'Galatfehmi: ' + r.misconception : ''].filter(Boolean).join('\n') });
            const label = { correct: '✅ Sahi', partial: '🟡 Aadha sahi', wrong: '❌ Galat', skipped: '⏭ Chhoda' }[r.verdict];
            fill(feedback, h('div', { class: `msg ai v-${r.verdict}` }, h('b', {}, label), md(r.feedback),
              r.missing?.length ? h('p', { class: 'small' }, h('b', {}, 'Chhoot gaya: '), r.missing.join(', ')) : null,
              h('details', { class: 'small' }, h('summary', {}, 'Model answer'), md(String(q.answer)))),
              h('button', { class: 'btn primary full', onclick: () => { stopSpeak(); i++; next(); } }, i + 1 < qs.length ? 'Agla sawal ▶' : 'Result dekho'));
            await speakAsync(`${label.replace(/[✅🟡❌⏭]/gu, '')}. ${r.feedback} ${r.missing?.length ? 'Chhoot gaya: ' + r.missing.join(', ') : ''}`);
          };
          submitBtn.addEventListener('click', check);
          const mic = micButton(box, { label: '🎤 Bolo' });
          fill(root, h('div', { class: 'row between' }, h('h1', {}, '🎙 Viva'), h('span', { class: 'muted small' }, `${i + 1}/${qs.length}`)),
            h('div', { class: 'card qcard' }, h('b', {}, 'Examiner: '), md(q.stem),
              h('button', { class: 'speak', onclick: () => speakAsync(q.stem) }, '🔊 Dobara suno')),
            h('div', { class: 'composer viva' }, box, mic),
            h('div', { class: 'row gap' }, submitBtn, h('button', { class: 'btn', onclick: () => { box.value = ''; check(); } }, 'Nahi pata — chhodo')),
            feedback);
          await speakAsync(`Sawal ${i + 1}. ${q.stem}`);
        };
        next();
      };

      fill(root, h('h1', {}, '🎙 Voice Viva'),
        h('p', { class: 'muted' }, 'AI examiner sawal bolkar puchega. Aap 🎤 dabakar bolo (ya likho). AI jawab check karke bolkar batayega.'),
        !micSupported() ? h('div', { class: 'card error' }, 'Is browser me mic nahi chalta — aap likhkar jawab de sakte ho.') : null,
        pick.empty ? h('div', { class: 'card' }, pick.el) : h('div', { class: 'card' }, pick.el, h('label', { class: 'field' }, h('span', {}, 'Kitne sawal'), count),
          h('button', { class: 'btn primary', onclick: (e) => start(e.currentTarget) }, '▶ Viva shuru karo'), status));
    } catch (e) { fill(root, errorBox(e.message)); }
  })();
  return root;
}
