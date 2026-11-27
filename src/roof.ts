// v4.1: 3D-модель крыши выбранного дома для MapLibre fill-extrusion (без three.js).
// Скатная крыша (двускатная или вальмовая) собирается из узких «ступенек», высота каждой — по уклону.
// Конёк идёт вдоль той же оси, что и раскладка панелей, поэтому наклон и азимут для PVGIS совпадают с моделью:
// наклон панелей = уклон крыши (30°), азимут = направление ската, на котором лежат панели.
import { intersection } from 'polyclip-ts';
import { toLocal, toLngLat, type LngLat } from './layout';

type P = [number, number];
const rot = (p: P, a: number): P => { const c = Math.cos(a), s = Math.sin(a); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c]; };
export interface Piece { ring: LngLat[]; b: number; h: number; sh?: number; i?: number }
export interface RoofModel { kind: 'flat' | 'gable' | 'hip'; ridgeH: number; eaveH: number; roof: Piece[]; panels: Piece[] }

function insideP(pt: P, poly: P[]) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c; } return c; }

/**
 * ring — контур дома; eaveH — высота стен (карниза), м; flat — плоская крыша (панели на стойках);
 * angleDeg — угол оси конька/рядов панелей (как у layoutBest), aspectDeg — азимут панелей от юга (PVGIS);
 * panels — кольца панелей (lng/lat), shaded — индексы панелей в тени.
 */
export function roofModel(ring: LngLat[], eaveH: number, flat: boolean, angleDeg: number, aspectDeg: number, panels: LngLat[][] = [], pitchDeg = 30, panelLen = 2.28, shaded: Set<number> = new Set()): RoofModel {
  const o = ring[0]; const a = (angleDeg * Math.PI) / 180;
  const loc = toLocal(ring, o).map((p) => rot(p as P, -a));
  const us = loc.map((p) => p[0]), vs = loc.map((p) => p[1]);
  const uMin = Math.min(...us), uMax = Math.max(...us), vMin = Math.min(...vs), vMax = Math.max(...vs);
  const W = vMax - vMin, L = uMax - uMin, vMid = (vMin + vMax) / 2;
  const tg = Math.tan((pitchDeg * Math.PI) / 180);
  const back = (p: P): LngLat => toLngLat(rot(p, a), o);
  // скат, на котором лежат панели: направление «вниз по скату» (лицом к солнцу) в системе конька
  const az = ((180 + aspectDeg) * Math.PI) / 180; const face = rot([Math.sin(az), Math.cos(az)], -a);
  const faceDown = face[1] < 0;
  const kind: RoofModel['kind'] = flat ? 'flat' : L / Math.max(W, 0.1) < 1.6 ? 'hip' : 'gable';
  const hAt = (u: number, v: number) => {
    if (kind === 'flat') return eaveH;
    let d = W / 2 - Math.abs(v - vMid); if (kind === 'hip') d = Math.min(d, u - uMin, uMax - u);
    return eaveH + Math.max(0, d) * tg;
  };
  const roof: Piece[] = [];
  if (kind !== 'flat') {
    const step = Math.max(0.35, Math.min(0.8, W / 16));
    const nu = kind === 'hip' ? Math.ceil(L / step) : 1, nv = Math.ceil(W / step);
    const du = kind === 'hip' ? L / nu : L, dv = W / nv;
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const u0 = uMin + i * du, v0 = vMin + j * dv; const rect: P[] = [[u0, v0], [u0 + du, v0], [u0 + du, v0 + dv], [u0, v0 + dv]];
      const h = hAt(u0 + du / 2, v0 + dv / 2);
      const full = rect.every((p) => insideP(p, loc)) && !loc.some((p) => p[0] > u0 && p[0] < u0 + du && p[1] > v0 && p[1] < v0 + dv);
      const polys: P[][] = full ? [rect] : (() => { try { return (intersection([[...loc, loc[0]]] as any, [[...rect, rect[0]]] as any) as any).map((pl: any) => pl[0].slice(0, -1)); } catch { return []; } })();
      for (const pl of polys) if (pl.length >= 3) roof.push({ ring: pl.map(back), b: eaveH, h });
    }
  }
  // панели: режем на полоски поперёк ската, каждая лежит на своей высоте (скат) или на стойке 30° (плоская крыша)
  const out: Piece[] = [];
  panels.forEach((pr, idx) => {
    const pl = toLocal(pr.slice(0, 4), o).map((p) => rot(p as P, -a));
    const pu = pl.map((p) => p[0]), pv = pl.map((p) => p[1]);
    const a0 = Math.min(...pu), a1 = Math.max(...pu), b0 = Math.min(...pv), b1 = Math.max(...pv);
    const k = Math.max(2, Math.ceil((b1 - b0) / 0.3));
    for (let s = 0; s < k; s++) {
      const s0 = b0 + ((b1 - b0) * s) / k, s1 = b0 + ((b1 - b0) * (s + 1)) / k, sm = (s0 + s1) / 2;
      let base: number;
      if (kind === 'flat') { const t = faceDown ? (sm - b0) / (b1 - b0) : (b1 - sm) / (b1 - b0); base = eaveH + 0.2 + t * panelLen * 0.5; } // низ к солнцу, верх выше на L·sin30°
      else base = hAt((a0 + a1) / 2, sm) + 0.06;
      out.push({ ring: [[a0, s0], [a1, s0], [a1, s1], [a0, s1]].map((p) => back(p as P)), b: base, h: base + 0.07, sh: shaded.has(idx) ? 1 : 0, i: idx });
    }
  });
  return { kind, eaveH, ridgeH: kind === 'flat' ? eaveH : eaveH + (kind === 'hip' ? Math.min(W / 2, L / 2) : W / 2) * tg, roof, panels: out };
}
