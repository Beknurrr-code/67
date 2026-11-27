import { describe, it, expect } from 'vitest';
import { rayPick, healRing, ringsOf, pip, areaCentroid, type Cand } from '../src/pick';
import type { LngLat } from '../src/layout';

// два дома 10×10 м рядом по оси «север–юг»; камера южнее и высоко — вид с наклоном на север
const m = 1 / 111000; const lon = 71.44, lat = 51.17; const k = 1 / Math.cos((lat * Math.PI) / 180);
const sq = (x0: number, y0: number, s = 10): LngLat[] => [[lon + x0 * m * k, lat + y0 * m], [lon + (x0 + s) * m * k, lat + y0 * m], [lon + (x0 + s) * m * k, lat + (y0 + s) * m], [lon + x0 * m * k, lat + (y0 + s) * m]];
const A: Cand = { ring: sq(0, 0), h: 6, base: 0, src: 'osm', id: 'A' };   // южный (ближе к камере)
const B: Cand = { ring: sq(0, 14), h: 6, base: 0, src: 'osm', id: 'B' };  // северный
const at = (x: number, y: number): LngLat => [lon + x * m * k, lat + y * m];

describe('выбор здания лучом из камеры (v4.1)', () => {
  it('в 2D (камера сверху) — здание, в котором точка', () => {
    expect(rayPick([A, B], at(5, 5), at(5, 5), 500)).toBe(0);
    expect(rayPick([A, B], at(5, 19), at(5, 19), 500)).toBe(1);
  });
  it('в 3D: клик по крыше южного дома даёт точку на земле ЗА ним (в северном) — но выбирается южный', () => {
    // камера в 100 м южнее, на высоте 60 м; луч касается крыши A (y≈8, z=6) и падает на землю на y≈18 (внутри B)
    const cam = at(5, -100), ground = at(5, 18);
    expect(pip(ground, B.ring)).toBe(true); // старый алгоритм (точка на земле) выбрал бы B
    expect(rayPick([B, A], ground, cam, 60)).toBe(1); // A — первое на луче
  });
  it('низкий дом за высоким не выбирается, если луч упирается в стену высокого', () => {
    const tall: Cand = { ...A, h: 30, id: 'T' };
    expect(rayPick([B, tall], at(5, 19), at(5, -100), 60)).toBe(1);
  });
  it('мимо всех зданий — -1', () => { expect(rayPick([A, B], at(40, 40), at(40, 40), 500)).toBe(-1); });
  it('ringsOf снимает замыкающую точку и разбирает MultiPolygon', () => {
    const r = [...sq(0, 0), sq(0, 0)[0]];
    expect(ringsOf({ type: 'MultiPolygon', coordinates: [[r], [r]] })).toHaveLength(2);
    expect(ringsOf({ type: 'Polygon', coordinates: [r] })[0]).toHaveLength(4);
  });
  it('healRing склеивает дом, разрезанный границей тайла', () => {
    const left = sq(0, 0, 10).map((p, i) => (i === 1 || i === 2 ? [lon + 5 * m * k, p[1]] : p)) as LngLat[];
    const right = sq(0, 0, 10).map((p, i) => (i === 0 || i === 3 ? [lon + 5 * m * k, p[1]] : p)) as LngLat[];
    const healed = healRing([left, right], at(2, 5))!;
    const c = areaCentroid(healed);
    expect(Math.abs((c[0] - lon) / (m * k) - 5)).toBeLessThan(0.1);
    expect(pip(at(8, 5), healed) && pip(at(2, 5), healed)).toBe(true);
  });
});
