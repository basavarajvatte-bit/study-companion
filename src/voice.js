// 🎤 Speech-to-text. 1st choice: phone's own speech recognition (free, fast).
// Fallback (or if chosen in Settings): record → convert to 16 kHz WAV → Gemini transcribes Hinglish (sc-plus).
import { h, toast } from './ui.js';
import { sb } from './supabase.js';

const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
const pref = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
export const micEngine = () => pref('sc-mic-engine', 'auto');   // 'auto' | 'ai'
export const micLang = () => pref('sc-mic-lang', 'en-IN');      // en-IN = Roman Hinglish, hi-IN = Devanagari
export const micSupported = () => !!SR || !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

async function toWav16k(blob) {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
  ctx.close?.();
  const rate = 16000, len = Math.ceil(buf.duration * rate);
  const off = new OfflineAudioContext(1, len, rate);
  const src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const out = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const w = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); out.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); out.setUint32(16, 16, true);
  out.setUint16(20, 1, true); out.setUint16(22, 1, true); out.setUint32(24, rate, true); out.setUint32(28, rate * 2, true);
  out.setUint16(32, 2, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  const bytes = new Uint8Array(out.buffer);
  let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function aiTranscribe(blob) {
  const audio = await toWav16k(blob);
  const { data, error } = await sb.functions.invoke('sc-plus', { body: { action: 'transcribe', audio, mime: 'audio/wav' } });
  if (error || data?.error) {
    let msg = data?.error || error?.message;
    try { const j = await error?.context?.json?.(); if (j?.error) msg = j.error; } catch {}
    throw new Error(msg || 'Awaaz se text nahi bana');
  }
  return data.text || '';
}

/**
 * Mic button for a textarea/input. Tap = start, tap again = stop. Text is appended to the box.
 * onDone(text) is called after the user stops (used by the voice viva).
 */
export function micButton(box, { onDone, label = '🎤' } = {}) {
  if (!micSupported()) return null;
  const btn = h('button', { type: 'button', class: 'mic', 'aria-label': 'Bolkar likho' }, label);
  let rec = null, mr = null, stream = null, chunks = [], state = 'idle', base = '';
  const set = (s) => { state = s; btn.classList.toggle('on', s === 'listening'); btn.textContent = s === 'listening' ? '⏹' : s === 'busy' ? '⏳' : label; btn.disabled = s === 'busy'; };
  const put = (t) => { box.value = (base ? base + ' ' : '') + t.trim(); box.dispatchEvent(new Event('input', { bubbles: true })); };
  const finish = () => { set('idle'); onDone?.(box.value); };

  const startAI = async () => {
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { toast('Mic ki permission nahi mili. Browser settings me Microphone allow karo.', 'bad'); return set('idle'); }
    chunks = []; mr = new MediaRecorder(stream);
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mr.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      set('busy');
      try { put(await aiTranscribe(new Blob(chunks, { type: mr.mimeType || 'audio/webm' }))); }
      catch (e) { toast(e.message, 'bad'); }
      finish();
    };
    mr.start(); set('listening');
    setTimeout(() => { if (mr?.state === 'recording') mr.stop(); }, 60000); // 1 minute max
  };
  const startSR = () => {
    rec = new SR(); rec.lang = micLang(); rec.interimResults = true; rec.continuous = true;
    let finalText = '';
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalText += e.results[i][0].transcript + ' ';
        else interim += e.results[i][0].transcript;
      }
      put(finalText + interim);
    };
    rec.onerror = (e) => {
      if (['not-allowed', 'service-not-allowed', 'audio-capture', 'network'].includes(e.error)) {
        rec = null; toast('Phone ki mic service nahi chali — AI se sun raha hoon', 'info'); startAI();
      }
    };
    rec.onend = () => { if (rec && state === 'listening') finish(); };
    try { rec.start(); set('listening'); } catch { rec = null; startAI(); }
  };
  btn.addEventListener('click', () => {
    if (state === 'listening') {
      if (rec) { const r = rec; rec = null; r.stop(); finish(); }
      else if (mr?.state === 'recording') mr.stop();
      return;
    }
    base = box.value.trim();
    if (SR && micEngine() === 'auto') startSR(); else startAI();
  });
  window.addEventListener('hashchange', () => { try { rec?.abort(); if (mr?.state === 'recording') mr.stop(); } catch {} }, { once: true });
  return btn;
}
