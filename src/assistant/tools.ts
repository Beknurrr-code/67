// Инструменты ассистента — чистые функции, общие для сервера (/api/v1/chat) и офлайн-режима в браузере.
// Все цифры в ответах ассистента берутся только отсюда (формулы src/calc.ts, src/estimates.ts, src/wind/model.ts, src/land/model.ts, src/shop/catalog.ts).
import { solar, heatPump, variants, GJ_TO_KWH, type PvYield } from '../calc.js';
import { CITIES, type A, type CityId } from '../config.js';
import { batteryCalc, lifetime25y, ecoEquivalents } from '../estimates.js';
import { ALL_TURBINES, aep, arrayWakeFactor, findTurbine, terrainHubFactor, prevailing, siteCheck, verdict, SECTORS, type TerrainClass, type WindSummary } from '../wind/model.js';
import windFb from '../wind/fallback.json' with { type: 'json' };
import { calcLandPark, LAND_PRESETS, type LandRegime } from '../land/model.js';
import { toLngLat } from '../layout.js';
import { recommendForHouse, CATALOG } from '../shop/catalog.js';

export type Lang = 'ru' | 'kk';
export interface SourceRef { key: string; label: string; value: number; unit: string; src: string; url?: string; estimate?: boolean }
export interface GasPrice { price: number; src: string; url?: string; estimate: boolean }
export interface AsstHouse { title: string; roofM2: number; maxPanels: number; panels: number; flat: boolean; hasCoal: boolean; lat: number; lon: number; yieldSource: string }
export interface AsstLand { areaM2: number; regime: LandRegime; turbId: string; turbCount: number; hubM: number; monthlyLoadKwh: number }
export interface AsstCtx { city: string; cityName: string; lang: Lang; house: AsstHouse | null; activeTab?: string; land?: AsstLand | null; y: PvYield; a: A; gas: GasPrice; sources: SourceRef[] }

/** Газ: теплотворная способность и КПД котла — справочные значения/оценки. */
export const GAS = {
  kwhPerM3: 9.3,
  boilerEff: 0.9,
  co2PerM3: 33.5e-3 * 56.1,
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
  { name: 'eval_wind', description: 'Оценить ветрогенератор (бытовой 1/3/5 кВт или фермерский 10/20/50/100 кВт, 1..12 шт.) на мачте 6..60 м в застройке или открытой степи по часовым данным ERA5 (НЕ CFD).',
    parameters: { type: 'object', properties: { ratedKw: { type: 'integer', enum: [1, 3, 5, 10, 20, 50, 100], description: 'Номинальная мощность одной турбины, кВт' }, hubM: { type: 'number', description: 'Высота мачты в метрах (6..60, по умолчанию 18)' }, terrain: { type: 'string', enum: ['urban', 'suburb', 'steppe'], description: 'Рельеф: urban (двор), suburb (окраина), steppe (открытая степь/поле)' }, count: { type: 'integer', description: 'Число ветряков в ряду (1..12)' } } } },
  { name: 'calc_battery_25y', description: 'Посчитать домашний аккумулятор LiFePO₄ (резерв в часах при аварии сети, цена) и экономику солнечной станции за 25 лет (себестоимость 1 кВт·ч LCOE, чистая прибыль, эко-эквиваленты).',
    parameters: { type: 'object', properties: { batteryKwh: { type: 'number', description: 'Ёмкость батареи LiFePO₄ в кВт·ч (5, 10, 15, 20)' } } } },
  { name: 'recommend_catalog', description: 'Подобрать готовый комплект оборудования из встроенной ведомости «Күн-шатыр» под крышу дома, бюджет и пожелания (сетевая СЭС, гибрид с АКБ, тепловой насос, утепление).',
    parameters: { type: 'object', properties: { budgetTg: { type: 'number', description: 'Максимальный бюджет в тенге (необязательно)' }, wantBattery: { type: 'boolean', description: 'Нужен ли резервный аккумулятор LiFePO₄' } } } },
  { name: 'eval_land_park', description: 'Рассчитать большой земельный участок / КХ / теплицу / промбазу / степной энергопарк (от 0,1 до 50 га): наземные столы СЭС 35° + группа 3D-ветряков (10..100 кВт), зимнее покрытие, LCOE, КТП и окупаемость.',
    parameters: { type: 'object', properties: { areaHa: { type: 'number', description: 'Площадь участка в гектарах (например 0.75, 2.4, 10)' }, turbKw: { type: 'integer', enum: [5, 10, 20, 50, 100], description: 'Мощность одной ВЭУ в кВт (по умолчанию 20)' }, turbCount: { type: 'integer', description: 'Количество ветрогенераторов (0..12, по умолчанию 3)' }, regime: { type: 'string', enum: ['net200', 'industrial'], description: 'net200 (до 200 кВт без КТП) или industrial (КХ/промпарк без лимита 200 кВт)' }, monthlyLoadKwh: { type: 'number', description: 'Месячное потребление объекта в кВт·ч' } } } },
  { name: 'ui_action', description: 'Выполнить действие на 3D-карте или открыть нужный экран приложения по просьбе пользователя (дом, большой участок/ветропарк, ветряк, 3D-редактор крыши, акимат, ведомость СЭС или методика).',
    parameters: { type: 'object', properties: { target: { type: 'string', enum: ['wind', 'land', 'editor', 'akimat', 'shop', 'help', 'roof_pitched', 'roof_flat'], description: 'Какой режим или настройку включить' }, panels: { type: 'integer', description: 'Установить число панелей на карте (необязательно)' }, presetId: { type: 'string', enum: ['agro-farm', 'smb-warehouse', 'steppe-park'], description: 'Пресет участка для режима land (необязательно)' } }, required: ['target'] } },
];

