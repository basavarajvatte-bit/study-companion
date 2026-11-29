import { h, fill, toast } from '../ui.js';
import { sb } from '../supabase.js';

export function authView({ recovery = false } = {}) {
  let mode = recovery ? 'newpass' : 'signin';
  const root = h('div', { class: 'auth-wrap' });
  const draw = () => {
    const email = h('input', { type: 'email', placeholder: 'Email', autocomplete: 'email', required: true });
    const pass = h('input', { type: 'password', placeholder: 'Password (kam se kam 8 akshar)', minlength: 8,
      autocomplete: mode === 'signin' ? 'current-password' : 'new-password', required: true });
    const msg = h('p', { class: 'muted small' });
    const btn = h('button', { class: 'btn primary full', type: 'submit' },
      { signin: 'Login karo', signup: 'Account banao', reset: 'Reset link bhejo', newpass: 'Naya password save karo' }[mode]);
    const submit = async (e) => {
      e.preventDefault();
      btn.disabled = true; msg.textContent = 'Ruko…';
      try {
        if (mode === 'signin') {
          const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
          if (error) throw error;
        } else if (mode === 'signup') {
          if (pass.value.length < 8) throw new Error('Password kam se kam 8 akshar ka ho');
          const { data, error } = await sb.auth.signUp({ email: email.value.trim(), password: pass.value,
            options: { emailRedirectTo: location.origin + location.pathname } });
          if (error) throw error;
          if (!data.session) { msg.textContent = 'Email me confirm link bheja hai. Link dabao, phir login karo.'; btn.disabled = false; return; }
        } else if (mode === 'reset') {
          const { error } = await sb.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: location.origin + location.pathname });
          if (error) throw error;
          msg.textContent = 'Reset link email me bhej diya.'; btn.disabled = false; return;
        } else {
          const { error } = await sb.auth.updateUser({ password: pass.value });
          if (error) throw error;
          toast('Password badal gaya', 'good'); location.hash = '#/';
        }
      } catch (err) { msg.textContent = err.message || 'Error'; btn.disabled = false; }
    };
    const link = (label, m) => h('button', { type: 'button', class: 'link', onclick: () => { mode = m; draw(); } }, label);
    fill(root, h('form', { class: 'card auth', onsubmit: submit },
      h('div', { class: 'logo big' }, '🩺'),
      h('h1', {}, 'Study Companion'),
      h('p', { class: 'muted' }, 'Aapka AI teacher, examiner aur revision coach'),
      mode !== 'newpass' && email, mode !== 'reset' && pass, btn, msg,
      h('div', { class: 'row gap center small' },
        mode !== 'signin' && link('Login', 'signin'),
        mode !== 'signup' && mode !== 'newpass' && link('Naya account', 'signup'),
        mode === 'signin' && link('Password bhool gaye?', 'reset'))));
  };
  draw();
  return root;
}
