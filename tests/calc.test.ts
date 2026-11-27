import { describe, it, expect } from 'vitest';
import { solar, insulation, heatPump, rainwater, buildingPotential, GJ_TO_KWH } from '../src/calc';
import { defaultAssumptions, toMap } from '../src/config';
import { layoutPanels, polygonAreaM2, toLngLat, type LngLat } from '../src/layout';
import fb from '../src/pvgis-fallback.json';

const a = toMap(defaultAssumptions('astana'));
const y30 = (fb as any).data.astana.byAngle['30'];

describe('solar', () => {
  it('выработка = кВт × удельная выработка PVGIS', () => {
    const r = solar(10, y30, a); // 10 × 550 Вт = 5,5 кВт
    expect(r.kwp).toBeCloseTo(5.5, 6);
    expect(r.kwhYear).toBeCloseTo(5.5 * y30.E_y, 6);
  });
  it('сумма месяцев PVGIS ≈ годовая', () => {
    const s = y30.E_m.reduce((x: number, y: number) => x + y, 0);
    expect(Math.abs(s - y30.E_y) / y30.E_y).toBeLessThan(0.01);
  });
  it('своё потребление не больше потребления, излишки = остаток', () => {
    const r = solar(10, y30, { ...a, monthlyUse: 300 });
    expect(r.selfUsedKwh).toBeLessThanOrEqual(3600);
    expect(r.selfUsedKwh + r.surplusKwh).toBeCloseTo(r.kwhYear, 6);
    expect(r.savingsYear).toBeCloseTo(r.selfUsedKwh * a.tariff + r.surplusKwh * a.buyback, 6);
  });
  it('окупаемость = стоимость / экономия; CO₂ = кВт·ч × фактор', () => {
    const r = solar(9, y30, a);
    expect(r.cost).toBeCloseTo(r.kwp * a.pricePerKw, 6);
    expect(r.paybackYears).toBeCloseTo(r.cost / r.savingsYear, 6);
    expect(r.co2Tons).toBeCloseTo(r.kwhYear * 0.805 / 1000, 6);
  });
  it('ограничение 200 кВт по закону', () => {
    const r = solar(1000, y30, a);
    expect(r.kwp).toBe(200);
    expect(r.cappedByLaw).toBe(true);
  });
  it('0 панелей → не окупается', () => {
    expect(solar(0, y30, a).paybackYears).toBe(Infinity);
  });
});

describe('другие меры', () => {
  it('утепление: уголь × доля × цена', () => {
    const r = insulation(a);
    expect(r.saveTg).toBeCloseTo(7 * 0.25 * 24000, 6);
    expect(r.co2Tons).toBeCloseTo(7 * 0.25 * 1.75, 6);
  });
  it('тепловой насос: тепло/COP, сравнение с углём', () => {
    const r = heatPump(a);
    expect(r.heatKwh).toBeCloseTo(7 * 18.5 * 0.6 * GJ_TO_KWH, 3);
    expect(r.elecKwh).toBeCloseTo(r.heatKwh / 2.5, 6);
    expect(r.saveTg).toBeCloseTo(7 * 24000 - r.elecKwh * a.tariff, 3);
  });
  it('дождевая вода: 100 м² × 406 мм × 0,8 = 32,48 м³', () => {
    expect(rainwater(100, 406, a).m3).toBeCloseTo(32.48, 6);
  });
  it('потенциал здания не больше 200 кВт', () => {
    expect(buildingPotential(1e6, 1300, a).kwp).toBe(200);
  });
});

describe('геометрия', () => {
  const o: LngLat = [71.44, 51.17];
  const rect = (w: number, h: number): LngLat[] => [[0, 0], [w, 0], [w, h], [0, h]].map((p) => toLngLat(p as [number, number], o));
  it('площадь прямоугольника 10×12 м', () => {
    expect(polygonAreaM2(rect(10, 12))).toBeCloseTo(120, 0);
  });
  it('раскладка: все панели внутри, число предсказуемо', () => {
    const opts = { panelLen: 2.28, panelWid: 1.13, setback: 0.6, rowPitch: 1.7, flat: false };
    const p = layoutPanels(rect(10, 12), opts);
    // по X: (10 - 1.2) / 1.15 → 7 колонок; по Y: (12 - 1.2) / 2.30 → 4 ряда (последний ряд влезает: 0.6+3*2.30+2.28=9.78 ≤ 11.4)
    expect(p.length).toBe(28);
    const flat = layoutPanels(rect(10, 12), { ...opts, flat: true });
    expect(flat.length).toBeLessThan(p.length);
  });
  it('крыша меньше панели → 0 панелей', () => {
    expect(layoutPanels(rect(2, 2), { panelLen: 2.28, panelWid: 1.13, setback: 0.6, rowPitch: 1.7, flat: false }).length).toBe(0);
  });
});