export type ToolName =
  | 'recalc_panels'
  | 'compare_heating'
  | 'create_lead_draft'
  | 'get_assumption'
  | 'eval_wind'
  | 'calc_battery_25y'
  | 'recommend_catalog'
  | 'eval_land_park'
  | 'ui_action';

export interface LeadDraft { city: string; houseTitle: string; roofM2: number; panels: number; kwp: number; lat: number; lon: number; measures: string[]; note: string }

const WIND_FB = (windFb as any).data as Record<string, WindSummary>;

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
  if (name === 'eval_wind') {
    const ws = WIND_FB[ctx.city] || WIND_FB.astana;
    const allowedKw = [1, 3, 5, 10, 20, 50, 100];
    const kw = allowedKw.includes(+args.ratedKw) ? +args.ratedKw : 3;
    const terrain: TerrainClass = ['urban', 'suburb', 'steppe'].includes(args.terrain) ? args.terrain : (kw >= 10 ? 'steppe' : 'urban');
    const hub = Number.isFinite(+args.hubM) ? Math.max(6, Math.min(60, Math.round(+args.hubM))) : (kw >= 20 ? 30 : 18);
    const count = Number.isFinite(+args.count) ? Math.max(1, Math.min(12, Math.round(+args.count))) : 1;
    const turb = ALL_TURBINES.find((t) => t.id === `t${kw}`) || findTurbine('t3');
    const prev = prevailing(ws);
    const site = siteCheck(0, 0, terrain === 'steppe' ? [] : [{ x: 18, y: 12, h: 6.5, r: 6 }], prev, hub);
    const wakeK = arrayWakeFactor(count);
    const effSite = (terrain === 'steppe' ? 1 : site.siteK) * wakeK;
    const w = aep(turb, ws, hub, effSite, terrain);
    const kwhTotal = w.kwh * count;
    const priceTotal = Math.round(turb.priceTg * count * (count >= 3 ? 0.92 : 1));
    const tg = r0(kwhTotal * a.tariff);
    const payback = tg > 0 ? r1(priceTotal / tg) : null;
    const siteOk = terrain === 'steppe' ? hub >= Math.max(12, turb.rotor * 1.1) : site.ok;
    const verd = verdict(w.cf, payback ?? Infinity, siteOk);
    const vHub = r1(ws.mean10 * terrainHubFactor(hub, terrain) * (terrain === 'steppe' ? 1 : site.siteK));
    const sol = h ? solar(Math.max(1, Math.min(h.maxPanels, h.panels)), ctx.y, a) : null;
    return {
      city: ctx.cityName,
      turbine: turb.name,
      count,
      terrain,
      hubM: hub,
      meanWind10m: r1(ws.mean10),
      windAtHubMs: vHub,
      prevailingDir: SECTORS[Math.round(prev / 22.5) % 16],
      kwhYear: r0(kwhTotal),
      savingsTgYear: tg,
      priceTgEstimate: priceTotal,
      paybackYears: payback && payback < 120 ? payback : null,
      capacityFactorPct: r1(w.cf * 100),
      verdictTone: verd.tone,
      verdictText: verd.text,
      solarPaybackYearsForComparison: sol ? r1(sol.paybackYears) : null,
      disclaimer: 'Оценка по реанализу Open-Meteo ERA5 и логарифмическому профилю шероховатости, НЕ CFD.',
    };
  }
  if (name === 'calc_battery_25y') {
    const panels = h ? Math.max(1, Math.min(h.maxPanels, h.panels)) : 9;
    const s = solar(panels, ctx.y, a);
    const cap = Number.isFinite(+args.batteryKwh) && +args.batteryKwh > 0 ? Math.min(40, +args.batteryKwh) : undefined;
    const bat = batteryCalc(s, a, cap);
    const l25 = lifetime25y(s, a);
    const eq = ecoEquivalents(s.co2Tons, h?.hasCoal ? a.coalTons * a.insulSave : 0);
    return {
      panels: s.panels,
      kwp: r1(s.kwp),
      batteryKwh: bat.capKwh,
      usableKwh: bat.usableKwh,
      backupHoursAt600W: bat.backupHours,
      batteryCostTgEstimate: bat.costTg,
      combinedSolarPlusBatteryTg: bat.totalWithSolarTg,
      combinedPaybackYears: Number.isFinite(bat.combinedPaybackYears) ? bat.combinedPaybackYears : null,
      lcoe25yTgPerKwh: l25.lcoeTg,
      gridTariffTgPerKwh: a.tariff,
      totalKwh25y: l25.totalKwh25,
      netProfit25yFlatTg: l25.netProfitFlatTg,
      netProfit25yIndexed6PctTg: l25.netProfitIndexedTg,
      ecoEquivalents: eq,
      estimate: true,
    };
  }
  if (name === 'recommend_catalog') {
    const budget = Number.isFinite(+args.budgetTg) && +args.budgetTg > 0 ? +args.budgetTg : undefined;
    const rec = recommendForHouse({
      maxPanels: h?.maxPanels || 15,
      panels: h?.panels || 9,
      hasCoal: h?.hasCoal ?? true,
      budgetTg: budget,
      wantBattery: Boolean(args.wantBattery),
    });
    const totalTg = rec.kit.priceTg + rec.extras.reduce((s, x) => s + x.priceTg, 0);
    return {
      kit: { id: rec.kit.id, title: rec.kit.title, kw: rec.kit.kw, panelsCount: rec.kit.panelsCount, capKwh: rec.kit.capKwh, priceTg: rec.kit.priceTg },
      extras: rec.extras.map((x) => ({ id: x.id, title: x.title, priceTg: x.priceTg })),
      totalBundleTgEstimate: totalTg,
      fitNote: rec.fitNote,
      catalogCount: CATALOG.length,
      estimate: true,
    };
  }
  if (name === 'eval_land_park') {
    const ws = WIND_FB[ctx.city] || WIND_FB.astana;
    const cityKey = (ctx.city in CITIES ? ctx.city : 'astana') as CityId;
    const areaM2 = Number.isFinite(+args.areaHa) && +args.areaHa > 0
      ? Math.max(600, Math.min(600_000, +args.areaHa * 10_000))
      : (ctx.land?.areaM2 || 24_000);
    const side = Math.sqrt(areaM2);
    const c0 = CITIES[cityKey].center;
    const hw = (side * 1.08) / 2, hh = (areaM2 / (side * 1.08)) / 2;
    const ring = [toLngLat([-hw, -hh], c0), toLngLat([hw, -hh], c0), toLngLat([hw, hh], c0), toLngLat([-hw, hh], c0)];
    const regime: LandRegime = args.regime === 'net200' ? 'net200' : args.regime === 'industrial' ? 'industrial' : (areaM2 <= 9_000 ? 'net200' : 'industrial');
    const kw = [5, 10, 20, 50, 100].includes(+args.turbKw) ? +args.turbKw : (areaM2 >= 60_000 ? 100 : areaM2 >= 15_000 ? 20 : 10);
    const turbCount = Number.isFinite(+args.turbCount) ? Math.max(0, Math.min(12, Math.round(+args.turbCount))) : (regime === 'net200' ? 1 : areaM2 >= 60_000 ? 5 : 3);
    const hubM = kw >= 50 ? 45 : kw >= 20 ? 30 : 24;
    const monthlyLoadKwh = Number.isFinite(+args.monthlyLoadKwh) && +args.monthlyLoadKwh > 0
      ? +args.monthlyLoadKwh
      : (ctx.land?.monthlyLoadKwh || Math.round((areaM2 / 10_000) * 12_000));
    const res = calcLandPark({ ring, regime, terrain: regime === 'net200' ? 'suburb' : 'steppe', turbId: `t${kw}`, turbCount, hubM, monthlyLoadKwh }, ctx.y, ws, a);
    const presetToOpen = areaM2 >= 60_000 ? 'steppe-park' : regime === 'net200' ? 'smb-warehouse' : 'agro-farm';
    return {
      city: ctx.cityName,
      areaLabel: res.areaLabel,
      regime: res.regime,
      solarKwp: r1(res.solarKwp),
      panels: res.panels,
      tablesUsed: res.tablesUsed,
      windTurbine: res.windTurbine.name,
      turbCount: res.turbCount,
      hubM: res.hubM,
      windKw: r1(res.windKw),
      totalKw: r1(res.totalKw),
      solarKwhYear: r0(res.solarKwhYear),
      windKwhYear: r0(res.windKwhYear),
      totalKwhYear: r0(res.totalKwhYear),
      winterCoveragePct: res.winterCoveragePct,
      annualCoveragePct: res.annualCoveragePct,
      totalCapexTgEstimate: r0(res.totalCapexTg),
      substationTgEstimate: r0(res.substationTg),
      savingsTgYear: r0(res.savingsYearTg),
      paybackYears: Number.isFinite(res.paybackYears) ? r1(res.paybackYears) : null,
      lcoe25yTgPerKwh: res.lcoe25yTg,
      tariffAppliedTg: res.tariffApplied,
      co2TonsYear: r1(res.co2TonsYear),
      presetToOpen,
      availablePresets: LAND_PRESETS.map((p) => p.id),
      disclaimer: 'Оценка рынка РК 2026: наземные столы 35° с шагом 8,8 м + ветропарк ERA5 (шаг 5D, НЕ CFD).',
    };
  }
  if (name === 'ui_action') {
    const target = String(args.target || '');
    const allowed = ['wind', 'land', 'editor', 'akimat', 'shop', 'help', 'roof_pitched', 'roof_flat'];
    if (!allowed.includes(target)) return { error: 'unknown-target', allowed };
    const panels = Number.isFinite(+args.panels) && +args.panels > 0 ? Math.round(+args.panels) : undefined;
    const presetId = typeof args.presetId === 'string' ? args.presetId : undefined;
    return { ok: true, target, panels, ...(presetId ? { presetId } : {}) };
  }
  return { error: 'unknown-tool' };
}

