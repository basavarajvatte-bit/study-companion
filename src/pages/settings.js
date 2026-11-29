import { h, fill, toast, spinner, errorBox } from '../ui.js';
import { sb, must } from '../supabase.js';
import { applyTheme } from '../theme.js';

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
        h('div', { class: 'card' }, h('p', { class: 'muted small' }, `Login: ${ctx.user.email}`),
          h('button', { class: 'btn danger', onclick: async () => { await sb.auth.signOut(); location.hash = '#/'; } }, 'Logout')));
    } catch (e) { fill(root, errorBox(e.message, load)); }
  };
  load();
  return root;
}
