// Солнце и тени (v3). suncalc v2: азимут в градусах от севера по часовой, высота в градусах.
import * as SunCalc from 'suncalc';
import { toLocal, toLngLat, type LngLat } from './layout';

export interface SunPos { azimuth: number; altitude: number }
export function sunAt(date: Date, lat: number, lon: number): SunPos {
  const p = SunCalc.getPosition(date, lat, lon) as any;
  return { azimuth: p.azimuth, altitude: p.altitude };
}

/** Позиция источника света MapLibre ([r, азимут от севера, полярный угол от зенита]) и яркость. */
export function lightFromSun(s: SunPos): { position: [number, number, number]; intensity: number } {
  const alt = Math.max(0, s.altitude);
  return { position: [1.5, ((s.azimuth % 360) + 360) % 360, Math.min(89, 90 - alt)], intensity: s.altitude <= 0 ? 0.1 : 0.25 + 0.5 * Math.sin((alt * Math.PI) / 180) };
}

/** Длина тени (м) от высоты h при высоте солнца alt°. */
export const shadowLength = (h: number, alt: number) => (alt <= 0 ? Infinity : h / Math.tan((alt * Math.PI) / 180));

function hull(pts: [number, number][]): [number, number][] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [], up: [number, number][] = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

/** Тень здания на земле: выпуклая оболочка контура и контура, сдвинутого от солнца на длину тени (упрощение). */
export function shadowPolygon(ring: LngLat[], h: number, s: SunPos, maxLen = 120): LngLat[] | null {
  if (s.altitude <= 1 || ring.length < 3) return null;
  const L = Math.min(maxLen, shadowLength(h, s.altitude));
  const dir = ((s.azimuth + 180) * Math.PI) / 180; // тень — в сторону, противоположную солнцу
  const dx = L * Math.sin(dir), dy = L * Math.cos(dir);
  const o = ring[0]; const loc = toLocal(ring, o);
  const all = [...loc, ...loc.map(([x, y]) => [x + dx, y + dy] as [number, number])];
  const hl = hull(all).map((p) => toLngLat(p, o));
  return [...hl, hl[0]];
}

// ---------- v4.1: независимая проверка положения солнца (алгоритм NOAA) и тени на крыше ----------
/** Положение солнца по формулам NOAA (Spencer/«General Solar Position»): азимут от севера по часовой, высота, градусы. */
export function sunNoaa(date: Date, lat: number, lon: number): SunPos {
  const rad = Math.PI / 180;
  const start = Date.UTC(date.getUTCFullYear(), 0, 1);
  const doy = Math.floor((date.getTime() - start) / 86400e3) + 1;
  const hr = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  const g = (2 * Math.PI / 365) * (doy - 1 + (hr - 12) / 24);
  const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const tst = hr * 60 + eqt + 4 * lon; // истинное солнечное время, мин
  const ha = (tst / 4 - 180) * rad;
  const cz = Math.sin(lat * rad) * Math.sin(decl) + Math.cos(lat * rad) * Math.cos(decl) * Math.cos(ha);
  const zen = Math.acos(Math.max(-1, Math.min(1, cz)));
  let az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(lat * rad) - Math.tan(decl) * Math.cos(lat * rad)) / rad + 180;
  az = ((az % 360) + 360) % 360;
  return { azimuth: az, altitude: 90 - zen / rad };
}

/** Тень соседа на плоскость крыши высотой roofH: тень «надстройки» высотой (h − roofH). */
export function shadowOnPlane(ring: LngLat[], h: number, planeH: number, s: SunPos): LngLat[] | null {
  if (h <= planeH + 0.3) return null;
  return shadowPolygon(ring, h - planeH, s);
}

/** Насколько темнее сцена: 0 — день, до 0.55 — ночь; тёплый оттенок на закате. */
export function nightShade(altitude: number): { dark: number; warm: number } {
  const dark = altitude >= 8 ? 0 : altitude <= -8 ? 0.55 : 0.55 * (8 - altitude) / 16;
  const warm = altitude > 0 && altitude < 12 ? 0.18 * (1 - Math.abs(altitude - 4) / 8) : 0;
  return { dark, warm: Math.max(0, warm) };
}
