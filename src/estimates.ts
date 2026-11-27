// v5.3: Расширенные инженерные и экологические оценки (не меняют эталонные формулы src/calc.ts).
// Все рыночные цены, деградация и коэффициенты эквивалентов честно помечены как [оценка].
import type { A } from './config.js';
import type { SolarResult } from './calc.js';

export interface BatteryEst {
  capKwh: number;
  usableKwh: number;
  backupHours: number; // при базовой нагрузке дома 0,6 кВт (насос котла, холодильник, свет, связь)
  extraSelfKwhYear: number; // сколько дневных излишков переносится на вечер/ночь
  annualBenefitTg: number; // доп. выгода от разницы тарифа и выкупа [оценка]
  costTg: number; // АКБ LiFePO₄ + доплата за гибридный инвертор [оценка]
  totalWithSolarTg: number;
  combinedPaybackYears: number;
  estimate: true;
}

/** Расчёт домашнего накопителя LiFePO₄ (5 / 10 / 15 / 20 кВт·ч или автоподбор по вечернему потреблению). */
export function batteryCalc(
  s: SolarResult,
  a: A,
  capKwh?: number,
  pricePerKwhTg = 145_000,
  hybridUpgradeTg = 320_000,
): BatteryEst {
  const dailyUse = (a.monthlyUse || 300) / 30;
  const autoCap = Math.max(5, Math.min(20, Math.round((dailyUse * 0.55) / 5) * 5 || 5));
  const cap = capKwh && capKwh > 0 ? capKwh : autoCap;
  const dod = 0.9; // глубина разряда LiFePO₄
  const rte = 0.92; // КПД заряда-разряда
  const usableKwh = +(cap * dod).toFixed(2);
  const backupHours = +(usableKwh / 0.6).toFixed(1);
  // Сколько излишков за год реально перехватит батарея (около 250 активных солнечных циклов в году)
  const extraSelfKwhYear = Math.round(Math.min(s.surplusKwh, usableKwh * 250 * rte));
  const spread = Math.max(0, a.tariff - a.buyback);
  const annualBenefitTg = Math.round(extraSelfKwhYear * spread);
  const costTg = Math.round(cap * pricePerKwhTg + hybridUpgradeTg);
  const totalWithSolarTg = Math.round(s.cost + costTg);
  const totalAnnualTg = s.savingsYear + annualBenefitTg;
  return {
    capKwh: cap,
    usableKwh,
    backupHours,
    extraSelfKwhYear,
    annualBenefitTg,
    costTg,
    totalWithSolarTg,
    combinedPaybackYears: totalAnnualTg > 0 ? +(totalWithSolarTg / totalAnnualTg).toFixed(1) : Infinity,
    estimate: true,
  };
}

export interface Lifetime25y {
  years: number;
  degPctYear: number;
  tariffGrowthPct: number;
  inverterReplaceTg: number;
  totalKwh25: number;
  lcoeTg: number; // себестоимость 1 кВт·ч своей энергии за 25 лет, ₸/кВт·ч
  netProfitFlatTg: number; // чистая выгода за 25 лет без роста тарифа
  netProfitIndexedTg: number; // чистая выгода при росте тарифа tariffGrowthPct/год [оценка]
  co2Total25Tons: number;
  cashflowFlatByYear: number[]; // накопленный баланс по годам 1..25 (без роста тарифа)
  estimate: true;
}

/** Экономика солнечной станции на 25 лет: деградация 0,5%/год, замена инвертора на 13-й год, LCOE. */
export function lifetime25y(
  s: SolarResult,
  a: A,
  opts: { degRate?: number; tariffGrowth?: number; invShare?: number } = {},
): Lifetime25y {
  const deg = opts.degRate ?? 0.005;
  const g = opts.tariffGrowth ?? 0.06;
  const inverterReplaceTg = Math.round(s.cost * (opts.invShare ?? 0.22));
  let totalKwh25 = 0;
  let totalFlat = 0;
  let totalIdx = 0;
  let cumFlat = -s.cost;
  const cashflowFlatByYear: number[] = [];
  for (let y = 0; y < 25; y++) {
    const kDeg = (1 - deg) ** y;
    const kwh = s.kwhYear * kDeg;
    const savFlat = s.savingsYear * kDeg;
    const savIdx = savFlat * (1 + g) ** y;
    totalKwh25 += kwh;
    totalFlat += savFlat;
    totalIdx += savIdx;
    cumFlat += savFlat - (y === 12 ? inverterReplaceTg : 0);
    cashflowFlatByYear.push(Math.round(cumFlat));
  }
  const totalCapex = s.cost + inverterReplaceTg;
  return {
    years: 25,
    degPctYear: +(deg * 100).toFixed(2),
    tariffGrowthPct: +(g * 100).toFixed(1),
    inverterReplaceTg,
    totalKwh25: Math.round(totalKwh25),
    lcoeTg: totalKwh25 > 0 ? +(totalCapex / totalKwh25).toFixed(2) : 0,
    netProfitFlatTg: Math.round(totalFlat - totalCapex),
    netProfitIndexedTg: Math.round(totalIdx - totalCapex),
    co2Total25Tons: +((totalKwh25 * a.gridCo2) / 1000).toFixed(1),
    cashflowFlatByYear,
    estimate: true,
  };
}

