// Ассистент: /api/v1/chat. Провайдер — Ollama Cloud (OLLAMA_API_KEY) > Gemini (GEMINI_API_KEY) > Groq (GROQ_API_KEY), ключ только на сервере.
// Стриминг ответа клиенту — SSE: {t:'delta'|'tool'|'done'|'error'}. Инструменты исполняются на сервере (src/assistant/tools.ts).
import { z } from 'zod';
import { TOOL_DEFS, runTool, systemPrompt, type AsstCtx } from '../src/assistant/tools.js';

export type Fetch = typeof fetch;
export interface Call { id: string; name: string; args: any }
export type Item = { role: 'user'; text: string } | { role: 'assistant'; text: string; calls?: Call[] } | { role: 'tool'; id: string; name: string; result: any };
export interface Provider { name: 'ollama' | 'gemini' | 'groq'; model?: string; turn(system: string, items: Item[], onDelta: (s: string) => void): Promise<{ text: string; calls: Call[] }> }

/** Читает SSE-поток построчно и отдаёт JSON из строк `data:`. */
async function* sseJson(res: Response): AsyncGenerator<any> {
  const reader = res.body!.getReader(); const dec = new TextDecoder(); let buf = '';
  for (;;) {
    const { value, done } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    let i; while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue; const d = line.slice(5).trim();
      if (d === '[DONE]') return; try { yield JSON.parse(d); } catch { /* неполная строка */ }
    }
  }
}

export function gemini(key: string, model: string, f: Fetch = fetch): Provider {
  return { name: 'gemini', async turn(system, items, onDelta) {
    const contents = items.map((it) => it.role === 'user' ? { role: 'user', parts: [{ text: it.text }] }
      : it.role === 'assistant' ? { role: 'model', parts: [...(it.text ? [{ text: it.text }] : []), ...(it.calls ?? []).map((c) => ({ functionCall: { name: c.name, args: c.args } }))] }
      : { role: 'user', parts: [{ functionResponse: { name: it.name, response: { result: it.result } } }] });
    const res = await f(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents, tools: [{ functionDeclarations: TOOL_DEFS }], generationConfig: { temperature: 0.3 } }) });
    if (!res.ok || !res.body) throw new Error(`gemini ${res.status}`);
    let text = ''; const calls: Call[] = [];
    for await (const j of sseJson(res)) for (const p of j?.candidates?.[0]?.content?.parts ?? []) {
      if (p.text) { text += p.text; onDelta(p.text); }
      if (p.functionCall) calls.push({ id: `g${calls.length}`, name: p.functionCall.name, args: p.functionCall.args ?? {} });
    }
    return { text, calls };
  } };
}

export function groq(key: string, model: string, f: Fetch = fetch): Provider {
  return { name: 'groq', async turn(system, items, onDelta) {
    const messages: any[] = [{ role: 'system', content: system }];
    for (const it of items) {
      if (it.role === 'user') messages.push({ role: 'user', content: it.text });
      else if (it.role === 'assistant') messages.push({ role: 'assistant', content: it.text || null, ...(it.calls?.length ? { tool_calls: it.calls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args) } })) } : {}) });
      else messages.push({ role: 'tool', tool_call_id: it.id, content: JSON.stringify(it.result) });
    }
    const res = await f('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, messages, stream: true, temperature: 0.3, tools: TOOL_DEFS.map((t) => ({ type: 'function', function: t })) }) });
    if (!res.ok || !res.body) throw new Error(`groq ${res.status}`);
    let text = ''; const acc: { id: string; name: string; args: string }[] = [];
    for await (const j of sseJson(res)) {
      const d = j?.choices?.[0]?.delta; if (!d) continue;
      if (d.content) { text += d.content; onDelta(d.content); }
      for (const tc of d.tool_calls ?? []) {
        const k = tc.index ?? acc.length; acc[k] ??= { id: tc.id || `c${k}`, name: '', args: '' };
        if (tc.id) acc[k].id = tc.id; if (tc.function?.name) acc[k].name += tc.function.name; if (tc.function?.arguments) acc[k].args += tc.function.arguments;
      }
    }
    return { text, calls: acc.filter(Boolean).map((c) => ({ id: c.id, name: c.name, args: (() => { try { return JSON.parse(c.args || '{}'); } catch { return {}; } })() })) };
  } };
}

