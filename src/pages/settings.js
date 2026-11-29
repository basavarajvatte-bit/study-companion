import { h, fill, toast, spinner, errorBox } from '../ui.js';
import { sb, must } from '../supabase.js';
import { applyTheme } from '../theme.js';
import { voices, getVoiceName, getRate, setPref, speak, speechSupported, autoSpeak, engine, aiVoice, AI_VOICES } from '../speak.js';

const OPTS = {
  language: [['hinglish', 'Hinglish'], ['english', 'English'], ['hindi', 'Hindi'], ['marathi', 'Marathi']],
  teaching_mode: [['beginner', 'Beginner'], ['detailed', 'Detailed'], ['exam', 'Exam'], ['rapid', 'Rapid Revision'], ['clinical', 'Clinical'], ['socratic', 'Socratic']],
  theme: [['system', 'Phone jaisa'], ['light', 'Light'], ['dark', 'Dark']],
};

export function settingsView(ctx) {
  const root = h('div', {}, spinner());
  const load = async () => {
    try {
      const cur = must(await sb.from('sc_learning_preferences').select('*').maybeSingle()) ||
        { language: 'hinglish', teaching_mode: 'beginner', daily_minutes: 60, theme: 'system' };
      const sel = (k) => h('select', { name: k }, OPTS[k].map(([v, l]) => h('option', { value: v, selected: cur[k] === v }, l)));
      const f = { language: sel('language'), teaching_mode: sel('teaching_mode'), theme: sel('theme'),
        daily_minutes: h('input', { type: 'number', min: 5, max: 960, value: cur.daily_minutes }) };
      const save = async (e) => {
        e.preventDefault();
        const row = { user_id: ctx.user.id, language: f.language.value, teaching_mode: f.teaching_mode.value, theme: f.theme.value,
          daily_minutes: Math.min(960, Math.max(5, parseInt(f.daily_minutes.value, 10) || 60)) };
        try { must(await sb.from('sc_learning_preferences').upsert(row)); applyTheme(row.theme); toast('Save ho gaya', 'good'); }
        catch (err) { toast(err.message, 'bad'); }
      };
      const field = (l, el) => h('label', { class: 'field' }, h('span', {}, l), el);
      fill(root, h('h1', {}, 'Settings'),
        h('form', { class: 'card', onsubmit: save },
          field('Padhai ki bhasha', f.language), field('Teaching mode', f.teaching_mode),
          field('Roz kitne minute padhoge', f.daily_minutes), field('Theme', f.theme),
          h('button', { class: 'btn primary', type: 'submit' }, 'Save karo')),
        speechCard(field),
        h('div', { class: 'card' }, h('p', { class: 'muted small' }, `Login: ${ctx.user.email}`),
          h('button', { class: 'btn danger', onclick: async () => { await sb.auth.signOut(); location.hash = '#/'; } }, 'Logout')));
    } catch (e) { fill(root, errorBox(e.message, load)); }
  };
  load();
  return root;
}

// Bolne ki awaaz — sirf is device par save hoti hai
function speechCard(field) {
  const vSel = h('select', {});
  const fillVoices = () => {
    const vs = voices();
    vSel.replaceChildren(h('option', { value: '' }, 'Apne aap chuno (Indian awaaz)'),
      ...vs.map((v) => h('option', { value: v.name, selected: v.name === getVoiceName() }, `${v.name} (${v.lang})`)));
  };
  fillVoices();
  if ('speechSynthesis' in window) speechSynthesis.addEventListener?.('voiceschanged', fillVoices);
  const rate = h('select', {}, [['0.8', 'Dheere'], ['1', 'Normal'], ['1.2', 'Thoda tez'], ['1.5', 'Tez']]
    .map(([v, l]) => h('option', { value: v, selected: String(getRate()) === v }, l)));
  const auto = h('input', { type: 'checkbox', checked: autoSpeak() });
  vSel.addEventListener('change', () => setPref('sc-tts-voice', vSel.value));
  rate.addEventListener('change', () => setPref('sc-tts-rate', rate.value));
  auto.addEventListener('change', () => setPref('sc-tts-auto', auto.checked ? '1' : '0'));
  const eng = h('select', {}, [['ai', 'AI awaaz — fluent Hinglish (internet chahiye)'], ['device', 'Phone/iPad ki awaaz (offline, kam natural)']]
    .map(([v, l]) => h('option', { value: v, selected: engine() === v }, l)));
  const aiSel = h('select', {}, AI_VOICES.map(([v, l]) => h('option', { value: v, selected: aiVoice() === v }, l)));
  const aiField = field('AI awaaz kaun si', aiSel), devField = field('Phone ki awaaz', vSel);
  const show = () => { aiField.hidden = eng.value !== 'ai'; devField.hidden = eng.value === 'ai'; };
  eng.addEventListener('change', () => { setPref('sc-tts-engine', eng.value); show(); });
  aiSel.addEventListener('change', () => setPref('sc-tts-aivoice', aiSel.value));
  show();
  const micEng = h('select', {}, [['auto', 'Phone ki mic service (tez, free)'], ['ai', 'AI se suno (Hinglish behtar, internet)']].map(([v, l]) => h('option', { value: v, selected: (localStorage.getItem('sc-mic-engine') || 'auto') === v }, l)));
  const micL = h('select', {}, [['en-IN', 'Roman Hinglish / English (en-IN)'], ['hi-IN', 'Hindi Devanagari (hi-IN)'], ['mr-IN', 'Marathi (mr-IN)']].map(([v, l]) => h('option', { value: v, selected: (localStorage.getItem('sc-mic-lang') || 'en-IN') === v }, l)));
  micEng.addEventListener('change', () => setPref('sc-mic-engine', micEng.value));
  micL.addEventListener('change', () => setPref('sc-mic-lang', micL.value));
  const micBox = h('div', {}, h('h2', { style: 'margin-top:1rem' }, '🎤 Bolkar jawab dena'), field('Kaun sune', micEng), field('Mic ki bhasha', micL));
  return h('div', { class: 'card' }, h('h2', {}, '🔊 Padh ke sunana'),
    field('Kaun padhe', eng), aiField, devField, field('Speed', rate),
    h('label', { class: 'row gap small', style: 'margin-bottom:.75rem' }, auto, 'AI ka har jawab apne aap bolkar sunao'),
    micBox,
    h('button', { class: 'btn', type: 'button', onclick: () => speak('Namaste! Main aapka study companion hoon. Aaj hum PCOS padhenge. PCOS me insulin resistance hoti hai, jisse androgen badh jaate hain.', 'test') }, '▶ Awaaz test karo'));
}