export interface EcoEquiv {
  coalTonsEq: number; // эквивалент несожжённого угля по выбросам CO₂ (IPCC: 1,75 т CO₂/т)
  coalBags50kg: number; // мешков угля по 50 кг
  treesYear: number; // взрослых деревьев за год (≈22 кг CO₂/дерево·год, EPA — оценка)
  carKm: number; // км пробега бензинового авто (≈190 г CO₂/км, IEA — оценка)
  pm25KgAvoided: number; // кг мелкой пыли и сажи PM2.5 меньше за зиму при отказе от угля (≈8,5 кг/т, EMEP — оценка)
  estimate: true;
}

/** Перевод тонн CO₂ и сэкономленного угля в понятные бытовые эквиваленты. */
export function ecoEquivalents(co2Tons: number, coalAvoidedTons = 0, coalCo2 = 1.75): EcoEquiv {
  const c = Math.max(0, co2Tons);
  const coalEq = coalCo2 > 0 ? c / coalCo2 : 0;
  return {
    coalTonsEq: +coalEq.toFixed(1),
    coalBags50kg: Math.round((coalEq * 1000) / 50),
    treesYear: Math.round((c * 1000) / 22),
    carKm: Math.round((c * 1000) / 0.19),
    pm25KgAvoided: +(Math.max(0, coalAvoidedTons) * 8.5).toFixed(1),
    estimate: true,
  };
}

export interface PilotSimResult {
  n: number;
  kwp: number;
  mwhYear: number;
  totalCapexMlnTg: number;
  akimatSubsidyMlnTg: number;
  residentShareMlnTg: number;
  co2TonsYear: number;
  coalHouses: number;
  coalAvoidedTonsYear: number;
  pm25TonsYear: number;
  subsidyPct: number;
  estimate: true;
}

/** Симулятор пилотной программы для Акимата: топ-N крыш района/города при софинансировании subsidyPct%. */
export function akimatPilotSim(
  houses: { kwp: number; kwh: number; coal?: boolean }[],
  targetCount: number,
  a: A,
  subsidyPct = 30,
): PilotSimResult {
  const pct = Math.max(0, Math.min(100, subsidyPct));
  const sorted = [...houses].sort((x, y) => y.kwh - x.kwh);
  const pick = sorted.slice(0, Math.max(0, Math.min(sorted.length, Math.round(targetCount))));
  const kwp = pick.reduce((s, h) => s + h.kwp, 0);
  const kwh = pick.reduce((s, h) => s + h.kwh, 0);
  const coalHouses = pick.filter((h) => h.coal).length;
  const totalTg = kwp * (a.pricePerKw || 380_000);
  const subTg = totalTg * (pct / 100);
  const coalAvoided = coalHouses * (a.coalTons || 7) * (a.insulSave || 0.25);
  return {
    n: pick.length,
    kwp: +kwp.toFixed(1),
    mwhYear: +(kwh / 1000).toFixed(1),
    totalCapexMlnTg: +(totalTg / 1e6).toFixed(1),
    akimatSubsidyMlnTg: +(subTg / 1e6).toFixed(1),
    residentShareMlnTg: +((totalTg - subTg) / 1e6).toFixed(1),
    co2TonsYear: Math.round((kwh * (a.gridCo2 || 0.805)) / 1000),
    coalHouses,
    coalAvoidedTonsYear: Math.round(coalAvoided),
    pm25TonsYear: +((coalAvoided * 8.5) / 1000).toFixed(2),
    subsidyPct: pct,
    estimate: true,
  };
}
