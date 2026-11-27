// v4.1: выбор здания по клику — «луч из камеры» через 3D-призмы зданий.
// Причина старого бага: при наклоне карты (3D) e.lngLat — точка на ЗЕМЛЕ за крышей, а не под ней.
// Для OSM-здания, которое в тайле склеено в MultiPolygon, точка-в-полигоне не находила кольцо,
// и брался polys[0] — первый дом мультиполигона (сосед). Теперь идём по лучу сверху вниз и берём
// первую призму, в которую он входит (как видит глаз).
import { union } from 'polyclip-ts';
import type { LngLat } from './layout';

export interface Cand { ring: LngLat[]; h: number; base: number; src: 'ms' | 'osm'; id: string | number | undefined; props?: any }

const R = 6378137, D = Math.PI / 180;
/** Точка внутри кольца (кольцо без замыкающей точки или с ней — неважно). */
export function pip(p: LngLat, ring: LngLat[]): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
/**
 * Луч от камеры к точке на земле. ground — точка клика на земле, cam — проекция камеры на землю,
 * camH — высота камеры над землёй, м. Возвращает индекс первого здания на луче (или -1).
 */
export function rayPick(cands: Cand[], ground: LngLat, cam: LngLat, camH: number, step = 0.25): number {
  if (!cands.length) return -1;
  const maxH = Math.max(...cands.map((c) => c.h));
  const k = Math.cos(ground[1] * D);
  const dx = (cam[0] - ground[0]), dy = (cam[1] - ground[1]);
  const H = Math.max(camH, maxH + 1);
  for (let z = maxH; z >= 0; z -= step) {
    const t = z / H; const p: LngLat = [ground[0] + dx * t, ground[1] + dy * t];
    let best = -1;
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i]; if (z > c.h + 1e-6 || z < c.base - 1e-6) continue;
      if (pip(p, c.ring) && (best < 0 || c.h > cands[best].h)) best = i;
    }
    if (best >= 0) return best;
  }
  void k; void R;
  return -1;
}
/** Кольца геометрии GeoJSON (внешние) без замыкающей точки. */
export function ringsOf(g: any): LngLat[][] {
  const polys: LngLat[][][] = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : [];
  return polys.map((pl) => { const r = pl[0] as LngLat[]; return r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.slice(0, -1) : r; }).filter((r) => r.length >= 3);
}
/** Склеивает куски одного здания, разрезанные границей тайла; возвращает кольцо, в котором лежит точка p. */
export function healRing(parts: LngLat[][], p: LngLat): LngLat[] | null {
  if (!parts.length) return null;
  if (parts.length === 1) return parts[0];
  try {
    const close = (r: LngLat[]) => [...r, r[0]].map(([x, y]) => [x, y] as [number, number]);
    const u = union([close(parts[0])] as any, ...parts.slice(1).map((r) => [close(r)] as any)) as unknown as [number, number][][][];
    for (const poly of u) { const r = poly[0].slice(0, -1) as LngLat[]; if (pip(p, r)) return r; }
  } catch { /* при ошибке — исходный кусок */ }
  return parts.find((r) => pip(p, r)) ?? parts[0];
}
/** Центр масс многоугольника (для точки «внутри»). */
export function areaCentroid(r: LngLat[]): LngLat {
  let a = 0, cx = 0, cy = 0; const o = r[0];
  for (let i = 0; i < r.length; i++) { const [x1, y1] = [r[i][0] - o[0], r[i][1] - o[1]], [x2, y2] = [r[(i + 1) % r.length][0] - o[0], r[(i + 1) % r.length][1] - o[1]]; const f = x1 * y2 - x2 * y1; a += f; cx += (x1 + x2) * f; cy += (y1 + y2) * f; }
  if (Math.abs(a) < 1e-14) return [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
  return [o[0] + cx / (3 * a), o[1] + cy / (3 * a)];
}
