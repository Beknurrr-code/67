import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { polygonAreaM2, type LngLat } from '../src/layout';
import { buildingPotential } from '../src/calc';
import { defaultAssumptions, toMap, EXAMPLE_HOUSE, slopeArea, type CityId } from '../src/config';
import { cachedYield } from '../src/pvgis';

const load = (c: CityId) => JSON.parse(fs.readFileSync(`public/data/${c}-footprints.geojson`, 'utf8'));
export function district(c: CityId, min = 40, max = 300) {
  const fc = load(c); const a = toMap(defaultAssumptions(c)); const y1 = cachedYield(c, 30, 0).E_y;
  let n = 0, kwp = 0, kwh = 0;
  for (const f of fc.features) { const ar = polygonAreaM2(f.geometry.coordinates[0].slice(0, -1) as LngLat[]); if (ar < min || ar > max) continue; const p = buildingPotential(ar, y1, a); n++; kwp += p.kwp; kwh += p.kwh; }
  return { n, kwp, kwh, co2: (kwh * a.gridCo2) / 1000 };
}
describe('детерминированные данные района', () => {
  it('дубли OSM и улицы посчитаны заранее', () => {
    for (const c of ['astana', 'almaty'] as CityId[]) { const fc = load(c); expect(fc.kun_shatyr_dedup?.dup).toBeGreaterThan(0); }
  });
  it('дом-пример существует, не дубль, контур Астаны ≈149 м²', () => {
    const f = load('astana').features.find((x: any) => x.properties.id === EXAMPLE_HOUSE.astana.id);
    expect(f.properties.dup).toBeUndefined();
    expect(polygonAreaM2(f.geometry.coordinates[0].slice(0, -1))).toBeCloseTo(149.26, 1);
  });
  it('цифры района Астаны (все контуры MS 40–300 м²) стабильны', () => {
    const d = district('astana');
    expect(d.n).toBe(1158); expect(d.kwp / 1000).toBeCloseTo(15.91, 2); expect(d.kwh / 1e6).toBeCloseTo(20.64, 2); expect(Math.round(d.co2)).toBe(16619);
  });
  it('цифры района Алматы', () => { const d = district('almaty'); expect(d.n).toBe(4940); expect(d.kwp / 1000).toBeCloseTo(56.88, 2); expect(Math.round(d.co2)).toBe(75249); });
  it('площадь скатов = план / cos 30°', () => { expect(slopeArea(100)).toBeCloseTo(115.47, 2); });
});
