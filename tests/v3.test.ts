import { describe, it, expect } from 'vitest';
import { variants, solar } from '../src/calc';
import { defaultAssumptions, toMap } from '../src/config';
import { layoutBest, layoutRotated, longestEdgeAngle, orientationFactor, toLngLat, layoutPanels, type LngLat } from '../src/layout';
import { shadowLength, shadowPolygon, lightFromSun, sunAt } from '../src/sun';
import { encodeShare, decodeShare } from '../src/share';
import fb from '../src/pvgis-fallback.json';

const a = toMap(defaultAssumptions('astana'));
const y = (fb as any).data.astana.byAngle['30'];
const o: LngLat = [71.44, 51.17];
const poly = (pts: [number, number][]) => pts.map((p) => toLngLat(p, o));
const rect = (w: number, h: number, deg = 0) => { const r = (deg * Math.PI) / 180; return poly([[0, 0], [w, 0], [w, h], [0, h]].map(([x, yy]) => [x * Math.cos(r) - yy * Math.sin(r), x * Math.sin(r) + yy * Math.cos(r)] as [number, number])); };
const opts = { panelLen: 2.28, panelWid: 1.13, setback: 0.6, rowPitch: 1.7, flat: false };

describe('варианты станции', () => {
  const v = variants(40, y, { ...a, monthlyUse: 300 });
  it('эконом ≤ оптимум ≤ максимум', () => { expect(v[0].r.panels).toBeLessThanOrEqual(v[1].r.panels); expect(v[1].r.panels).toBeLessThanOrEqual(v[2].r.panels); expect(v[2].r.panels).toBe(40); });
  it('оптимум покрывает годовое потребление', () => { expect(v[1].r.kwhYear).toBeGreaterThanOrEqual(3600); expect(v[1].r.kwhYear - (v[1].r.panels > 1 ? solar(v[1].r.panels - 1, y, a).kwhYear : 0)).toBeGreaterThan(0); });
  it('эконом окупается не дольше максимума', () => { expect(v[0].r.paybackYears).toBeLessThanOrEqual(v[2].r.paybackYears + 1e-9); });
  it('ориентационный множитель уменьшает выработку', () => { const w = variants(40, y, a, 0.9); expect(w[2].r.kwhYear).toBeCloseTo(v[2].r.kwhYear * 0.9, 6); });
  it('нет места — нет вариантов', () => { expect(variants(0, y, a)).toEqual([]); });
});

describe('раскладка вдоль длинной стороны', () => {
  it('угол длинной стороны прямоугольника, повёрнутого на 30°', () => { expect((longestEdgeAngle(rect(14, 8, 30)) * 180) / Math.PI).toBeCloseTo(30, 0); });
  it('повёрнутый дом вмещает столько же, сколько неповёрнутый', () => {
    const base = layoutPanels(rect(14, 8), opts).length;
    const best = layoutBest(rect(14, 8, 30), opts);
    expect(best.mode).toBe('long-side');
    expect(best.rings.length).toBe(base);
    expect(Math.abs(best.aspectDeg)).toBe(30);
  });
  it('дом, вытянутый с севера на юг (75°), — сетка на юг, азимут 0', () => {
    const best = layoutBest(rect(16, 9, 75), { ...opts, flat: true });
    expect(best.mode).toBe('south-grid'); expect(best.aspectDeg).toBe(0); expect(best.rings.length).toBeGreaterThan(0);
  });
  it('скатная крыша: только половина, обращённая к югу', () => {
    const full = layoutRotated(rect(14, 8), opts, 0).rings.length; const half = layoutRotated(rect(14, 8), opts, 0, true).rings.length;
    expect(half).toBeGreaterThan(0); expect(half).toBeLessThan(full);
  });
  it('множитель ориентации совпадает с PVGIS (Астана, 30°) в пределах 1%', () => {
    expect(orientationFactor(0)).toBe(1);
    expect(Math.abs(orientationFactor(45) - 1201.33 / 1298.72)).toBeLessThan(0.01);
    expect(Math.abs(orientationFactor(90) - 980.43 / 1298.72)).toBeLessThan(0.01);
  });
});

describe('солнце и тени', () => {
  it('в полдень 21 июня в Астане солнце на юге и высоко', () => { const s = sunAt(new Date('2026-06-21T07:00:00Z'), 51.17, 71.44); expect(Math.abs(s.azimuth - 180)).toBeLessThan(15); expect(s.altitude).toBeGreaterThan(55); });
  it('зимой в полдень солнце низко (<20°)', () => { expect(sunAt(new Date('2026-12-21T07:00:00Z'), 51.17, 71.44).altitude).toBeLessThan(20); });
  it('длина тени: h=4 м, 45° → 4 м', () => { expect(shadowLength(4, 45)).toBeCloseTo(4, 6); });
  it('тень лежит с противоположной от солнца стороны', () => {
    const sh = shadowPolygon(rect(10, 10), 4, { azimuth: 180, altitude: 45 })!; // солнце на юге → тень на север
    const maxLat = Math.max(...sh.map((p) => p[1])); const roofMax = Math.max(...rect(10, 10).map((p) => p[1]));
    expect(maxLat).toBeGreaterThan(roofMax);
  });
  it('ночью тени нет, свет слабый', () => { expect(shadowPolygon(rect(10, 10), 4, { azimuth: 0, altitude: -5 })).toBeNull(); expect(lightFromSun({ azimuth: 0, altitude: -5 }).intensity).toBeLessThan(0.2); });
  it('позиция света = азимут солнца, полярный = 90 − высота', () => { const l = lightFromSun({ azimuth: 200, altitude: 30 }); expect(l.position[1]).toBe(200); expect(l.position[2]).toBe(60); });
});

describe('поделиться', () => {
  it('encode → decode сохраняет состояние', () => {
    const s = { c: 'astana' as const, r: rect(10, 12), h: 4, f: true, p: 9, k: true, u: 300 };
    const d = decodeShare(encodeShare(s))!;
    expect(d.p).toBe(9); expect(d.r.length).toBe(4); expect(d.r[1][0]).toBeCloseTo(s.r[1][0], 5);
  });
  it('мусор → null', () => { expect(decodeShare('!!!')).toBeNull(); });
});
