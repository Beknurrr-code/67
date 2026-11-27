import { describe, it, expect } from 'vitest';
import { measureStats, distM } from '../src/geo';

describe('линейка', () => {
  it('расстояние по гаверсинусу', () => {
    expect(distM([71.44, 51.17], [71.44, 51.18])).toBeCloseTo(1111.95, 0); // 0,01° широты ≈ 1112 м
    expect(measureStats([[71.44, 51.17]]).dist).toBe(0);
  });
  it('площадь и периметр квадрата ~100×100 м', () => {
    const dLat = 100 / 111195, dLon = 100 / (111195 * Math.cos((51.17 * Math.PI) / 180));
    const m = measureStats([[71.44, 51.17], [71.44 + dLon, 51.17], [71.44 + dLon, 51.17 + dLat], [71.44, 51.17 + dLat]]);
    expect(m.area).toBeGreaterThan(9900); expect(m.area).toBeLessThan(10100);
    expect(m.perim).toBeGreaterThan(398); expect(m.perim).toBeLessThan(402);
  });
});