export function systemPrompt(ctx: AsstCtx): string {
  const lang = ctx.lang === 'kk' ? 'казахском (если термин узкоспециальный — дублируй русский в скобках)' : 'русском';
  const h = ctx.house;
  const l = ctx.land;
  return [
    `Ты — практикующий инженер-консультант проекта «Күн-шатыр» (расчёт кровельных и наземных СЭС, ветропарков и отопления в Казахстане). Отвечай на ${lang} языке, ёмко (до 120 слов) и конкретно.`,
    'СТИЛЬ БЕЗ ИИ-ШТАМПОВ: никогда не пиши пустых вводных фраз («Отличный вопрос», «Важно отметить», «Безусловно», «В современном мире», «Давайте разберёмся», «Таким образом», «Подводя итог»). Начинай сразу с цифр и сути дела. Если решение невыгодно (например, бытовой ветряк в тесном дворе против открытой степи) — скажи об этом прямо.',
    'ЖЁСТКОЕ ПРАВИЛО ПО ЧИСЛАМ: не придумывай числа. Все значения (кВт, МВт, кВт·ч, ₸, годы, тонны, цены позиций) бери ТОЛЬКО из ответов инструментов или контекста ниже. Если расчёта нет — сначала вызови инструмент.',
    'Инструменты: recalc_panels (крыша дома), eval_wind (ветряк 1..100 кВт в застройке или степи, ERA5, не CFD), eval_land_park (большой участок/КХ/теплица/промпарк в га: наземная СЭС 35° + группа ВЭУ), calc_battery_25y (резерв LiFePO4 и LCOE 25 лет), recommend_catalog (ведомость СЭС), compare_heating (уголь/газ/тепловой насос), get_assumption (источники), create_lead_draft (черновик заявки), ui_action (переключить вид/экран на карте).',
    'Оценочные величины помечай словом «оценка» (прайсы СЭС и ВЭУ, КТП, расход угля, COP, ветропарк — логарифмический профиль, не CFD). Итоговую смету даёт только выездной замер и ТУ РЭК.',
    'Заявку сам не отправляй: вызови create_lead_draft и предложи проверить карточку и поставить галочку согласия.',
    `Город: ${ctx.cityName}. Активный экран: ${ctx.activeTab || 'home'}. ` +
      (l ? `Открыт участок ${(l.areaM2 / 10000).toFixed(2)} га (режим ${l.regime}, ветряков ${l.turbCount} шт., нагрузка ${l.monthlyLoadKwh} кВт·ч/мес). ` : '') +
      (h ? `Выбран дом: ${h.title}; площадь в плане ${Math.round(h.roofM2)} м²; вмещает до ${h.maxPanels} модулей; сейчас ${h.panels}; ${h.flat ? 'плоская' : 'скатная'} кровля; ${h.hasCoal ? 'зимой топится углём' : 'без угля'}; источник инсоляции — ${h.yieldSource}.` : 'Дом на карте пока не выбран — предложи кликнуть по крыше, открыть дом №582 или рассчитать большой участок через eval_land_park.'),
  ].join('\n');
}