/** Ollama Cloud: POST {host}/api/chat, Authorization: Bearer, поток NDJSON ({message:{content,tool_calls},done}), инструменты — формат tools как у OpenAI. */
export function ollama(key: string, model: string, host = 'https://ollama.com', f: Fetch = fetch): Provider {
  return { name: 'ollama', model, async turn(system, items, onDelta) {
    const messages: any[] = [{ role: 'system', content: system }];
    for (const it of items) {
      if (it.role === 'user') messages.push({ role: 'user', content: it.text });
      else if (it.role === 'assistant') messages.push({ role: 'assistant', content: it.text || '', ...(it.calls?.length ? { tool_calls: it.calls.map((c) => ({ function: { name: c.name, arguments: c.args } })) } : {}) });
      else messages.push({ role: 'tool', tool_name: it.name, content: JSON.stringify(it.result) });
    }
    const res = await f(`${host.replace(/\/$/, '')}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, messages, stream: true, options: { temperature: 0.3 }, tools: TOOL_DEFS.map((t) => ({ type: 'function', function: t })) }) });
    if (!res.ok || !res.body) throw new Error(`ollama ${res.status}`);
    let text = ''; const calls: Call[] = [];
    const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = '';
    const line = (l: string) => { l = l.trim(); if (!l) return; let j: any; try { j = JSON.parse(l); } catch { return; } if (j.error) throw new Error(`ollama: ${String(j.error).slice(0, 120)}`);
      const m = j.message ?? {}; if (m.content) { text += m.content; onDelta(m.content); }
      for (const tc of m.tool_calls ?? []) { const a = tc.function?.arguments; calls.push({ id: `o${calls.length}`, name: tc.function?.name ?? '', args: typeof a === 'string' ? (() => { try { return JSON.parse(a); } catch { return {}; } })() : a ?? {} }); } };
    for (;;) { const { value, done } = await reader.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { line(buf.slice(0, i)); buf = buf.slice(i + 1); } }
    line(buf);
    return { text, calls };
  } };
}

export function providerFromEnv(env: Record<string, string | undefined>, f: Fetch = fetch): Provider | null {
  if (env.OLLAMA_API_KEY) return ollama(env.OLLAMA_API_KEY, env.OLLAMA_MODEL || 'gpt-oss:120b', env.OLLAMA_HOST || 'https://ollama.com', f);
  if (env.GEMINI_API_KEY) return gemini(env.GEMINI_API_KEY, env.GEMINI_MODEL || 'gemini-2.5-flash', f);
  if (env.GROQ_API_KEY) return groq(env.GROQ_API_KEY, env.GROQ_MODEL || 'llama-3.3-70b-versatile', f);
  return null;
}

const Num = z.number().finite();
export const chatSchema = z.object({
  messages: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(2000) })).min(1).max(20),
  ctx: z.object({
    city: z.string().max(30), cityName: z.string().max(60), lang: z.enum(['ru', 'kk']),
    activeTab: z.string().max(30).optional(),
    house: z.object({ title: z.string().max(160), roofM2: Num.min(0).max(1e7), maxPanels: z.number().int().min(0).max(100000), panels: z.number().int().min(0).max(100000), flat: z.boolean(), hasCoal: z.boolean(), lat: Num, lon: Num, yieldSource: z.string().max(80) }).nullable(),
    land: z.object({ areaM2: Num.min(0).max(1e7), regime: z.enum(['net200', 'industrial']), turbId: z.string().max(20), turbCount: z.number().int().min(0).max(20), hubM: Num.min(6).max(80), monthlyLoadKwh: Num.min(0).max(1e7) }).nullable().optional(),
    y: z.object({ E_y: Num.min(0).max(3000), E_m: z.array(Num.min(0).max(400)).length(12) }),
    a: z.record(z.string().max(40), Num),
    gas: z.object({ price: Num.min(0).max(1000), src: z.string().max(400), url: z.string().max(400).optional(), estimate: z.boolean() }),
    sources: z.array(z.object({ key: z.string().max(40), label: z.string().max(120), value: Num, unit: z.string().max(40), src: z.string().max(600), url: z.string().max(400).optional(), estimate: z.boolean().optional() })).max(40),
  }),
});
export type ChatBody = z.infer<typeof chatSchema>;

/** Цикл «модель → инструменты → модель» (до 3 раундов), события в emit. */
export async function runChat(p: Provider, body: ChatBody, emit: (e: any) => void): Promise<void> {
  const ctx = body.ctx as AsstCtx;
  const items: Item[] = body.messages.map((m) => m.role === 'user' ? { role: 'user', text: m.text } : { role: 'assistant', text: m.text });
  const sys = systemPrompt(ctx);
  for (let round = 0; round < 4; round++) {
    const r = await p.turn(sys, items, (d) => emit({ t: 'delta', v: d }));
    if (!r.calls.length || round === 3) break;
    items.push({ role: 'assistant', text: r.text, calls: r.calls });
    for (const c of r.calls) {
      const result = runTool(c.name, c.args, ctx);
      emit({ t: 'tool', name: c.name, args: c.args, result });
      items.push({ role: 'tool', id: c.id, name: c.name, result });
    }
  }
  emit({ t: 'done', provider: p.name });
}

export function sseResponse(p: Provider, body: ChatBody): Response {
  const enc = new TextEncoder();
  const stream = new ReadableStream({ async start(ctrl) {
    const emit = (e: any) => ctrl.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`));
    try { await runChat(p, body, emit); } catch (e) { emit({ t: 'error', msg: String((e as Error).message || e).slice(0, 200) }); }
    ctrl.close();
  } });
  return new Response(stream, { headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' } });
}
