// v5: модель «Моей крыши» без three.js — грани крыши, панели, границы/отступы, инсоляция с тенью соседей, оптимизатор.
// Всё в метрах в системе «конька»: начало — первая вершина контура, ось u — вдоль конька (длинной стороны), v — поперёк.
// Инсоляция — приближённая: ясное небо (прямое по Мейнелу + рассеянное), солнце по suncalc на 21-е число каждого месяца, тень — лучом
// к солнцу через призмы соседних зданий. Абсолютные кВт·ч берём из PVGIS (юг, 30°), модель даёт только относительные множители.
import { intersection } from 'polyclip-ts';
import { toLocal, toLngLat, type LngLat } from '../layout';
import { sunAt } from '../sun';

export type P = [number, number];
const rot = (p: P, a: number): P => { const c = Math.cos(a), s = Math.sin(a); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c]; };
export function pipP(pt: P, poly: P[]) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c; } return c; }
function segDist(p: P, a: P, b: P) { const dx = b[0] - a[0], dy = b[1] - a[1]; const l2 = dx * dx + dy * dy || 1e-12; let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); }
function clip(a: P[], b: P[]): P[][] { try { return (intersection([[...a, a[0]]] as any, [[...b, b[0]]] as any) as any).map((pl: any) => pl[0].slice(0, -1)); } catch { return []; } }

export interface Frame { o: LngLat; a: number }
export const toFrame = (f: Frame, ring: LngLat[]): P[] => toLocal(ring, f.o).map((p) => rot(p as P, -f.a));
export const fromFrame = (f: Frame, p: P): LngLat => toLngLat(rot(p, f.a), f.o);

export interface Face { id: string; poly: P[]; tilt: number; /** направление вниз по скату в системе конька (единичный) */ down: P; z0: number; /** высота: z = z0 + gu*u + gv*v */ gu: number; gv: number; editable: boolean; aspect: number }
export interface Roof { frame: Frame; kind: 'flat' | 'gable' | 'hip'; foot: P[]; eave: number; ridge: number; faces: Face[]; bbox: [number, number, number, number] }

/** азимут PVGIS (0 — юг, −90 — восток, +90 — запад) для направления «вниз по скату» в системе конька */
export function aspectOf(down: P, a: number): number { const w = rot(down, a); const azN = (Math.atan2(w[0], w[1]) * 180) / Math.PI; let asp = azN - 180; while (asp <= -180) asp += 360; while (asp > 180) asp -= 360; return asp; }

/** Грани крыши. flat → одна грань (панели на стойках 30° лицом на юг), gable → 2 ската, hip → 2 ската + 2 вальмы. */
export function buildRoof(ring: LngLat[], eave: number, kind: 'flat' | 'gable' | 'hip', angleDeg: number, pitchDeg = 30): Roof {
  const frame: Frame = { o: ring[0], a: kind === 'flat' ? 0 : (angleDeg * Math.PI) / 180 };
  const foot = toFrame(frame, ring);
  const us = foot.map((p) => p[0]), vs = foot.map((p) => p[1]);
  const uMin = Math.min(...us), uMax = Math.max(...us), vMin = Math.min(...vs), vMax = Math.max(...vs);
  const W = vMax - vMin, L = uMax - uMin, vMid = (vMin + vMax) / 2, tg = Math.tan((pitchDeg * Math.PI) / 180);
  const bbox: Roof['bbox'] = [uMin, vMin, uMax, vMax];
  if (kind === 'flat') return { frame, kind, foot, eave, ridge: eave, bbox, faces: [{ id: 'flat', poly: foot, tilt: 30, down: [0, -1], z0: eave, gu: 0, gv: 0, editable: true, aspect: 0 }] };
  const faces: Face[] = [];
  const h = kind === 'hip' ? Math.min(W / 2, L / 2) : 0; // вылет вальмы по u
  const S: P[] = kind === 'hip' ? [[uMin, vMin], [uMax, vMin], [uMax - h, vMid], [uMin + h, vMid]] : [[uMin, vMin], [uMax, vMin], [uMax, vMid], [uMin, vMid]];
  const N: P[] = kind === 'hip' ? [[uMin + h, vMid], [uMax - h, vMid], [uMax, vMax], [uMin, vMax]] : [[uMin, vMid], [uMax, vMid], [uMax, vMax], [uMin, vMax]];
  // скат «вниз к −v»: z = eave + tg*(v − vMin); «вниз к +v»: z = eave + tg*(vMax − v)
  const add = (id: string, region: P[], down: P, z0: number, gu: number, gv: number, editable: boolean) => { for (const [k, poly] of clip(foot, region).entries()) if (poly.length >= 3) faces.push({ id: k ? `${id}${k}` : id, poly, tilt: pitchDeg, down, z0, gu, gv, editable, aspect: aspectOf(down, frame.a) }); };
  add('S', S, [0, -1], eave - tg * vMin, 0, tg, true);
  add('N', N, [0, 1], eave + tg * vMax, 0, -tg, true);
  if (kind === 'hip') {
    add('W', [[uMin, vMin], [uMin + h, vMid], [uMin, vMax]], [-1, 0], eave - tg * uMin, tg, 0, true);
    add('E', [[uMax, vMin], [uMax, vMax], [uMax - h, vMid]], [1, 0], eave + tg * uMax, -tg, 0, true);
  }
  return { frame, kind, foot, eave, ridge: eave + (kind === 'hip' ? Math.min(W, L) / 2 : W / 2) * tg, bbox, faces };
}
export const zAt = (f: Face, p: P) => f.z0 + f.gu * p[0] + f.gv * p[1];

