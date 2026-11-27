// Инструменты ассистента — чистые функции, общие для сервера (/api/v1/chat) и офлайн-режима в браузере.
// Все цифры в ответах ассистента берутся только отсюда (формулы src/calc.ts + допущения с источниками).
import { solar, heatPump, variants, GJ_TO_KWH, type PvYield } from '../calc.js';
import type { A } from '../config.js';

export type Lang = 'ru' | 'kk';
export interface SourceRef { key: string; label: string; value: number; unit: string; src: string; url?: string; estimate?: boolean }
export interface GasPrice { price: number; src: string; url?: string; estimate: boolean }
export interface AsstHouse { title: string; roofM2: number; maxPanels: number; panels: number; flat: boolean; hasCoal: boolean; lat: number; lon: number; yieldSource: string }
export interface AsstCtx { city: string; cityName: string; lang: Lang; house: AsstHouse | null; y: PvYield; a: A; gas: GasPrice; sources: SourceRef[] }

/** Газ: теплотворная способность и КПД котла — справочные значения/оценки. */
export const GAS = {
  kwhPerM3: 9.3, // ≈33,5 МДж/м³ низшая теплота сгорания природного газа (оценка по ГОСТ 5542 / типичный состав)
  boilerEff: 0.9, // оценка для современного газового котла
  co2PerM3: 33.5e-3 * 56.1, // IPCC 2006: 56,1 кг CO₂/ГДж × 0,0335 ГДж/м³ ≈ 1,88 кг/м³
} as const;

const r0 = (x: number) => Math.round(x);
const r1 = (x: number) => Math.round(x * 10) / 10;

export interface ToolDef { name: string; description: string; parameters: Record<string, unknown> }
export const TOOL_DEFS: ToolDef[] = [
  { name: 'recalc_panels', description: 'Пересчитать солнечную станцию выбранного дома для заданного числа панелей или варианта (econ/opt/max). Возвращает кВт, кВт·ч/год, экономию ₸/год, цену (оценка), окупаемость, CO₂.',
    parameters: { type: 'object', properties: { panels: { type: 'integer', description: 'Число панелей (1..maxPanels)' }, variant: { type: 'string', enum: ['econ', 'opt', 'max'], description: 'Готовый вариант вместо числа панелей' } } } },
  { name: 'compare_heating', description: 'Сравнить отопление дома: уголь, газ, тепловой насос — затраты ₸/год, CO₂ т/год, дым во дворе. Допущения — из вкладки «Допущения».',
    parameters: { type: 'object', properties: { coalTons: { type: 'number', description: 'Уголь за сезон, т (если пользователь назвал своё значение)' } } } },
  { name: 'create_lead_draft', description: 'Подготовить ЧЕРНОВИК заявки монтажнику по выбранному дому. Заявка НЕ отправляется: пользователь должен подтвердить её в карточке и дать согласие на обработку данных.',
    parameters: { type: 'object', properties: { note: { type: 'string', description: 'Пожелание пользователя к заявке (необязательно)' } } } },
  { name: 'get_assumption', description: 'Вернуть значение допущения и его источник (тариф, цена станции, цена угля, газа и т. д.).',
    parameters: { type: 'object', properties: { key: { type: 'string', description: 'tariff | buyback | pricePerKw | panelW | monthlyUse | gridCo2 | coalTons | coalPrice | hpCop | hpCost | gas' } }, required: ['key'] } },
];
export type ToolName = 'recalc_panels' | 'compare_heating' | 'create_lead_draft' | 'get_assumption';

export interface LeadDraft { city: string; houseTitle: string; roofM2: number; panels: number; kwp: number; lat: number; lon: number; measures: string[]; note: string }

