import { h, spinner } from './ui.js';
import { sb } from './supabase.js';
import { initTheme } from './theme.js';
import { authView } from './pages/auth.js';
import { homeView } from './pages/home.js';
import { libraryView } from './pages/library.js';
import { documentView, pageView } from './pages/document.js';
import { settingsView } from './pages/settings.js';
import { tutorHome, tutorDoc, askView, teachView } from './pages/tutor.js';
import { testsHome, testRun, testResult, notebookView } from './pages/tests.js';
import { cardsHome, reviewSession } from './pages/cards.js';
import { performanceView } from './pages/performance.js';
import { revisionView } from './pages/revision.js';
import { trackRoute } from './tracker.js';
import { vivaView } from './pages/viva.js';
import { graphView } from './pages/graph.js';
import { healthView } from './pages/health.js';
import { audit } from './supabase.js';

initTheme();

// Nav: built sections are links; later-phase sections are shown as "coming in Phase N" info pages.
const NAV = [
  ['home', 'Home', '🏠'], ['library', 'My Library', '📚'], ['tutor', 'AI Tutor', '🧑‍🏫'],
  ['flashcards', 'Flashcards', '🃏'], ['tests', 'Practice Tests', '📝'], ['revision', 'Revision', '🔁'],
  ['performance', 'Performance', '📈'], ['settings', 'Settings', '⚙️'],
];
const MOBILE = ['home', 'tutor', 'flashcards', 'revision', 'tests'];


const app = document.getElementById('app');
let ctx = { user: null };
let rendered = false;

function route() {
  const [path, qs] = location.hash.replace(/^#\/?/, '').split('?');
  const params = Object.fromEntries(new URLSearchParams(qs || ''));
  const parts = (path || 'home').split('/');
  const [r, a, b, c] = parts;
  if (r === 'doc' && a && b === 'page' && c) return ['library', () => pageView(ctx, a, c)];
  if (r === 'doc' && a) return ['library', () => documentView(ctx, a)];
  if (r === 'test' && a && b === 'result') return ['tests', () => testResult(ctx, a)];
  if (r === 'test' && a) return ['tests', () => testRun(ctx, a)];
  if (r === 'tests') return ['tests', () => testsHome(ctx)];
  if (r === 'notebook') return ['tests', () => notebookView(ctx, 'wrong')];
  if (r === 'bookmarks') return ['tests', () => notebookView(ctx, 'bookmarks')];
  if (r === 'flashcards') return ['flashcards', () => cardsHome(ctx, params)];
  if (r === 'viva') return ['tutor', () => vivaView(ctx)];
  if (r === 'graph') return ['tutor', () => graphView(ctx)];
  if (r === 'health') return ['settings', () => healthView(ctx)];
  if (r === 'revision') return ['revision', () => revisionView(ctx)];
  if (r === 'performance') return ['performance', () => performanceView(ctx)];
  if (r === 'review') return ['flashcards', () => reviewSession(ctx)];
  if (r === 'tutor' && a) return ['tutor', () => tutorDoc(ctx, a)];
  if (r === 'tutor') return ['tutor', () => tutorHome(ctx)];
  if (r === 'ask' && a) return ['tutor', () => askView(ctx, a, b)];
  if (r === 'teach' && a) return ['tutor', () => teachView(ctx, a)];
  const views = { home: homeView, library: libraryView, settings: settingsView };
  if (views[r]) return [r, () => views[r](ctx)];
  return ['home', () => homeView(ctx)];
}

function shell(active, view) {
  const link = ([k, label, icon, phase]) => h('a', { href: `#/${k}`, class: `nav ${k === active ? 'on' : ''}`, 'aria-current': k === active ? 'page' : null },
    h('span', { class: 'ic' }, icon), h('span', { class: 'lb' }, label), phase ? h('span', { class: 'ph' }, `P${phase}`) : null);
  return h('div', { class: 'shell' },
    h('aside', { class: 'side' }, h('div', { class: 'brand' }, '🩺 Study Companion'), NAV.map(link)),
    h('main', { class: 'main' }, view),
    h('nav', { class: 'bottom' }, NAV.filter((n) => MOBILE.includes(n[0])).map(link)));
}

function render() {
  if (!ctx.user) { app.replaceChildren(authView()); return; }
  if (ctx.recovery) { app.replaceChildren(authView({ recovery: true })); return; }
  const [active, make] = route();
  app.replaceChildren(shell(active, make()));
  const h0 = location.hash.replace(/^#\/?/, '').split('/');
  trackRoute({ teach: 'tutor', ask: 'ask', viva: 'test', graph: 'tutor', test: 'test', review: 'review', doc: h0[2] === 'page' ? 'reading' : null }[h0[0]] ?? null,
    (h0[0] === 'ask' || h0[0] === 'doc') ? h0[1] || null : null);
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', render);
app.replaceChildren(spinner('Shuru ho raha hai…'));

sb.auth.onAuthStateChange((event, session) => {
  const prev = ctx.user?.id;
  ctx.user = session?.user || null;
  if (event === 'PASSWORD_RECOVERY') ctx.recovery = true;
  if (event === 'USER_UPDATED') ctx.recovery = false;
  // Same user, sirf token refresh/tab focus → UI dobara mat banao (form ka data na mite)
  if (rendered && prev === ctx.user?.id && !['PASSWORD_RECOVERY', 'USER_UPDATED'].includes(event)) return;
  rendered = true;
  setTimeout(render, 0);
});

// Monitoring: app ki galtiyan (max 5 per visit) audit log me — System health page par dikhti hain
let errCount = 0;
const logErr = (msg, extra = {}) => { if (!ctx.user || errCount++ >= 5) return; audit('client.error', null, null, { msg: String(msg).slice(0, 300), hash: location.hash, ...extra }); };
window.addEventListener('error', (e) => logErr(e.message, { src: (e.filename || '').split('/').pop(), line: e.lineno }));
window.addEventListener('unhandledrejection', (e) => logErr(e.reason?.message || e.reason));

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
