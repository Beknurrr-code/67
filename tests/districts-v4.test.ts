// v4: районы и города. Индекс src/districts-index.json (карточки выбора района) считается ТЕМИ ЖЕ функциями, что экран акимата.
// Обновить индекс: UPDATE_INDEX=1 npx vitest run tests/districts-v4.test.ts
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { polygonAreaM2, type LngLat } from '../src/layout';
import { buildingPotential } from '../src/calc';
import { DISTRICTS, CITIES, CITY_IDS, defaultAssumptions, toMap, gasPrice, FOOTPRINTS, type CityId } from '../src/config';
import { cachedYield } from '../src/pvgis';
import fallback from '../src/pvgis-fallback.json';

function stats(city: CityId, file: string) {
  const fc = JSON.parse(fs.readFileSync('public' + file, 'utf8')); const a = toMap(defaultAssumptions(city)); const y1 = cachedYield(city, 30, 0).E_y;
  let n = 0, kwp = 0, kwh = 0;
  for (const f of fc.features) { const ar = polygonAreaM2(f.geometry.coordinates[0].slice(0, -1) as LngLat[]); if (ar < 40 || ar > 300) continue; const p = buildingPotential(ar, y1, a); n++; kwp += p.kwp; kwh += p.kwh; }
  return { total: fc.features.length, n, mw: Math.round(kwp / 100) / 10, gwh: Math.round(kwh / 1e5) / 10, co2: Math.round((kwh * a.gridCo2) / 1000), kb: Math.round(fs.statSync('public' + file).size / 1024) };
}
const computed = Object.fromEntries(CITY_IDS.flatMap((c) => DISTRICTS[c].map((d) => [`${c}/${d.id}`, stats(c, d.file)])));
if (process.env.UPDATE_INDEX) fs.writeFileSync('src/districts-index.json', JSON.stringify(computed, null, 1) + '\n');

describe('v4: города и районы', () => {
  it('у каждого города: таблица PVGIS, тариф с источником, осадки, газ', () => {
    for (const c of CITY_IDS) {
      expect((fallback as any).data[c].byAngle['30'].E_y).toBeGreaterThan(900);
      const t = defaultAssumptions(c).find((x) => x.key === 'tariff')!; expect(t.value).toBeGreaterThan(15); expect(t.source.url).toMatch(/^https:/);
      expect(CITIES[c].precipMm).toBeGreaterThan(200); expect(gasPrice(c).price).toBeGreaterThan(0);
      expect(DISTRICTS[c].length).toBeGreaterThan(0); expect(FOOTPRINTS[c].url).toBe(DISTRICTS[c][0].file);
    }
  });
  it('индекс районов совпадает с расчётом экрана акимата', () => {
    const idx = JSON.parse(fs.readFileSync('src/districts-index.json', 'utf8'));
    expect(idx).toEqual(computed);
  });
  it('Кенесары и север Алматы — цифры слайдов не изменились', () => {
    expect(computed['astana/kenesary']).toMatchObject({ n: 1158, mw: 15.9, gwh: 20.6, co2: 16619 });
    expect(computed['almaty/north']).toMatchObject({ n: 4940, mw: 56.9 });
  });
  it('новые вырезки: дубли и улицы посчитаны, координаты округлены, id по порядку, частный сектор', () => {
    for (const c of CITY_IDS) for (const d of DISTRICTS[c]) {
      if (!d.file.startsWith('/data/d/')) continue;
      const fc = JSON.parse(fs.readFileSync('public' + d.file, 'utf8'));
      expect(fc.kun_shatyr_dedup?.total).toBe(fc.features.length);
      fc.features.forEach((f: any, i: number) => expect(f.properties.id).toBe(i));
      const p = fc.features[0].geometry.coordinates[0][0]; expect(String(p[0]).split('.')[1].length).toBeLessThanOrEqual(6);
      const areas = fc.features.map((f: any) => polygonAreaM2(f.geometry.coordinates[0].slice(0, -1))).sort((a: number, b: number) => a - b);
      expect(areas[Math.floor(areas.length / 2)]).toBeLessThan(150); // медиана контура — как у частного дома
    }
  });
});