export function runTool(name: string, args: any, ctx: AsstCtx): any {
  args = args && typeof args === 'object' ? args : {};
  const a = ctx.a; const h = ctx.house;
  if (name === 'recalc_panels') {
    if (!h || h.maxPanels <= 0) return { error: 'no-house', message: 'Дом не выбран: нажмите на крышу на карте.' };
    let panels = Number.isFinite(+args.panels) ? Math.round(+args.panels) : h.panels;
    let variant: string | undefined;
    if (args.variant && ['econ', 'opt', 'max'].includes(args.variant)) { const v = variants(h.maxPanels, ctx.y, a).find((x) => x.id === args.variant)!; panels = v.r.panels; variant = v.title; }
    const clamped = Math.max(1, Math.min(h.maxPanels, panels));
    const s = solar(clamped, ctx.y, a);
    return { house: h.title, variant, panels: s.panels, maxPanels: h.maxPanels, clampedFrom: clamped !== panels ? panels : undefined, kwp: r1(s.kwp), kwhYear: r0(s.kwhYear), savingsTgYear: r0(s.savingsYear),
      costTg: r0(s.cost), costIsEstimate: true, paybackYears: Number.isFinite(s.paybackYears) ? r1(s.paybackYears) : null, co2TonsYear: r1(s.co2Tons), coveragePct: r0(s.coverage * 100),
      basis: `PVGIS (${h.yieldSource}), тариф ${a.tariff} ₸/кВт·ч, цена станции ${a.pricePerKw} ₸/кВт — оценка` };
  }
  if (name === 'compare_heating') {
    const coalTons = Number.isFinite(+args.coalTons) && +args.coalTons > 0 && +args.coalTons < 60 ? +args.coalTons : a.coalTons;
    const aa = { ...a, coalTons };
    const hp = heatPump(aa);
    const heatKwh = coalTons * a.coalGJ * a.stoveEff * GJ_TO_KWH;
    const gasM3 = heatKwh / (GAS.kwhPerM3 * GAS.boilerEff);
    const gasCost = gasM3 * ctx.gas.price;
    return {
      usefulHeatKwh: r0(heatKwh),
      coal: { costTgYear: r0(hp.coalCostYear), co2TonsYear: r1(coalTons * a.coalCo2), smoke: true, fuel: `${coalTons} т угля` },
      gas: { costTgYear: r0(gasCost), co2TonsYear: r1((gasM3 * GAS.co2PerM3) / 1000), smoke: false, fuel: `${r0(gasM3)} м³ газа`, priceTgM3: ctx.gas.price, priceSource: ctx.gas.src, priceIsEstimate: ctx.gas.estimate, connectionCost: 'не считаем — нужна смета газовой службы' },
      heatPump: { costTgYear: r0(hp.hpCostYear), co2TonsYear: r1((hp.elecKwh * a.gridCo2) / 1000), smoke: false, fuel: `${r0(hp.elecKwh)} кВт·ч электричества`, equipmentTg: a.hpCost, equipmentIsEstimate: true, cop: a.hpCop },
      estimates: ['уголь за сезон', 'КПД печи', 'COP насоса', 'КПД газового котла 0,9', 'теплота сгорания газа 9,3 кВт·ч/м³'],
    };
  }
  if (name === 'create_lead_draft') {
    if (!h) return { error: 'no-house', message: 'Дом не выбран: нажмите на крышу на карте.' };
    const s = solar(Math.max(1, Math.min(h.maxPanels, h.panels)), ctx.y, a);
    const draft: LeadDraft = { city: ctx.city, houseTitle: h.title, roofM2: r0(h.roofM2), panels: s.panels, kwp: r1(s.kwp), lat: h.lat, lon: h.lon,
      measures: [`Солнечная станция ${r1(s.kwp)} кВт (${s.panels} панелей)`, ...(h.hasCoal ? ['Консультация: утепление и замена угольного отопления'] : [])], note: String(args.note || '').slice(0, 300) };
    return { draft, requiresUserConfirmation: true, sent: false };
  }
  if (name === 'get_assumption') {
    const key = String(args.key || '');
    if (key === 'gas') return { key, label: 'Цена газа для населения', value: ctx.gas.price, unit: '₸/м³', source: ctx.gas.src, url: ctx.gas.url, estimate: ctx.gas.estimate };
    const s = ctx.sources.find((x) => x.key === key);
    return s ? { key, label: s.label, value: s.value, unit: s.unit, source: s.src, url: s.url, estimate: !!s.estimate } : { error: 'unknown-key', known: ctx.sources.map((x) => x.key).concat('gas') };
  }
  return { error: 'unknown-tool' };
}

export function systemPrompt(ctx: AsstCtx): string {
  const lang = ctx.lang === 'kk' ? 'казахском (если не уверен в термине — дай русский в скобках)' : 'русском';
  const h = ctx.house;
  return [
    `Ты — ассистент сервиса «Күн-шатыр» (солнечная крыша и чистый дом, Казахстан). Отвечай на ${lang} языке, коротко (до 120 слов), по-человечески.`,
    'ЖЁСТКОЕ ПРАВИЛО: не придумывай числа. Любые цифры (кВт, кВт·ч, ₸, годы, тонны) бери ТОЛЬКО из результатов инструментов или из контекста ниже. Если цифры нет — вызови инструмент или честно скажи, что не знаешь.',
    'Помечай оценки словом «оценка» (цена станции, расход угля, COP, стоимость насоса). Цены — не обещание, точная только по смете.',
    'Заявку монтажнику ты НЕ отправляешь: вызови create_lead_draft и попроси пользователя проверить черновик и нажать «Отправить» с согласием на обработку данных.',
    'Не давай медицинских, юридических и финансовых гарантий. Не проси паспортные данные.',
    `Город: ${ctx.cityName}. ` + (h ? `Выбран дом: ${h.title}; крыша в плане ${Math.round(h.roofM2)} м²; помещается до ${h.maxPanels} панелей; сейчас ${h.panels}; ${h.flat ? 'плоская' : 'скатная'} крыша; ${h.hasCoal ? 'топится углём' : 'не на угле'}; выработка — ${h.yieldSource}.` : 'Дом не выбран — предложи нажать на крышу на карте.'),
  ].join('\n');
}
