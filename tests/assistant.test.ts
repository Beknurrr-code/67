import { describe, it, expect } from 'vitest';
import { runTool, systemPrompt, TOOL_DEFS, GAS, type AsstCtx } from '../src/assistant/tools';
import { detect, offlineReply } from '../src/assistant/offline';
import { gemini, groq, ollama, providerFromEnv, runChat, chatSchema, type Fetch } from '../server/assistant';
import { createApp } from '../server/app';
import { solar, heatPump, variants } from '../src/calc';
import { cachedYield } from '../src/pvgis';
import { defaultAssumptions, toMap, gasPrice } from '../src/config';

const y0 = cachedYield('astana', 30, 0);
const a = toMap(defaultAssumptions('astana'));
const ctx = (over: Partial<AsstCtx> = {}): AsstCtx => ({
  city: 'astana', cityName: 'Астана', lang: 'ru', y: { E_y: y0.E_y, E_m: y0.E_m }, a, gas: gasPrice('astana'),
  house: { title: 'Дом у ул. Тараз, Астана', roofM2: 149, maxPanels: 27, panels: 9, flat: false, hasCoal: true, lat: 51.1764, lon: 71.4395, yieldSource: 'PVGIS, заранее посчитано' },
  sources: defaultAssumptions('astana').map((x) => ({ key: x.key, label: x.label, value: x.value, unit: x.unit, src: x.source.label, url: x.source.url, estimate: !!x.source.estimate })), ...over,
});
const n0 = (x: number) => Math.round(x).toLocaleString('ru-RU');

/** Мок SSE-ответа провайдера. */
const sse = (chunks: any[], raw = false) => new Response(new ReadableStream({ start(c) { const e = new TextEncoder(); for (const ch of chunks) c.enqueue(e.encode(raw ? ch : `data: ${JSON.stringify(ch)}\n\n`)); c.close(); } }), { headers: { 'content-type': 'text/event-stream' } });

describe('инструменты ассистента = формулы calc.ts + v5.3', () => {
  it('recalc_panels совпадает с solar()', () => {
    const r = runTool('recalc_panels', { panels: 12 }, ctx()); const s = solar(12, y0, a);
    expect(r.panels).toBe(12); expect(r.kwhYear).toBe(Math.round(s.kwhYear)); expect(r.savingsTgYear).toBe(Math.round(s.savingsYear)); expect(r.costIsEstimate).toBe(true);
  });
  it('recalc_panels: вариант и ограничение по крыше', () => {
    expect(runTool('recalc_panels', { variant: 'opt' }, ctx()).panels).toBe(variants(27, y0, a).find((v) => v.id === 'opt')!.r.panels);
    const r = runTool('recalc_panels', { panels: 500 }, ctx()); expect(r.panels).toBe(27); expect(r.clampedFrom).toBe(500);
    expect(runTool('recalc_panels', {}, ctx({ house: null })).error).toBe('no-house');
  });
  it('compare_heating: уголь и насос = heatPump(), газ по допущениям', () => {
    const r = runTool('compare_heating', {}, ctx()); const hp = heatPump(a);
    expect(r.coal.costTgYear).toBe(Math.round(hp.coalCostYear)); expect(r.heatPump.costTgYear).toBe(Math.round(hp.hpCostYear));
    expect(r.gas.costTgYear).toBe(Math.round((hp.heatKwh / (GAS.kwhPerM3 * GAS.boilerEff)) * gasPrice('astana').price));
    expect(r.coal.smoke).toBe(true); expect(r.gas.smoke).toBe(false);
    expect(runTool('compare_heating', { coalTons: 10 }, ctx()).coal.costTgYear).toBe(10 * a.coalPrice);
  });
  it('create_lead_draft — только черновик, требует подтверждения', () => {
    const r = runTool('create_lead_draft', { note: 'после 18:00' }, ctx());
    expect(r.sent).toBe(false); expect(r.requiresUserConfirmation).toBe(true); expect(r.draft.panels).toBe(9); expect(r.draft.note).toBe('после 18:00');
  });
  it('get_assumption возвращает источник; промпт запрещает выдумывать числа', () => {
    const r = runTool('get_assumption', { key: 'tariff' }, ctx()); expect(r.value).toBe(31.19); expect(r.url).toMatch(/astrec/);
    expect(runTool('get_assumption', { key: 'gas' }, ctx()).estimate).toBe(true);
    expect(systemPrompt(ctx())).toMatch(/не придумывай числа/); expect(systemPrompt(ctx({ lang: 'kk' }))).toMatch(/казахском/);
    expect(TOOL_DEFS.map((t) => t.name)).toEqual([
      'recalc_panels', 'compare_heating', 'create_lead_draft', 'get_assumption',
      'eval_wind', 'calc_battery_25y', 'recommend_catalog', 'eval_land_park', 'ui_action',
    ]);
  });
  it('eval_wind, calc_battery_25y, recommend_catalog, ui_action работают детерминированно', () => {
    const w = runTool('eval_wind', { ratedKw: 3, hubM: 18 }, ctx());
    expect(w.kwhYear).toBeGreaterThan(200);
    expect(w.disclaimer).toMatch(/НЕ CFD/);

    const b = runTool('calc_battery_25y', { batteryKwh: 10 }, ctx());
    expect(b.batteryKwh).toBe(10);
    expect(b.lcoe25yTgPerKwh).toBeLessThan(a.tariff);
    expect(b.estimate).toBe(true);

    const cat = runTool('recommend_catalog', { wantBattery: true }, ctx());
    expect(cat.kit.id).toBe('kit-hybrid-6k');
    expect(cat.totalBundleTgEstimate).toBeGreaterThan(cat.kit.priceTg);

    expect(runTool('ui_action', { target: 'wind' }, ctx())).toEqual({ ok: true, target: 'wind', panels: undefined });
    expect(runTool('ui_action', { target: 'evil' }, ctx()).error).toBe('unknown-target');
  });
});

