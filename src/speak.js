// Read-aloud using the browser's built-in voice (free, works offline on iPad/Android).
import { h } from './ui.js';

const ok = typeof window !== 'undefined' && 'speechSynthesis' in window;
const subs = new Set();
let current = null; // id of the thing being read

const get = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
export const speechSupported = () => ok;
export const getRate = () => parseFloat(get('sc-tts-rate', '1')) || 1;
export const getVoiceName = () => get('sc-tts-voice', '');
export const autoSpeak = () => get('sc-tts-auto', '0') === '1';
export function setPref(k, v) { try { localStorage.setItem(k, v); } catch {} }

export function voices() {
  if (!ok) return [];
  return speechSynthesis.getVoices().filter((v) => /^(hi|en|mr)/i.test(v.lang))
    .sort((a, b) => score(b) - score(a));
}
const score = (v) => (/IN$/i.test(v.lang) ? 10 : 0) + (/^hi/i.test(v.lang) ? 3 : 0) + (v.localService ? 1 : 0);

function pickVoice(text) {
  const all = voices();
  const chosen = all.find((v) => v.name === getVoiceName());
  if (chosen) return chosen;
  const deva = /[ऀ-ॿ]/.test(text);
  return all.find((v) => (deva ? /^hi/i : /^en-IN/i).test(v.lang)) || all.find((v) => /IN$/i.test(v.lang)) || all[0] || null;
}

// Markdown/symbols hata do taaki awaaz "star star" na bole
export function clean(text) {
  return String(text ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_`#>|]/g, ' ')
    .replace(/\bp(\d+)\b/g, 'page $1')
    .replace(/→|->/g, ' se ')
    .replace(/[•▪◦]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pieces(text) {
  // iOS lambi line beech me kaat deta hai — chhote tukdon me bolo
  const out = [];
  for (const s of text.split(/(?<=[.!?।])\s+/)) {
    let x = s;
    while (x.length > 220) { const cut = x.lastIndexOf(' ', 220); out.push(x.slice(0, cut > 50 ? cut : 220)); x = x.slice(cut > 50 ? cut : 220); }
    if (x.trim()) out.push(x);
  }
  return out;
}

export function stop() {
  if (!ok) return;
  speechSynthesis.cancel();
  current = null;
  subs.forEach((f) => f());
}

export function speak(text, id = 'x') {
  if (!ok) return false;
  stop();
  const t = clean(text);
  if (!t) return false;
  const voice = pickVoice(t);
  const parts = pieces(t);
  current = id;
  parts.forEach((p, i) => {
    const u = new SpeechSynthesisUtterance(p);
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'en-IN';
    u.rate = getRate();
    if (i === parts.length - 1) u.onend = () => { if (current === id) { current = null; subs.forEach((f) => f()); } };
    u.onerror = () => { if (current === id && i === parts.length - 1) { current = null; subs.forEach((f) => f()); } };
    speechSynthesis.speak(u);
  });
  subs.forEach((f) => f());
  return true;
}

let n = 0;
// 🔊 button: tap = padh ke sunao, dobara tap = roko
export function speakButton(getText, label = 'Suno') {
  if (!ok) return null;
  const id = 'b' + (++n);
  const btn = h('button', { class: 'speak', type: 'button', 'aria-label': 'Padh ke sunao' });
  const paint = () => { btn.textContent = current === id ? '⏹ Roko' : `🔊 ${label}`; btn.classList.toggle('on', current === id); };
  btn.addEventListener('click', () => { if (current === id) stop(); else speak(typeof getText === 'function' ? getText() : getText, id); });
  const f = () => { if (!btn.isConnected && current !== id) { subs.delete(f); return; } paint(); };
  subs.add(f); paint();
  return btn;
}

if (ok) {
  speechSynthesis.getVoices();
  speechSynthesis.addEventListener?.('voiceschanged', () => {});
  window.addEventListener('hashchange', stop); // page badla to bolna band
}
