// Чистые формулы расчёта. Покрыты тестами (tests/calc.test.ts).
import type { A } from './config.js';
import { LEGAL_MAX_KW } from './config.js';

export interface PvYield { E_y: number; E_m: number[] } // на 1 кВт пиковой мощности

export interface SolarResult {
  panels: number;
  kwp: number;
  kwhYear: number;
  selfUsedKwh: number;
  surplusKwh: number;
  savingsYear: number; // ₸
  cost: number; // ₸
  paybackYears: number; // простая окупаемость
  co2Tons: number;
  coverage: number; // доля потребления дома, закрытая солнцем
  cappedByLaw: boolean;
}

export function solar(panels: number, y: PvYield, a: A): SolarResult {
  let kwp = (panels * a.panelW) / 1000;
  let cappedByLaw = false;
  if (kwp > LEGAL_MAX_KW) { kwp = LEGAL_MAX_KW; cappedByLaw = true; panels = Math.floor((LEGAL_MAX_KW * 1000) / a.panelW); }
  const monthly = y.E_m.map((e) => e * kwp);
  const kwhYear = y.E_y * kwp;
  let selfUsed = 0;
  for (const m of monthly) selfUsed += Math.min(m, a.monthlyUse);
  const surplus = Math.max(0, kwhYear - selfUsed);
  const savingsYear = selfUsed * a.tariff + surplus * a.buyback;
  const cost = kwp * a.pricePerKw;
  const useYear = a.monthlyUse * 12;
  return {
    panels, kwp, kwhYear, selfUsedKwh: selfUsed, surplusKwh: surplus, savingsYear, cost,
    paybackYears: savingsYear > 0 ? cost / savingsYear : Infinity,
    co2Tons: (kwhYear * a.gridCo2) / 1000,
    coverage: useYear > 0 ? Math.min(1, selfUsed / useYear) : 0,
    cappedByLaw,
  };
}

export const GJ_TO_KWH = 277.778;

export interface MeasureResult { id: string; saveTg: number; cost: number; paybackYears: number; co2Tons: number; coalTonsAvoided: number; note: string }

export function insulation(a: A): MeasureResult {
  const t = a.coalTons * a.insulSave;
  const saveTg = t * a.coalPrice;
  return { id: 'insul', saveTg, cost: a.insulCost, paybackYears: saveTg > 0 ? a.insulCost / saveTg : Infinity, co2Tons: t * a.coalCo2, coalTonsAvoided: t, note: '' };
}

export function heatPump(a: A): MeasureResult & { heatKwh: number; elecKwh: number; coalCostYear: number; hpCostYear: number } {
  const heatKwh = a.coalTons * a.coalGJ * a.stoveEff * GJ_TO_KWH; // полезное тепло дома
  const elecKwh = heatKwh / a.hpCop;
  const coalCostYear = a.coalTons * a.coalPrice;
  const hpCostYear = elecKwh * a.tariff;
  const saveTg = coalCostYear - hpCostYear; // может быть отрицательной — честно показываем
  const co2Tons = a.coalTons * a.coalCo2 - (elecKwh * a.gridCo2) / 1000;
  return { id: 'hp', saveTg, cost: a.hpCost, paybackYears: saveTg > 0 ? a.hpCost / saveTg : Infinity, co2Tons, coalTonsAvoided: a.coalTons, heatKwh, elecKwh, coalCostYear, hpCostYear, note: '' };
}

export function rainwater(roofM2: number, precipMm: number, a: A): { m3: number } {
  return { m3: (roofM2 * precipMm * a.runoff) / 1000 };
}

/** Потенциал здания для карты акимата: по площади контура. */
export function buildingPotential(roofM2: number, y1: number, a: A, usable = 0.5): { kwp: number; kwh: number } {
  const panelArea = a.panelLen * a.panelWid;
  const kwp = Math.min(LEGAL_MAX_KW, (Math.floor((roofM2 * usable) / panelArea) * a.panelW) / 1000);
  return { kwp, kwh: kwp * y1 };
}

/** Персональный план «что в каком порядке» — правила, а не ИИ. */
export function plan(hasCoal: boolean, s: SolarResult | null, ins: MeasureResult, hp: ReturnType<typeof heatPump>): string[] {
  const steps: string[] = [];
  if (hasCoal) steps.push(`Утепление (окупится ≈ ${fmtYears(ins.paybackYears)}): сначала уменьшаем потери тепла — иначе любое отопление дороже.`);
  if (s && s.panels > 0) steps.push(`Солнечная станция ${s.kwp.toFixed(1)} кВт (окупится ≈ ${fmtYears(s.paybackYears)}): снижает счёт за свет, излишки продаём сети.`);
  if (hasCoal) steps.push(hp.saveTg > 0
    ? `Тепловой насос вместо угля: дешевле на ${Math.round(hp.saveTg).toLocaleString('ru-RU')} ₸/год и без дыма во дворе.`
    : `Тепловой насос вместо угля: по деньгам дороже на ${Math.round(-hp.saveTg).toLocaleString('ru-RU')} ₸/год, зато ноль дыма во дворе; вместе с солнцем разница меньше.`);
  steps.push('Сбор дождевой воды с крыши — для полива огорода летом.');
  return steps;
}

export function fmtYears(y: number): string {
  if (!isFinite(y)) return 'не окупается';
  return `${y.toFixed(1).replace('.', ',')} года`; // дробное число лет: «9,4 года»
}

// ---------- v3: варианты станции ----------
export type VariantId = 'econ' | 'opt' | 'max';
export interface Variant { id: VariantId; title: string; hint: string; r: SolarResult }
/** Эконом — выработка ≈60% годового потребления (почти всё уходит в дом); Оптимум — ≈100%; Максимум — все панели, что влезли (≤200 кВт). */
export function variants(maxPanels: number, y: PvYield, a: A, factor = 1): Variant[] {
  const perPanel = (y.E_y * factor * a.panelW) / 1000; // кВт·ч/год с одной панели
  const need = (share: number) => Math.max(1, Math.min(maxPanels, Math.ceil((a.monthlyUse * 12 * share) / perPanel)));
  const yy: PvYield = { E_y: y.E_y * factor, E_m: y.E_m.map((m) => m * factor) };
  if (maxPanels <= 0) return [];
  return [
    { id: 'econ', title: 'Эконом', hint: '≈60% потребления, быстрее окупается', r: solar(need(0.6), yy, a) },
    { id: 'opt', title: 'Оптимум', hint: '≈100% годового потребления', r: solar(need(1), yy, a) },
    { id: 'max', title: 'Максимум', hint: 'вся крыша, излишки — в сеть', r: solar(maxPanels, yy, a) },
  ];
}