describe('офлайн-режим «без ИИ» (ru/kk)', () => {
  it('распознаёт намерения, включая ветер, АКБ/25 лет и каталог', () => {
    expect(detect('А если 20 панелей?')).toEqual({ intent: 'panels', args: { panels: 20 } });
    expect(detect('Сколько даст оптимум?').args).toEqual({ variant: 'opt' });
    expect(detect('какая будет экономия?').intent).toBe('panels');
    expect(detect('какая будет экономия?').args).toEqual({});
    expect(detect('Уголь, газ или насос?').intent).toBe('heating');
    expect(detect('жжём 9 т угля, что лучше газ?').args).toEqual({ coalTons: 9 });
    expect(detect('Откуда тариф?')).toEqual({ intent: 'assumption', args: { key: 'tariff' } });
    expect(detect('откуда цена станции')).toEqual({ intent: 'assumption', args: { key: 'pricePerKw' } });
    expect(detect('Оформить заявку').intent).toBe('lead');
    expect(detect('А ветряк 3 кВт на 20 м выгоден?')).toEqual({ intent: 'wind', args: { ratedKw: 3, hubM: 20 } });
    expect(detect('АКБ и выгода за 25 лет').intent).toBe('battery25');
    expect(detect('Подбери гибрид из каталога').intent).toBe('catalog');
    expect(detect('Көмір, газ әлде сорғы?').intent).toBe('heating');
    expect(detect('20 панель').args).toEqual({ panels: 20 });
    expect(detect('Өтінім беру').intent).toBe('lead');
    expect(detect('Тариф қайдан?').args).toEqual({ key: 'tariff' });
  });
  it('ответ содержит только числа из инструмента', () => {
    const r = offlineReply('20 панелей', ctx()); const s = solar(20, y0, a);
    expect(r.tools[0].name).toBe('recalc_panels'); expect(r.text).toContain(n0(s.kwhYear)); expect(r.text).toContain('оценка');
    const k = offlineReply('20 панель', ctx({ lang: 'kk' })); expect(k.text).toContain('бағалау'); expect(k.text).toContain(n0(s.savingsYear));
    const rw = offlineReply('а ветряк выгоден?', ctx()); expect(rw.tools[0].name).toBe('eval_wind'); expect(rw.text).toMatch(/НЕ CFD/);
    const rc = offlineReply('подбери комплект из каталога', ctx()); expect(rc.tools[0].name).toBe('recommend_catalog'); expect(rc.text).toMatch(/оценка/);
    expect(offlineReply('оформить заявку', ctx({ house: null })).tools).toEqual([]);
    expect(offlineReply('привет', ctx()).text).toMatch(/без ИИ/);
  });
});

