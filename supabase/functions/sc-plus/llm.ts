// Shared model layer (with image/audio parts for Gemini): staggered race over free Gemini models (+ optional Groq).
// Start model 1; if no answer in 4 s, start the next too; on error start the next at once; first answer wins.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.49.4';

const GEMINI_KEY = Deno.env.get('GEMINI_API_KEY') ?? '';
const GROQ_KEY = Deno.env.get('GROQ_API_KEY') ?? '';
const GEMINI_MODELS = (Deno.env.get('GEMINI_MODELS') ?? 'gemini-flash-latest,gemini-3.8-flash,gemini-3.5-flash,gemini-flash-lite-latest').split(',').map((s) => s.trim()).filter(Boolean);
const GROQ_MODELS = (Deno.env.get('GROQ_MODELS') ?? 'llama-3.3-70b-versatile').split(',').map((s) => s.trim()).filter(Boolean);
const STAGGER_MS = 4000;
const MAX_MODELS = 4;

export class UserError extends Error {
  status: number;
  constructor(msg: string, status = 400) { super(msg); this.status = status; }
}
export type Part = { text: string } | { inline_data: { mime_type: string; data: string } };
export type Msg = { role: 'user' | 'assistant'; content: string | Part[] };
export type LlmOut = { text: string; provider: string; model: string; inTok?: number; outTok?: number };
type ChatFn = (m: string, s: string, x: Msg[], j: boolean, signal?: AbortSignal) => Promise<LlmOut>;

async function geminiChat(model: string, system: string, msgs: Msg[], jsonMode: boolean, signal?: AbortSignal): Promise<LlmOut> {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: msgs.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: typeof m.content === 'string' ? [{ text: m.content }] : m.content })),
      generationConfig: { temperature: 0.4, maxOutputTokens: 8192, ...(jsonMode ? { responseMimeType: 'application/json' } : {}) },
    }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data?.error?.message || `Gemini HTTP ${r.status}`), { status: r.status });
  const text = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? '';
  if (!text) throw Object.assign(new Error('Khaali jawab (' + (data?.candidates?.[0]?.finishReason ?? 'unknown') + ')'), { status: 502 });
  return { text, provider: 'gemini', model, inTok: data?.usageMetadata?.promptTokenCount, outTok: data?.usageMetadata?.candidatesTokenCount };
}

async function groqChat(model: string, system: string, msgs: Msg[], jsonMode: boolean, signal?: AbortSignal): Promise<LlmOut> {
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${GROQ_KEY}` },
    body: JSON.stringify({ model, temperature: 0.4, max_tokens: 8192, messages: [{ role: 'system', content: system }, ...msgs.map((m) => ({ role: m.role, content: typeof m.content === 'string' ? m.content : m.content.map((p) => ('text' in p ? p.text : '')).join('\n') }))], ...(jsonMode ? { response_format: { type: 'json_object' } } : {}) }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data?.error?.message || `Groq HTTP ${r.status}`), { status: r.status });
  return { text: data.choices?.[0]?.message?.content ?? '', provider: 'groq', model, inTok: data.usage?.prompt_tokens, outTok: data.usage?.completion_tokens };
}

export async function llm(sb: SupabaseClient, kind: string, system: string, msgs: Msg[], jsonMode = true): Promise<LlmOut> {
  const chain: Array<[string, ChatFn, string]> = [];
  if (GEMINI_KEY) for (const m of GEMINI_MODELS) chain.push(['gemini', geminiChat, m]);
  const media = msgs.some((m) => typeof m.content !== 'string' && m.content.some((p) => 'inline_data' in p));
  if (GROQ_KEY && !media) for (const m of GROQ_MODELS) chain.push(['groq', groqChat, m]);
  const list = chain.slice(0, MAX_MODELS);
  if (!list.length) throw new UserError('Koi AI key set nahi hai (GEMINI_API_KEY).', 503);
  const errors: string[] = [];
  const log = (row: Record<string, unknown>) => sb.from('sc_ai_usage').insert({ kind, ...row }).then(() => {}, () => {});
  return await new Promise<LlmOut>((resolve, reject) => {
    let next = 0, running = 0, done = false;
    let timer: number | undefined;
    const ctrls: AbortController[] = [];
    const fail = () => {
      const quota = errors.some((x) => /429|quota|exhaust|rate/i.test(x));
      reject(new UserError(quota ? 'Free AI ki limit abhi khatam lagti hai. Thodi der baad try karo. (Koi paid AI apne aap chalu nahi hogi.)'
        : 'AI se jawab nahi mila: ' + errors.join(' | '), quota ? 429 : 502));
    };
    const launch = () => {
      if (done || next >= list.length) return;
      const [provider, fn, model] = list[next++];
      const ac = new AbortController(); ctrls.push(ac); running++;
      clearTimeout(timer);
      if (next < list.length) timer = setTimeout(launch, STAGGER_MS);
      const t0 = Date.now();
      fn(model, system, msgs, jsonMode, ac.signal).then(async (out) => {
        running--;
        if (done) return;
        done = true; clearTimeout(timer);
        ctrls.forEach((c) => { if (c !== ac) c.abort(); });
        await log({ provider, model, input_tokens: out.inTok ?? null, output_tokens: out.outTok ?? null, ok: true, error: `won in ${Date.now() - t0}ms` });
        resolve(out);
      }, async (e) => {
        running--;
        if (done || (e as Error).name === 'AbortError') return;
        const msg = (e as Error).message || 'error';
        errors.push(`${provider}/${model}: ${msg}`.slice(0, 200));
        await log({ provider, model, ok: false, error: msg.slice(0, 300) });
        if (next < list.length) launch();
        else if (running === 0) { clearTimeout(timer); fail(); }
      });
    };
    launch();
  });
}

export function parseJson<T>(text: string): T {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '');
  try { return JSON.parse(t); } catch { /* fallthrough */ }
  const m = t.match(/[\[{][\s\S]*[\]}]/);
  if (m) { try { return JSON.parse(m[0]); } catch { /* fallthrough */ } }
  throw new UserError('AI ka jawab samajh nahi aaya, dobara try karo.', 502);
}