// ---------- панели ----------
export interface Panel { id: number; face: string; u: number; v: number; rot: 0 | 1 }
export interface PanelSpec { len: number; wid: number; gap: number; setback: number }
export const DEF_SPEC: PanelSpec = { len: 2.28, wid: 1.13, gap: 0.03, setback: 0.6 };
/** размер панели в плане: по u (вдоль конька) и по v (поперёк, с учётом наклона) */
export function planSize(p: Pick<Panel, 'rot'>, f: Face, s: PanelSpec): [number, number] {
  const c = Math.cos((f.tilt * Math.PI) / 180); const along = p.rot ? s.wid : s.len; const across = p.rot ? s.len : s.wid;
  return Math.abs(f.down[0]) > Math.abs(f.down[1]) ? [along * c, across] : [across, along * c]; // скат вдоль u (вальма) — панель повёрнута
}
export function rectOf(p: Panel, f: Face, s: PanelSpec): P[] { const [w, d] = planSize(p, f, s); return [[p.u - w / 2, p.v - d / 2], [p.u + w / 2, p.v - d / 2], [p.u + w / 2, p.v + d / 2], [p.u - w / 2, p.v + d / 2]]; }
/** панель целиком на грани и не ближе setback к её краям (край крыши, конёк, ендова) */
export function insideFace(p: Panel, f: Face, s: PanelSpec): boolean {
  const r = rectOf(p, f, s);
  if (!r.every((c) => pipP(c, f.poly))) return false;
  for (const c of r) for (let i = 0; i < f.poly.length; i++) if (segDist(c, f.poly[i], f.poly[(i + 1) % f.poly.length]) < s.setback - 1e-9) return false;
  const [x0, y0] = r[0], [x1, y1] = r[2];
  if (f.poly.some((q) => q[0] > x0 - s.setback && q[0] < x1 + s.setback && q[1] > y0 - s.setback && q[1] < y1 + s.setback)) return false;
  return true;
}
export function overlaps(a: Panel, b: Panel, f: Face, s: PanelSpec): boolean {
  if (a.face !== b.face) return false; const ra = rectOf(a, f, s), rb = rectOf(b, f, s); const g = s.gap - 1e-9;
  return ra[0][0] < rb[2][0] + g && rb[0][0] < ra[2][0] + g && ra[0][1] < rb[2][1] + g && rb[0][1] < ra[2][1] + g;
}
/** прилипание к сетке грани (шаг = размер панели + зазор, от отступа) */
export function snap(p: Panel, f: Face, s: PanelSpec): Panel {
  const [w, d] = planSize(p, f, s); const us = f.poly.map((q) => q[0]), vs = f.poly.map((q) => q[1]);
  const u0 = Math.min(...us) + s.setback + w / 2, v0 = Math.min(...vs) + s.setback + d / 2;
  return { ...p, u: u0 + Math.round((p.u - u0) / (w + s.gap)) * (w + s.gap), v: v0 + Math.round((p.v - v0) / (d + s.gap)) * (d + s.gap) };
}
export type Why = 'ok' | 'edge' | 'overlap' | 'face';
export function canPlace(p: Panel, roof: Roof, panels: Panel[], s: PanelSpec): Why {
  const f = roof.faces.find((x) => x.id === p.face); if (!f || !f.editable) return 'face';
  if (!insideFace(p, f, s)) return 'edge';
  if (panels.some((q) => q.id !== p.id && overlaps(p, q, f, s))) return 'overlap';
  return 'ok';
}
export function faceAt(roof: Roof, pt: P): Face | null { return roof.faces.find((f) => pipP(pt, f.poly)) ?? null; }

