// Read-aloud. Default: natural Hinglish "AI awaaz" (Gemini TTS via sc-tts Edge Function, free tier).
// Fallback: the phone/iPad's built-in voice (free, offline) if AI voice fails or is switched off.
import { h, toast } from './ui.js';
import { sb } from './supabase.js';

const ok = typeof window !== 'undefined' && 'speechSynthesis' in window;
const subs = new Set();
let current = null; // id of the thing being read

const get = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
export const speechSupported = () => ok || typeof Audio !== 'undefined';
export const getRate = () => parseFloat(get('sc-tts-rate', '1')) || 1;
export const getVoiceName = () => get('sc-tts-voice', '');
export const autoSpeak = () => get('sc-tts-auto', '0') === '1';
export const engine = () => get('sc-tts-engine', 'ai');          // 'ai' | 'device'
export const aiVoice = () => get('sc-tts-aivoice', 'Kore');
export const AI_VOICES = [['Kore', 'Ladki — saaf (Kore)'], ['Aoede', 'Ladki — narm (Aoede)'], ['Charon', 'Ladka — gambhir (Charon)'], ['Puck', 'Ladka — josh wala (Puck)']];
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

// ---- AI voice (Gemini TTS) ----
const audio = typeof Audio !== 'undefined' ? new Audio() : null;
let token = 0;
const cache = new Map(); // text -> blob URL (same jawab dobara sunne par quota kharch na ho)
let unlocked = false;
function silentWav() {
  const n = 2400, b = new Uint8Array(44 + n * 2), d = new DataView(b.buffer);
  const w = (o, t) => { for (let i = 0; i < t.length; i++) d.setUint8(o + i, t.charCodeAt(i)); };
  w(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true);
  d.setUint16(22, 1, true); d.setUint32(24, 24000, true); d.setUint32(28, 48000, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true);
  w(36, 'data'); d.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}
// iPad/iPhone: audio sirf tap ke baad chal sakta hai — pehle tap par "unlock" kar do
export function unlockAudio() {
  if (unlocked || !audio) return;
  unlocked = true;
  try { audio.src = silentWav(); audio.play().catch(() => {}); } catch {}
}
if (typeof document !== 'undefined') document.addEventListener('pointerdown', unlockAudio, { capture: true });

function aiPieces(text) {
  const out = []; let cur = '';
  for (const s of text.split(/(?<=[.!?।])\s+/)) {
    if ((cur + ' ' + s).length > 600 && cur) { out.push(cur); cur = s; } else cur = cur ? cur + ' ' + s : s;
    while (cur.length > 800) { const c = cur.lastIndexOf(' ', 700); out.push(cur.slice(0, c > 100 ? c : 700)); cur = cur.slice(c > 100 ? c : 700).trim(); }
  }
  if (cur.trim()) out.push(cur);
  return out;
}
async function ttsUrl(text) {
  const key = aiVoice() + '|' + text;
  if (cache.has(key)) return cache.get(key);
  const { data, error } = await sb.functions.invoke('sc-tts', { body: { text, voice: aiVoice() } });
  if (error || data?.error) {
    let msg = data?.error || error?.message;
    try { const j = await error?.context?.json?.(); if (j?.error) msg = j.error; } catch {}
    throw new Error(msg || 'AI awaaz nahi bani');
  }
  const bin = atob(data.audio), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([u], { type: data.mime || 'audio/wav' }));
  cache.set(key, url);
  if (cache.size > 40) { const [k, v] = cache.entries().next().value; URL.revokeObjectURL(v); cache.delete(k); }
  return url;
}
const done = (id) => { if (current === id) { current = null; subs.forEach((f) => f()); } };

async function speakAI(text, id, my) {
  const parts = aiPieces(text);
  let next = ttsUrl(parts[0]);
  for (let i = 0; i < parts.length; i++) {
    let url;
    try { url = await next; }
    catch (e) {
      if (my !== token) return;
      toast('AI awaaz nahi chali (' + e.message + ') — phone ki awaaz se padh raha hoon', 'bad');
      return speakDevice(parts.slice(i).join(' '), id);
    }
    if (my !== token) return;
    if (i + 1 < parts.length) next = ttsUrl(parts[i + 1]); // agla hissa pehle se bana lo
    await new Promise((res) => {
      audio.onended = res; audio.onerror = res;
      audio.src = url; audio.playbackRate = getRate();
      audio.play().catch(res);
    });
    if (my !== token) return;
  }
  done(id);
}

function speakDevice(t, id) {
  if (!ok) { done(id); return; }
  const voice = pickVoice(t);
  const parts = pieces(t);
  parts.forEach((p, i) => {
    const u = new SpeechSynthesisUtterance(p);
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'en-IN';
    u.rate = getRate();
    if (i === parts.length - 1) { u.onend = () => done(id); u.onerror = () => done(id); }
    speechSynthesis.speak(u);
  });
}

export function stop() {
  token++;
  if (ok) speechSynthesis.cancel();
  if (audio) { audio.onended = null; audio.pause(); }
  current = null;
  subs.forEach((f) => f());
}

export function speak(text, id = 'x') {
  stop();
  const t = clean(text);
  if (!t) return false;
  current = id;
  subs.forEach((f) => f());
  if (engine() === 'ai' && audio) speakAI(t, id, token);
  else speakDevice(t, id);
  return true;
}

let n = 0;
// 🔊 button: tap = padh ke sunao, dobara tap = roko
export function speakButton(getText, label = 'Suno') {
  if (!ok && !audio) return null;
  const id = 'b' + (++n);
  const btn = h('button', { class: 'speak', type: 'button', 'aria-label': 'Padh ke sunao' });
  const paint = () => { btn.textContent = current === id ? '⏹ Roko' : `🔊 ${label}`; btn.classList.toggle('on', current === id); };
  btn.addEventListener('pointerdown', unlockAudio);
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

/** Speak and wait until finished (used by the hands-free viva). */
export function speakAsync(text) {
  return new Promise((res) => {
    const id = 'async' + Date.now();
    if (!speak(text, id)) return res();
    const f = () => { if (current !== id) { subs.delete(f); res(); } };
    subs.add(f);
  });
}