describe('провайдеры ИИ (мок fetch)', () => {
  it('Gemini: функция → результат → текст; ключ только в заголовке', async () => {
    const calls: any[] = [];
    const f: Fetch = (async (url: any, init: any) => {
      calls.push({ url: String(url), init, body: JSON.parse(init.body) });
      return calls.length === 1
        ? sse([{ candidates: [{ content: { parts: [{ functionCall: { name: 'recalc_panels', args: { panels: 12 } } }] } }] }])
        : sse([{ candidates: [{ content: { parts: [{ text: 'Станция ' }] } }] }, { candidates: [{ content: { parts: [{ text: 'готова.' }] } }] }]);
    }) as any;
    const ev: any[] = [];
    await runChat(gemini('TEST-KEY', 'gemini-2.5-flash', f), { messages: [{ role: 'user', text: '12 панелей?' }], ctx: ctx() as any }, (e) => ev.push(e));
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toContain(':streamGenerateContent?alt=sse'); expect(calls[0].url).not.toContain('TEST-KEY'); expect(calls[0].init.headers['x-goog-api-key']).toBe('TEST-KEY');
    expect(calls[0].body.tools[0].functionDeclarations).toHaveLength(9); expect(calls[0].body.systemInstruction.parts[0].text).toMatch(/не придумывай/);
    expect(calls[1].body.contents.at(-1).parts[0].functionResponse.response.result.kwhYear).toBe(Math.round(solar(12, y0, a).kwhYear));
    expect(ev.find((e) => e.t === 'tool').result.panels).toBe(12);
    expect(ev.filter((e) => e.t === 'delta').map((e) => e.v).join('')).toBe('Станция готова.');
    expect(ev.at(-1)).toEqual({ t: 'done', provider: 'gemini' });
  });
  it('Groq: tool_calls по частям + [DONE]', async () => {
    let n = 0; let second: any;
    const f: Fetch = (async (_u: any, init: any) => {
      n++; if (n === 2) second = JSON.parse(init.body);
      if (n === 1) return sse(['data: ' + JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_1', function: { name: 'compare_heating', arguments: '{"coal' } }] } }] }) + '\n\n',
        'data: ' + JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: 'Tons":8}' } }] } }] }) + '\n\ndata: [DONE]\n\n'], true);
      return sse(['data: ' + JSON.stringify({ choices: [{ delta: { content: 'Газ дешевле угля.' } }] }) + '\n\ndata: [DONE]\n\n'], true);
    }) as any;
    const ev: any[] = [];
    await runChat(groq('K', 'llama', f), { messages: [{ role: 'user', text: 'сравни' }], ctx: ctx() as any }, (e) => ev.push(e));
    const tool = ev.find((e) => e.t === 'tool'); expect(tool.args).toEqual({ coalTons: 8 }); expect(tool.result.coal.costTgYear).toBe(8 * a.coalPrice);
    expect(second.messages.at(-1)).toMatchObject({ role: 'tool', tool_call_id: 'call_1' }); expect(second.messages[0].role).toBe('system');
    expect(ev.at(-1).provider).toBe('groq');
  });
});