// ---------- инсоляция ----------
export interface Obstacle { poly: P[]; h: number; bb: [number, number, number, number] }
export function obstacles(f: Frame, list: { ring: LngLat[]; h: number }[]): Obstacle[] {
  return list.map((o) => { const poly = toFrame(f, o.ring); const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]); return { poly, h: o.h, bb: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as [number, number, number, number] }; });
}
export interface SunSample { d: [number, number, number]; /** в системе конька */ dni: number; dhi: number; month: number }
/** солнце на 21-е число каждого месяца, каждые 30 мин (местное время UTC+5), только над горизонтом */
export function sunSamples(lat: number, lon: number, frame: Frame, year = 2026): SunSample[] {
  const out: SunSample[] = [];
  for (let m = 0; m < 12; m++) for (let hh = 4; hh <= 22; hh += 0.5) {
    const sp = sunAt(new Date(Date.UTC(year, m, 21, Math.floor(hh) - 5, (hh % 1) * 60)), lat, lon); if (sp.altitude < 2) continue;
    const alt = (sp.altitude * Math.PI) / 180, az = (sp.azimuth * Math.PI) / 180;
    const w: P = [Math.sin(az) * Math.cos(alt), Math.cos(az) * Math.cos(alt)]; const fr = rot(w, -frame.a);
    const am = 1 / Math.max(0.05, Math.sin(alt)); const dni = 1353 * 0.7 ** (am ** 0.678); // Мейнел, ясное небо
    out.push({ d: [fr[0], fr[1], Math.sin(alt)], dni, dhi: 0.1 * dni + 40, month: m });
  }
  return out;
}
/** нормаль плоскости панели: наклон tilt, «вниз» по down (в системе конька) */
export function normalOf(tilt: number, down: P): [number, number, number] { const t = (tilt * Math.PI) / 180; return [down[0] * Math.sin(t), down[1] * Math.sin(t), Math.cos(t)]; }
/** точка видит солнце? (луч к солнцу не входит в призму соседа) */
export function sunVisible(p: P, z: number, s: SunSample, obs: Obstacle[], maxDist = 120): boolean {
  const hz = Math.hypot(s.d[0], s.d[1]) || 1e-9; const tanA = s.d[2] / hz; const dx = s.d[0] / hz, dy = s.d[1] / hz;
  const hMax = obs.reduce((m, o) => Math.max(m, o.h), 0); if (hMax <= z) return true;
  const lim = Math.min(maxDist, (hMax - z) / Math.max(tanA, 1e-3));
  const near = obs.filter((o) => { const x0 = Math.min(p[0], p[0] + dx * lim), x1 = Math.max(p[0], p[0] + dx * lim), y0 = Math.min(p[1], p[1] + dy * lim), y1 = Math.max(p[1], p[1] + dy * lim); return o.h > z && o.bb[2] >= x0 && o.bb[0] <= x1 && o.bb[3] >= y0 && o.bb[1] <= y1; });
  if (!near.length) return true;
  for (let t = 0.5; t <= lim; t += 0.7) { const q: P = [p[0] + dx * t, p[1] + dy * t]; const zr = z + t * tanA; for (const o of near) if (o.h > zr && q[0] >= o.bb[0] && q[0] <= o.bb[2] && q[1] >= o.bb[1] && q[1] <= o.bb[3] && pipP(q, o.poly)) return false; }
  return true;
}
/** годовая инсоляция плоскости (Вт·ч/м² условно) в точке: с тенью и без */
export function insolation(p: P, z: number, n: [number, number, number], suns: SunSample[], obs: Obstacle[]): { open: number; shaded: number } {
  let open = 0, shaded = 0; const sky = (1 + n[2]) / 2;
  for (const s of suns) { const c = Math.max(0, n[0] * s.d[0] + n[1] * s.d[1] + n[2] * s.d[2]); const beam = c * s.dni, diff = s.dhi * sky; open += beam + diff; shaded += (beam > 0 && !sunVisible(p, z, s, obs) ? 0 : beam) + diff; }
  return { open, shaded };
}
/** эталон — открытая южная плоскость 30° (к ней привязан PVGIS) */
export function refInsolation(suns: SunSample[], frame: Frame): number {
  const down = rot([0, -1], -frame.a); const n = normalOf(30, down as P); let s0 = 0; const sky = (1 + n[2]) / 2;
  for (const s of suns) s0 += Math.max(0, n[0] * s.d[0] + n[1] * s.d[1] + n[2] * s.d[2]) * s.dni + s.dhi * sky; return s0;
}
/** множитель выработки панели относительно «юг 30°, без тени» (4 точки + центр панели) */
export function panelFactor(p: Panel, roof: Roof, s: PanelSpec, suns: SunSample[], obs: Obstacle[], ref: number): { k: number; shadeLoss: number } {
  const f = roof.faces.find((x) => x.id === p.face)!; const r = rectOf(p, f, s); const c: P = [p.u, p.v];
  const pts: P[] = [c, ...r.map((q) => [(q[0] * 3 + c[0]) / 4, (q[1] * 3 + c[1]) / 4] as P)];
  const n = normalOf(f.tilt, f.down); let o = 0, sh = 0;
  for (const q of pts) { const z = zAt(f, q) + (roof.kind === 'flat' ? 0.6 : 0.1); const x = insolation(q, z, n, suns, obs); o += x.open; sh += x.shaded; }
  return { k: sh / pts.length / ref, shadeLoss: o > 0 ? 1 - sh / o : 0 };
}
/** тепловая карта грани: сетка step м → множитель (как у панели, но в точке) */
export function heatGrid(f: Face, roof: Roof, suns: SunSample[], obs: Obstacle[], ref: number, step = 0.5): { p: P; k: number }[] {
  const us = f.poly.map((q) => q[0]), vs = f.poly.map((q) => q[1]); const out: { p: P; k: number }[] = []; const n = normalOf(f.tilt, f.down);
  for (let u = Math.min(...us) + step / 2; u < Math.max(...us); u += step) for (let v = Math.min(...vs) + step / 2; v < Math.max(...vs); v += step) {
    const p: P = [u, v]; if (!pipP(p, f.poly)) continue; out.push({ p, k: insolation(p, zAt(f, p) + 0.05, n, suns, obs).shaded / ref });
  }
  return out;
}

