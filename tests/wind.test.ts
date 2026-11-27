import { describe, it, expect } from 'vitest';
import { gamma, weibullFit, weibullMean, weibullPdf, hubFactor, alphaEq, power, TURBINES, aep, summarize, prevailing, inWake, siteCheck, verdict, type WindSummary } from '../src/wind/model';
import fb from '../src/wind/fallback.json';

describe('ветер: Вейбулл', () => {
  it('Γ(n) = (n−1)!, Γ(0,5) = √π', () => { expect(gamma(5)).toBeCloseTo(24, 6); expect(gamma(0.5)).toBeCloseTo(Math.sqrt(Math.PI), 6); });
  it('подгонка по выборке Рэлея (k=2, c=6) возвращает k≈2, c≈6', () => {
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const v = Array.from({ length: 20000 }, () => 6 * Math.sqrt(-Math.log(1 - rnd()))); const w = weibullFit(v);
    expect(w.k).toBeGreaterThan(1.9); expect(w.k).toBeLessThan(2.1); expect(w.c).toBeGreaterThan(5.8); expect(w.c).toBeLessThan(6.2);
    expect(weibullMean(w.k, w.c)).toBeCloseTo(w.mean, 1);
  });
  it('плотность интегрируется в 1', () => { let s = 0; for (let v = 0.005; v < 40; v += 0.01) s += weibullPdf(v, 2.1, 5.5) * 0.01; expect(s).toBeCloseTo(1, 2); });
});
describe('ветер: сдвиг по высоте', () => {
  it('над частной застройкой на 12 м ветер слабее, чем на 10 м в поле (≈0,78); выше — растёт', () => {
    expect(hubFactor(12)).toBeGreaterThan(0.7); expect(hubFactor(12)).toBeLessThan(0.85);
    expect(hubFactor(20)).toBeGreaterThan(hubFactor(12)); expect(hubFactor(60)).toBeCloseTo(Math.log(60 / 0.03) / Math.log(10 / 0.03), 6);
  });
  it('застройка «съедает» ветер: на 25 м меньше, чем в поле по степенному закону α=0,14', () => { expect(hubFactor(25)).toBeLessThan((25 / 10) ** 0.14); expect(alphaEq(25)).toBeLessThan(0.14); });
});
describe('ветер: кривая мощности и выработка', () => {
  const t = TURBINES[1];
  it('кривая: 0 до старта, номинал на 11–25 м/с, 0 после отключения, монотонна, не выше предела Бетца', () => {
    expect(power(t, 2.9)).toBe(0); expect(power(t, 12)).toBe(3000); expect(power(t, 26)).toBe(0);
    for (let v = 3; v < 11; v += 0.5) { expect(power(t, v + 0.5)).toBeGreaterThanOrEqual(power(t, v)); expect(power(t, v)).toBeLessThanOrEqual(0.5 * 1.225 * Math.PI * 2.25 ** 2 * v ** 3 * 0.593); }
  });
  it('постоянный ветер 8 м/с весь год: AEP = P(8·f)·8760', () => {
    const hist = Array.from({ length: 12 }, () => new Array(30).fill(0)); hist[0][7] = 8760; const s = { hist } as WindSummary;
    const r = aep(t, s, 10, 1); expect(r.kwh).toBeCloseTo((power(t, 7.5 * hubFactor(10)) * 8760) / 1000, 3);
  });
  it('фолбэк Астаны: средний ветер 10 м 3–5 м/с, бытовая 3 кВт на 12 м даёт CF < 15 % (честно: в городе мало)', () => {
    const s = (fb as any).data.astana as WindSummary; expect(s.mean10).toBeGreaterThan(3); expect(s.mean10).toBeLessThan(5);
    const r = aep(t, s, 12); expect(r.cf).toBeLessThan(0.15); expect(r.kwh).toBeGreaterThan(0);
    expect(s.hist.flat().reduce((a, b) => a + b, 0)).toBe(8760);
  });
  it('сводка по рядам: роза, месяцы, преобладающее направление', () => {
    const time = Array.from({ length: 48 }, (_, i) => `2025-01-0${1 + Math.floor(i / 24)}T${String(i % 24).padStart(2, '0')}:00`);
    const s = summarize({ time, s10: time.map(() => 5), d10: time.map(() => 225), s100: time.map(() => 8) }, { lat: 0, lon: 0, year: 2025, live: true });
    expect(s.rose[10].f).toBeCloseTo(1, 6); expect(prevailing(s)).toBe(225); expect(s.monthMean10[0]).toBe(5);
  });
});
describe('ветер: площадка', () => {
  const o = { x: 0, y: 0, h: 6, r: 5 };
  it('ветровая тень: с юго-запада (225°) тень на северо-восток до 20·H', () => {
    expect(inWake(30, 30, o, 225)).toBeGreaterThan(0); expect(inWake(-30, -30, o, 225)).toBe(0); expect(inWake(100, 100, o, 225)).toBe(0);
  });
  it('правило «на 9 м выше препятствий в радиусе 150 м»', () => {
    const r = siteCheck(50, 0, [o, { x: 250, y: 0, h: 30, r: 10 }], 225, 12); expect(r.maxH).toBe(6); expect(r.needHub).toBe(15); expect(r.ok).toBe(false);
    expect(siteCheck(50, 0, [o], 225, 16).ok).toBe(true);
  });
  it('вердикт честный: низкий CF → «невыгодно»', () => { expect(verdict(0.05, 40, true).tone).toBe('bad'); expect(verdict(0.25, 7, true).tone).toBe('ok'); });
});