describe('Ollama Cloud (v5)', () => {
  it('NDJSON-поток, Bearer, tools; вызов инструмента и ответ', async () => {
    const calls: any[] = [];
    const nd = (objs: any[]) => new Response(new ReadableStream({ start(c) { const e = new TextEncoder(); for (const o of objs) c.enqueue(e.encode(JSON.stringify(o) + '\n')); c.close(); } }));
    const f: Fetch = (async (u: any, init: any) => { calls.push({ url: String(u), init, body: JSON.parse(init.body) });
      if (calls.length === 1) return nd([{ message: { role: 'assistant', content: '', tool_calls: [{ function: { name: 'recalc_panels', arguments: { panels: 12 } } }] }, done: false }, { message: { role: 'assistant', content: '' }, done: true }]);
      return nd([{ message: { content: 'Станция ' }, done: false }, { message: { content: 'готова.' }, done: false }, { done: true }]);
    }) as any;
    const ev: any[] = [];
    await runChat(ollama('OK-KEY', 'gpt-oss:120b', 'https://ollama.com', f), { messages: [{ role: 'user', text: '12 панелей?' }], ctx: ctx() as any }, (e) => ev.push(e));
    expect(calls[0].url).toBe('https://ollama.com/api/chat'); expect(calls[0].init.headers.authorization).toBe('Bearer OK-KEY');
    expect(calls[0].body.stream).toBe(true); expect(calls[0].body.model).toBe('gpt-oss:120b'); expect(calls[0].body.tools[0].type).toBe('function');
    expect(calls[1].body.messages.at(-1)).toMatchObject({ role: 'tool', tool_name: 'recalc_panels' });
    expect(calls[1].body.messages.at(-2).tool_calls[0].function.arguments).toEqual({ panels: 12 });
    expect(ev.find((e) => e.t === 'tool').result.panels).toBe(12);
    expect(ev.filter((e) => e.t === 'delta').map((e) => e.v).join('')).toBe('Станция готова.');
    expect(ev.at(-1)).toEqual({ t: 'done', provider: 'ollama' });
  });
  it('приоритет ключей: OLLAMA > GEMINI > GROQ; модель и хост из env', () => {
    expect(providerFromEnv({ OLLAMA_API_KEY: 'a', GEMINI_API_KEY: 'b', GROQ_API_KEY: 'c' })!.name).toBe('ollama');
    expect(providerFromEnv({ GEMINI_API_KEY: 'b', GROQ_API_KEY: 'c' })!.name).toBe('gemini');
    expect(providerFromEnv({ GROQ_API_KEY: 'c' })!.name).toBe('groq');
    expect(providerFromEnv({})).toBeNull();
    expect(providerFromEnv({ OLLAMA_API_KEY: 'a', OLLAMA_MODEL: 'glm-5.3' })!.model).toBe('glm-5.3');
  });
  it('/health: имя и модель провайдера, без ключа', async () => {
    const app = createApp(async () => null, { ai: () => providerFromEnv({ OLLAMA_API_KEY: 'SECRET' }) });
    const j = await (await app.request('http://t/api/v1/health')).json();
    expect(j).toEqual({ ok: true, db: null, ai: 'ollama', aiModel: 'gpt-oss:120b' }); expect(JSON.stringify(j)).not.toContain('SECRET');
  });
});

describe('POST /api/v1/chat', () => {
  const body = { messages: [{ role: 'user', text: 'привет' }], ctx: ctx() };
  it('без ключа → 501 (клиент включает офлайн), БД не нужна', async () => {
    const app = createApp(async () => null, { ai: () => null });
    const r = await app.request('http://t/api/v1/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    expect(r.status).toBe(501);
    expect(await (await app.request('http://t/api/v1/health')).json()).toEqual({ ok: true, db: null, ai: null });
  });
  it('с мок-провайдером — SSE-поток, валидация, лимит', async () => {
    const mock = { name: 'gemini' as const, async turn(_s: string, _i: any, d: (s: string) => void) { d('Привет!'); return { text: 'Привет!', calls: [] }; } };
    const app = createApp(async () => null, { ai: () => mock });
    const r = await app.request('http://t/api/v1/chat', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '9.9.9.9' }, body: JSON.stringify(body) });
    expect(r.status).toBe(200); expect(r.headers.get('content-type')).toMatch(/event-stream/);
    const txt = await r.text(); expect(txt).toContain('"t":"delta","v":"Привет!"'); expect(txt).toContain('"t":"done"');
    const bad = await app.request('http://t/api/v1/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: [], ctx: {} }) });
    expect(bad.status).toBe(400);
    let last = 0; for (let i = 0; i < 21; i++) last = (await app.request('http://t/api/v1/chat', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '7.7.7.7' }, body: JSON.stringify(body) })).status;
    expect(last).toBe(429);
    expect(chatSchema.safeParse({ ...body, messages: [{ role: 'user', text: 'x'.repeat(2001) }] }).success).toBe(false);
  });
});
