import { describe, it, expect } from 'vitest';
import { sunAt, sunNoaa, shadowPolygon, shadowLength, shadowOnPlane, nightShade, lightFromSun } from '../src/sun';
import type { LngLat } from '../src/layout';

const at = (y: number, m: number, d: number, hLocal: number, mi = 0) => new Date(Date.UTC(y, m - 1, d, hLocal - 5, mi)); // UTC+5
const angDiff = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
const PTS: [string, number, number][] = [['Астана', 51.17, 71.44], ['Алматы', 43.24, 76.95], ['Шымкент', 42.32, 69.6], ['Усть-Каменогорск', 49.95, 82.6]];

describe('солнце: suncalc сверен с независимой формулой NOAA', () => {
  for (const [name, lat, lon] of PTS) for (const [m, d, h] of [[6, 21, 9], [6, 21, 13], [12, 21, 13], [3, 21, 17], [9, 21, 11]]) {
    it(`${name}, ${d}.${m} ${h}:00 (UTC+5)`, () => {
      const a = sunAt(at(2026, m, d, h), lat, lon), b = sunNoaa(at(2026, m, d, h), lat, lon);
      expect(Math.abs(a.altitude - b.altitude)).toBeLessThan(0.6);
      if (a.altitude > 2) expect(angDiff(a.azimuth, b.azimuth)).toBeLessThan(1.2);
    });
  }
  it('Астана, 21 июня, солнечный полдень ≈ 12:16 по UTC+5 (долгота 71,4°): солнце на юге, ≈62° (90 − 51,17 + 23,44)', () => {
    const p = sunAt(at(2026, 6, 21, 12, 16), 51.17, 71.44);
    expect(angDiff(p.azimuth, 180)).toBeLessThan(2.5);
    expect(Math.abs(p.altitude - 62.27)).toBeLessThan(0.6);
  });
  it('Астана, 21 декабря, полдень: ≈15° — длинные тени', () => {
    const p = sunAt(at(2026, 12, 21, 12, 14), 51.17, 71.44);
    expect(Math.abs(p.altitude - 15.4)).toBeLessThan(0.8);
  });
  it('утром солнце на востоке, вечером на западе', () => {
    expect(sunAt(at(2026, 6, 21, 8), 51.17, 71.44).azimuth).toBeLessThan(110);
    expect(sunAt(at(2026, 6, 21, 19), 51.17, 71.44).azimuth).toBeGreaterThan(250);
  });
});

describe('тени', () => {
  const lon = 71.44, lat = 51.17, m = 1 / 111000, k = 1 / Math.cos((lat * Math.PI) / 180);
  const sq = (s = 10): LngLat[] => [[lon, lat], [lon + s * m * k, lat], [lon + s * m * k, lat + s * m], [lon, lat + s * m]];
  const cy = (r: LngLat[]) => r.slice(0, -1).reduce((s, p) => s + p[1], 0) / (r.length - 1);
  const cx = (r: LngLat[]) => r.slice(0, -1).reduce((s, p) => s + p[0], 0) / (r.length - 1);
  it('в полдень тень падает на север', () => {
    const sp = sunAt(at(2026, 6, 21, 12, 16), lat, lon);
    const sh = shadowPolygon(sq(), 6, sp)!;
    expect(cy(sh)).toBeGreaterThan(lat + 5 * m); // центр тени севернее центра дома
    expect(Math.abs(cx(sh) - (lon + 5 * m * k)) / (m * k)).toBeLessThan(0.6); // почти без сдвига по долготе
  });
  it('утром тень на запад, вечером на восток', () => {
    expect(cx(shadowPolygon(sq(), 6, sunAt(at(2026, 6, 21, 8), lat, lon))!)).toBeLessThan(lon + 5 * m * k);
    expect(cx(shadowPolygon(sq(), 6, sunAt(at(2026, 6, 21, 19), lat, lon))!)).toBeGreaterThan(lon + 5 * m * k);
  });
  it('длина тени = h / tg(высоты): 6 м при 45° → 6 м, при 15° → ≈22,4 м', () => {
    expect(shadowLength(6, 45)).toBeCloseTo(6, 5);
    expect(shadowLength(6, 15)).toBeCloseTo(22.39, 1);
  });
  it('солнце ниже горизонта — тени нет; низкий сосед не затеняет крышу', () => {
    expect(shadowPolygon(sq(), 6, { azimuth: 0, altitude: -5 })).toBeNull();
    expect(shadowOnPlane(sq(), 4, 4.2, { azimuth: 180, altitude: 30 })).toBeNull();
    expect(shadowOnPlane(sq(), 12, 4, { azimuth: 180, altitude: 30 })).not.toBeNull();
  });
  it('ночью сцена темнее, днём — нет; свет MapLibre идёт с азимута солнца', () => {
    expect(nightShade(30).dark).toBe(0); expect(nightShade(-10).dark).toBeGreaterThan(0.5);
    expect(lightFromSun({ azimuth: 200, altitude: 40 }).position[1]).toBe(200);
  });
});