// ---------- оптимизатор ----------
/** Детерминированный жадный оптимизатор: все позиции сетки на редактируемых гранях (обе ориентации), по убыванию множителя,
 *  без пересечений и с отступами, пока не наберём n панелей. Возвращает панели и их множители. */
export function optimize(roof: Roof, s: PanelSpec, n: number, score: (p: Panel) => number): Panel[] {
  // одна ориентация на всю крышу (аккуратнее), выбираем лучшую по сумме
  const a = optimizeRot(roof, s, n, score, 0), b = optimizeRot(roof, s, n, score, 1);
  const sum = (ps: Panel[]) => ps.reduce((x, p) => x + score(p), 0);
  return sum(b) > sum(a) + 1e-9 ? b : a;
}
function optimizeRot(roof: Roof, s: PanelSpec, n: number, score: (p: Panel) => number, r: 0 | 1): Panel[] {
  const cands: { p: Panel; k: number }[] = []; let id = 1;
  for (const f of roof.faces) if (f.editable) {
    const [w, d] = planSize({ rot: r }, f, s); const us = f.poly.map((q) => q[0]), vs = f.poly.map((q) => q[1]);
    for (let u = Math.min(...us) + s.setback + w / 2; u <= Math.max(...us); u += w + s.gap) for (let v = Math.min(...vs) + s.setback + d / 2; v <= Math.max(...vs); v += d + s.gap) {
      const p: Panel = { id: id++, face: f.id, u, v, rot: r }; if (insideFace(p, f, s)) cands.push({ p, k: score(p) });
    }
  }
  cands.sort((a, b) => b.k - a.k || a.p.face.localeCompare(b.p.face) || a.p.v - b.p.v || a.p.u - b.p.u);
  const out: Panel[] = [];
  for (const c of cands) { if (out.length >= n) break; const f = roof.faces.find((x) => x.id === c.p.face)!; if (out.some((q) => overlaps(c.p, q, f, s))) continue; out.push({ ...c.p, id: out.length + 1 }); }
  return out;
}
