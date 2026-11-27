import { describe, it, expect } from 'vitest';
import { windCalc, wakeGeo, toM, toLL, roseSvg, distSvg, hybridSvg, windState } from '../src/wind/ui';
import fb from '../src/wind/fallback.json';
const sum = (fb as any).data.astana;
describe('ветер: экран', () => {
  it('метры ↔ градусы обратимы', () => { const o: [number, number] = [71.44, 51.17]; const p = toLL(o, 30, -40); const [x, y] = toM(o, p); expect(x).toBeCloseTo(30, 3); expect(y).toBeCloseTo(-40, 3); });
  it('мачта ниже «9 м над соседями» — вердикт не «окупится», выработка падает', () => {
    const st = { ...windState(), sum, mast: [71.44, 51.17] as [number, number], hub: 10 };
    const obs = [{ x: 20, y: 0, h: 8, r: 6 }];
    const low = windCalc(st, obs, 31.19)!; const high = windCalc({ ...st, hub: 18 }, obs, 31.19)!;
    expect(low.site.ok).toBe(false); expect(high.site.ok).toBe(true); expect(high.kwh).toBeGreaterThan(low.kwh);
    expect(low.v.tone).not.toBe('ok');
  });
  it('в Астане бытовой ветряк 3 кВт на 18 м честно невыгоден (окупаемость > 25 лет)', () => {
    const r = windCalc({ ...windState(), sum, mast: [71.44, 51.17], hub: 18 }, [], 31.19)!;
    expect(r.payback).toBeGreaterThan(25); expect(r.v.tone).toBe('bad'); expect(r.cf).toBeLessThan(0.15);
  });
  it('зоны тени: клин только для зданий выше половины мачты + кольцо 150 м', () => {
    const g = wakeGeo([71.44, 51.17], [{ x: 10, y: 10, h: 8, r: 5 }, { x: -10, y: 0, h: 3, r: 4 }], 270, 12);
    expect(g.features.filter((f: any) => f.geometry.type === 'Polygon').length).toBe(1);
    expect(g.features.some((f: any) => f.properties.ring150)).toBe(true);
  });
  it('графики рисуются', () => {
    expect(roseSvg(sum)).toContain('<svg'); expect(distSvg(sum, 18, 1, 't3')).toContain('path');
    expect(hybridSvg(new Array(12).fill(400), new Array(12).fill(50), 300)).toContain('rect');
  });
});
