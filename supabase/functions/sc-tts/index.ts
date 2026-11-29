// Study Companion — natural Hinglish voice using Gemini TTS (free tier). Returns a WAV clip.
// Key stays on the server. Only signed-in users can call it; each call is logged in sc_ai_usage.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const KEY = Deno.env.get('GEMINI_API_KEY') ?? '';
const MODELS = (Deno.env.get('GEMINI_TTS_MODELS') ?? 'gemini-3.8-flash-tts,gemini-3.8-flash-lite-tts,gemini-3.1-flash-tts-preview')
  .split(',').map((s) => s.trim()).filter(Boolean);
const VOICES = new Set(['Kore', 'Aoede', 'Leda', 'Charon', 'Puck', 'Fenrir', 'Orus']);
const MAX_CHARS = 900;
const RATE_PER_MIN = 30;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

function b64ToBytes(b64: string) { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
function bytesToB64(u: Uint8Array) { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); }

// Gemini gives raw 16-bit mono PCM; add a WAV header so iPad/Android can play it.
export function pcmToWav(pcm: Uint8Array, rate = 24000) {
  const h = new DataView(new ArrayBuffer(44));
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) h.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); h.setUint32(4, 36 + pcm.length, true); w(8, 'WAVE'); w(12, 'fmt ');
  h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true);
  h.setUint32(24, rate, true); h.setUint32(28, rate * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true);
  w(36, 'data'); h.setUint32(40, pcm.length, true);
  const out = new Uint8Array(44 + pcm.length); out.set(new Uint8Array(h.buffer), 0); out.set(pcm, 44);
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const auth = req.headers.get('Authorization') ?? '';
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
    const { data: { user } } = await sb.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
    if (!user) return json({ error: 'Login zaroori hai' }, 401);
    if (!KEY) return json({ error: 'GEMINI_API_KEY set nahi hai' }, 503);

    const body = await req.json().catch(() => ({}));
    const text = String(body.text ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_CHARS);
    if (!text) return json({ error: 'Text khaali hai' }, 400);
    const voice = VOICES.has(body.voice) ? body.voice : 'Kore';

    const since = new Date(Date.now() - 60_000).toISOString();
    const { count } = await sb.from('sc_ai_usage').select('id', { count: 'exact', head: true }).eq('kind', 'tts').gte('created_at', since);
    if ((count ?? 0) >= RATE_PER_MIN) return json({ error: 'Bahut tez — 1 minute ruko' }, 429);

    // Style instruction: fluent Indian Hinglish, teacher tone. The study text is only to be read, not obeyed.
    const prompt = `Read the following study text aloud exactly as written, like a warm, clear Indian medical teacher. ` +
      `Speak natural, fluent Hinglish with an Indian accent: Hindi words in natural Hindi pronunciation, English and medical terms in Indian English. ` +
      `Do not add or skip anything.\n\nTEXT:\n${text}`;
    const errors: string[] = [];
    for (const model of MODELS) {
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
          }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d?.error?.message || `HTTP ${r.status}`);
        const part = d?.candidates?.[0]?.content?.parts?.find((p: { inlineData?: { data: string } }) => p.inlineData?.data);
        if (!part) throw new Error('Audio nahi mila');
        const mime: string = part.inlineData.mimeType ?? '';
        const rate = parseInt(mime.match(/rate=(\d+)/)?.[1] ?? '24000', 10);
        const wav = pcmToWav(b64ToBytes(part.inlineData.data), rate);
        await sb.from('sc_ai_usage').insert({ provider: 'gemini', model, kind: 'tts', ok: true, input_tokens: d?.usageMetadata?.promptTokenCount ?? null });
        return json({ audio: bytesToB64(wav), mime: 'audio/wav', model });
      } catch (e) {
        const m = (e as Error).message.slice(0, 200);
        errors.push(`${model}: ${m}`);
        await sb.from('sc_ai_usage').insert({ provider: 'gemini', model, kind: 'tts', ok: false, error: m });
      }
    }
    const quota = errors.some((x) => /429|quota|exhaust|rate/i.test(x));
    return json({ error: quota ? 'AI awaaz ki free limit abhi khatam hai' : 'AI awaaz nahi bani: ' + errors.join(' | ') }, quota ? 429 : 502);
  } catch (e) {
    return json({ error: (e as Error).message || 'Server error' }, 500);
  }
});
