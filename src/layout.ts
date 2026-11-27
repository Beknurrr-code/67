// Раскладка панелей на крыше: сетка рядов «лицом на юг» внутри контура с отступом от края.
export type LngLat = [number, number];

const R = 6378137;
export function toLocal(ring: LngLat[], origin: LngLat): [number, number][] {
  const k = Math.cos((origin[1] * Math.PI) / 180);
  return ring.map(([x, y]) => [((x - origin[0]) * Math.PI / 180) * R * k, ((y - origin[1]) * Math.PI / 180) * R]);
}
export function toLngLat(p: [number, number], origin: LngLat): LngLat {
  const k = Math.cos((origin[1] * Math.PI) / 180);
  return [origin[0] + (p[0] / (R * k)) * 180 / Math.PI, origin[1] + (p[1] / R) * 180 / Math.PI];
}

export function polygonAreaM2(ring: LngLat[]): number {
  if (ring.length < 3) return 0;
  const o = ring[0];
  const pts = toLocal(ring, o);
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i]; const [x2, y2] = pts[(i + 1) % pts.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
}

function inside(pt: [number, number], poly: [number, number][]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]; const [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function distSeg(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
function minDist(p: [number, number], poly: [number, number][]): number {
  let m = Infinity;
  for (let i = 0; i < poly.length; i++) m = Math.min(m, distSeg(p, poly[i], poly[(i + 1) % poly.length]));
  return m;
}

export interface LayoutOpts { panelLen: number; panelWid: number; setback: number; rowPitch: number; flat: boolean }

/** Возвращает список панелей (каждая — кольцо из 5 точек lng/lat). */
export function layoutPanels(ring: LngLat[], o: LayoutOpts, max = 2000): LngLat[][] {
  if (ring.length < 3) return [];
  const origin = ring[0];
  const poly = toLocal(ring, origin);
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const w = o.panelWid; // по оси восток-запад
  const d = o.panelLen * (o.flat ? 0.87 : 1); // проекция на стойке 30° (cos30≈0.87)
  const pitchY = o.flat ? o.panelLen * o.rowPitch : o.panelLen + 0.02;
  const gap = 0.02;
  const out: LngLat[][] = [];
  for (let y = minY + o.setback; y + d <= maxY - o.setback + 1e-9; y += pitchY) {
    for (let x = minX + o.setback; x + w <= maxX - o.setback + 1e-9; x += w + gap) {
      const c: [number, number][] = [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
      if (c.every((p) => inside(p, poly) && minDist(p, poly) >= o.setback - 1e-9)) {
        out.push([...c, c[0]].map((p) => toLngLat(p, origin)));
        if (out.length >= max) return out;
      }
    }
  }
  return out;
}

// ---------- v3: раскладка вдоль длинной стороны крыши ----------
function rot(p: [number, number], a: number): [number, number] { const c = Math.cos(a), s = Math.sin(a); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c]; }

/** Угол (рад) самой длинной стороны контура в локальной системе (x — восток, y — север). */
export function longestEdgeAngle(ring: LngLat[]): number {
  const pts = toLocal(ring, ring[0]); let best = 0, ang = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > best) { best = l; ang = Math.atan2(b[1] - a[1], b[0] - a[0]); }
  }
  // приводим к (-90°, 90°]
  while (ang > Math.PI / 2) ang -= Math.PI; while (ang <= -Math.PI / 2) ang += Math.PI;
  return ang;
}

/** Ориентационный множитель выработки (оценка, подогнана по PVGIS v5.2 для Астаны, наклон 30°, 26.11.2026:
 *  юг 1298,7; азимут 45° — 1201,3 (0,925); 90° — 980,4 (0,755) кВт·ч/кВт). Точное значение в живом режиме — из PVGIS с aspect. */
export const orientationFactor = (aspectDeg: number) => 1 - 0.245 * Math.min(1, Math.abs(aspectDeg) / 90) ** 1.7;

export interface BestLayout { rings: LngLat[][]; angleDeg: number; aspectDeg: number; mode: 'long-side' | 'south-grid' }

/** Раскладка, повёрнутая на угол a: ряды вдоль оси, панели смотрят на сторону, ближайшую к югу. */
export function layoutRotated(ring: LngLat[], o: LayoutOpts, a: number, pitchedHalf = false): { rings: LngLat[][]; aspectDeg: number } {
  if (ring.length < 3) return { rings: [], aspectDeg: 0 };
  const origin = ring[0];
  const local = toLocal(ring, origin).map((p) => rot(p, -a));
  // нормаль к рядам «вниз» (−y в повёрнутой системе) в мировых координатах
  const nDown = rot([0, -1], a); const nUp = rot([0, 1], a);
  const az = (v: [number, number]) => ((Math.atan2(v[0], v[1]) * 180) / Math.PI + 360) % 360; // от севера по часовой
  const faceDown = Math.abs(az(nDown) - 180) <= Math.abs(az(nUp) - 180);
  const aspectDeg = (faceDown ? az(nDown) : az(nUp)) - 180; // PVGIS: 0 — юг, + запад, − восток
  const fakeOrigin: LngLat = [0, 0];
  const back = (p: [number, number]) => toLngLat(rot(p, a), origin);
  // используем сеточную раскладку на «повёрнутом» контуре (в метрах) через фиктивные lng/lat
  const asLL = local.map((p) => toLngLat(p, fakeOrigin));
  let rings = layoutPanels(asLL, o).map((r) => toLocal(r, fakeOrigin));
  if (pitchedHalf) {
    const ys = local.map((p) => p[1]); const mid = (Math.min(...ys) + Math.max(...ys)) / 2;
    rings = rings.filter((r) => (faceDown ? Math.max(...r.map((p) => p[1])) <= mid + 1e-6 : Math.min(...r.map((p) => p[1])) >= mid - 1e-6));
  }
  return { rings: rings.map((r) => r.map(back)), aspectDeg: Math.round(aspectDeg) };
}

/** Выбор лучшей раскладки: вдоль длинной стороны или строго на юг — по «панели × ориентация». */
export function layoutBest(ring: LngLat[], o: LayoutOpts, pitched = false): BestLayout {
  const a = longestEdgeAngle(ring);
  const ls = layoutRotated(ring, o, a, pitched);
  const sg = layoutRotated(ring, o, 0, pitched);
  const score = (x: { rings: LngLat[][]; aspectDeg: number }) => x.rings.length * orientationFactor(x.aspectDeg);
  // Если длинная сторона смотрит почти на восток/запад (|азимут| > 45°), панели ставим сеткой на юг:
  // так каждая панель даёт больше, даже если их помещается меньше (оценка; для скатной — правило упрощённое).
  const okSide = Math.abs(ls.aspectDeg) <= 45 || sg.rings.length === 0;
  if (okSide && score(ls) >= score(sg)) return { rings: ls.rings, angleDeg: Math.round((a * 180) / Math.PI), aspectDeg: ls.aspectDeg, mode: 'long-side' };
  return { rings: sg.rings, angleDeg: 0, aspectDeg: sg.aspectDeg, mode: 'south-grid' };
}
