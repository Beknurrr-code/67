// v5.5 «Ветер»: модель для частного дома и открытых участков/ферм (НЕ CFD). Данные — Open-Meteo Historical (реанализ ERA5, ≈25 км).
// Городская застройка: скорость на 10 м (открытое поле) → «высота смешения» 60 м (z0 = 0,03 м) → вниз к мачте (z0 = 0,5 м, d = 3,5 м).
// Открытая степь / сельхозучасток: логарифмический профиль открытой местности (z0 = 0,03 м, d = 0 м). Кривые турбин — типовые, оценка.
export interface WindSummary {
  source: 'open-meteo-live' | 'open-meteo-cached'; year: number; lat: number; lon: number;
  mean10: number; mean100: number; k10: number; c10: number;
  /** часы по скоростям 0..29 м/с (бин 1 м/с, центр i+0.5) на 10 м, по месяцам [12][30] */
  hist: number[][];
  /** роза ветров на 10 м: 16 румбов (0 — С), доля часов и средняя скорость */
  rose: { f: number; v: number }[];
  monthMean10: number[]; monthMean100: number[];
}
export const SECTORS = ['С', 'ССВ', 'СВ', 'ВСВ', 'В', 'ВЮВ', 'ЮВ', 'ЮЮВ', 'Ю', 'ЮЮЗ', 'ЮЗ', 'ЗЮЗ', 'З', 'ЗСЗ', 'СЗ', 'ССЗ'];

export type TerrainClass = 'urban' | 'suburb' | 'steppe';
export const TERRAIN_META: Record<TerrainClass, { z0site: number; d: number; blend: number; label: string; short: string }> = {
  urban: { z0site: 0.5, d: 3.5, blend: 60, label: 'Плотная застройка (двор, коттеджи, деревья)', short: 'Застройка' },
  suburb: { z0site: 0.15, d: 1.0, blend: 60, label: 'Окраина посёлка / редкие постройки', short: 'Окраина' },
  steppe: { z0site: 0.03, d: 0.0, blend: 60, label: 'Открытая степь / сельхозучасток', short: 'Степь / поле' },
};

/** Гамма-функция (Ланцош) — для Вейбулла */
export function gamma(z: number): number {
  if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
  const g = 7, p = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  z -= 1; let x = p[0]; for (let i = 1; i < g + 2; i++) x += p[i] / (z + i); const t = z + g + 0.5;
  return Math.sqrt(2 * Math.PI) * t ** (z + 0.5) * Math.exp(-t) * x;
}
/** Вейбулл по моментам (эмпирика Жюстюса): k = (σ/μ)^−1,086, c = μ / Γ(1 + 1/k) */
export function weibullFit(v: number[]): { k: number; c: number; mean: number } {
  const n = v.length; const mean = v.reduce((a, b) => a + b, 0) / n; const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  const k = (sd / mean) ** -1.086; return { k, c: mean / gamma(1 + 1 / k), mean };
}
export const weibullPdf = (v: number, k: number, c: number) => (v <= 0 ? 0 : (k / c) * (v / c) ** (k - 1) * Math.exp(-((v / c) ** k)));
export const weibullMean = (k: number, c: number) => c * gamma(1 + 1 / k);

/** Пересчёт скорости 10 м (открытое поле) на высоту мачты над частной застройкой */
export function hubFactor(h: number, o: { z0open?: number; z0site?: number; d?: number; blend?: number } = {}): number {
  const z0o = o.z0open ?? 0.03, z0s = o.z0site ?? 0.5, d = o.d ?? 3.5, zb = o.blend ?? 60;
  if (z0s <= z0o && d === 0) return Math.log(Math.max(1.5, h) / z0o) / Math.log(10 / z0o);
  const toBlend = Math.log(zb / z0o) / Math.log(10 / z0o);
  const down = Math.log(Math.max(z0s * 1.01, h - d) / z0s) / Math.log((zb - d) / z0s);
  return toBlend * Math.max(0, down);
}
/** Множитель высоты с учётом типа местности (застройка / окраина / открытая степь) */
export function terrainHubFactor(h: number, terrain: TerrainClass = 'urban'): number {
  if (terrain === 'steppe') return Math.log(Math.max(1.5, h) / 0.03) / Math.log(10 / 0.03);
  const m = TERRAIN_META[terrain];
  return hubFactor(h, { z0site: m.z0site, d: m.d, blend: m.blend });
}
/** эквивалентный показатель степенного закона v(h) = v10 · (h/10)^α */
export const alphaEq = (h: number) => Math.log(hubFactor(h)) / Math.log(h / 10);

export interface Turbine { id: string; name: string; rated: number; rotor: number; cutIn: number; ratedV: number; cutOut: number; priceTg: number; scale?: 'home' | 'farm' }
/** Типовые бытовые турбины (горизонтальная ось). Кривые — типовые, цены — грубая оценка «под ключ» с мачтой и инвертором. */
export const TURBINES: Turbine[] = [
  { id: 't1', name: '1 кВт, ротор 2,5 м', rated: 1000, rotor: 2.5, cutIn: 3, ratedV: 11, cutOut: 25, priceTg: 1_500_000, scale: 'home' },
  { id: 't3', name: '3 кВт, ротор 4,5 м', rated: 3000, rotor: 4.5, cutIn: 3, ratedV: 11, cutOut: 25, priceTg: 4_000_000, scale: 'home' },
  { id: 't5', name: '5 кВт, ротор 6,4 м', rated: 5000, rotor: 6.4, cutIn: 3, ratedV: 11.5, cutOut: 25, priceTg: 6_500_000, scale: 'home' },
];
/** Фермерские и малые промышленные турбины для больших участков, КХ и промбаз (оценка «под ключ» с мачтой и инвертором). */
export const FARM_TURBINES: Turbine[] = [
  { id: 't10', name: '10 кВт, ротор 7,8 м (КХ)', rated: 10_000, rotor: 7.8, cutIn: 2.8, ratedV: 11, cutOut: 25, priceTg: 11_500_000, scale: 'farm' },
  { id: 't20', name: '20 кВт, ротор 10,4 м (ферма)', rated: 20_000, rotor: 10.4, cutIn: 2.8, ratedV: 11, cutOut: 25, priceTg: 21_000_000, scale: 'farm' },
  { id: 't50', name: '50 кВт, ротор 15,6 м (база)', rated: 50_000, rotor: 15.6, cutIn: 3.0, ratedV: 11.5, cutOut: 25, priceTg: 48_000_000, scale: 'farm' },
  { id: 't100', name: '100 кВт, ротор 21,5 м (парк)', rated: 100_000, rotor: 21.5, cutIn: 3.0, ratedV: 12.0, cutOut: 25, priceTg: 89_000_000, scale: 'farm' },
];
export const ALL_TURBINES: Turbine[] = [...TURBINES, ...FARM_TURBINES];
export const findTurbine = (id: string): Turbine => ALL_TURBINES.find((x) => x.id === id) || TURBINES[1];

/** Парковый КПД группы ветряков при шаге 5D×7D (потери взаимного следа, оценка, НЕ CFD) */
export function arrayWakeFactor(count: number): number {
  if (count <= 1) return 1;
  return Number(Math.max(0.84, 1 - 0.026 * Math.log2(count)).toFixed(3));
}

/** Типовая кривая мощности: кубический рост от скорости старта до номинала, затем полка, отключение при штормовом ветре. Не больше предела Бетца·0,75. */
export function power(t: Turbine, v: number): number {
  if (v < t.cutIn || v >= t.cutOut) return 0; if (v >= t.ratedV) return t.rated;
  const p = (t.rated * (v ** 3 - t.cutIn ** 3)) / (t.ratedV ** 3 - t.cutIn ** 3);
  const betz = 0.5 * 1.225 * Math.PI * (t.rotor / 2) ** 2 * v ** 3 * 0.593 * 0.75; return Math.max(0, Math.min(p, betz));
}
/** Годовая выработка одной турбины при заданном суммарном множителе скорости ветра */
export function aepByFactor(t: Turbine, s: WindSummary, speedFactor: number): { kwh: number; byMonth: number[]; cf: number } {
  const byMonth = s.hist.map((m) => m.reduce((a, n, i) => a + n * power(t, (i + 0.5) * speedFactor), 0) / 1000);
  const kwh = byMonth.reduce((a, b) => a + b, 0); const hours = s.hist.reduce((a, m) => a + m.reduce((x, y) => x + y, 0), 0);
  return { kwh, byMonth, cf: hours ? kwh / ((t.rated / 1000) * hours) : 0 };
}
/** Годовая выработка, кВт·ч: по гистограмме часов на 10 м × коэффициент высоты × коэффициент ветровой тени площадки */
export function aep(t: Turbine, s: WindSummary, hub: number, site = 1, terrain: TerrainClass = 'urban'): { kwh: number; byMonth: number[]; cf: number } {
  const f = (terrain === 'urban' ? hubFactor(hub) : terrainHubFactor(hub, terrain)) * site;
  return aepByFactor(t, s, f);
}
/** Сводка по часовым рядам Open-Meteo */
export function summarize(h: { time: string[]; s10: number[]; d10: number[]; s100: number[] }, meta: { lat: number; lon: number; year: number; live: boolean }): WindSummary {
  const hist = Array.from({ length: 12 }, () => new Array(30).fill(0)); const rose = Array.from({ length: 16 }, () => ({ n: 0, sum: 0 }));
  const mS10 = new Array(12).fill(0), mS100 = new Array(12).fill(0), mN = new Array(12).fill(0); const v10: number[] = [];
  for (let i = 0; i < h.time.length; i++) {
    const s = h.s10[i], s1 = h.s100[i], d = h.d10[i]; if (s == null || s1 == null || d == null) continue; const m = Number(h.time[i].slice(5, 7)) - 1;
    hist[m][Math.min(29, Math.floor(s))]++; const sec = Math.round(((d % 360) + 360) % 360 / 22.5) % 16; rose[sec].n++; rose[sec].sum += s;
    mS10[m] += s; mS100[m] += s1; mN[m]++; v10.push(s);
  }
  const w = weibullFit(v10.filter((x) => x > 0.05)); const N = v10.length || 1;
  return { source: meta.live ? 'open-meteo-live' : 'open-meteo-cached', year: meta.year, lat: meta.lat, lon: meta.lon, mean10: v10.reduce((a, b) => a + b, 0) / N, mean100: h.s100.reduce((a, b) => a + (b ?? 0), 0) / N,
    k10: w.k, c10: w.c, hist, rose: rose.map((r) => ({ f: r.n / N, v: r.n ? r.sum / r.n : 0 })), monthMean10: mS10.map((x, i) => x / (mN[i] || 1)), monthMean100: mS100.map((x, i) => x / (mN[i] || 1)) };
}
/** Преобладающее направление по энергии ветра (Σ v³) — откуда дует */
export function prevailing(s: WindSummary): number { let best = 0, bv = -1; s.rose.forEach((r, i) => { const e = r.f * r.v ** 3; if (e > bv) { bv = e; best = i; } }); return best * 22.5; }

// ---------- площадка: ветровая тень и правило «9 м над препятствиями в радиусе 150 м» ----------
export interface Obst { x: number; y: number; h: number; r: number } // центр в метрах (x — восток, y — север), высота, «радиус» здания
/** точка (x,y) в ветровой тени препятствия при ветре ОТКУДА fromDeg: за препятствием до 20·H, клин расширяется */
export function inWake(px: number, py: number, o: Obst, fromDeg: number): number {
  const a = (fromDeg * Math.PI) / 180; const dx = -Math.sin(a), dy = -Math.cos(a); // направление, куда дует
  const rx = px - o.x, ry = py - o.y; const along = rx * dx + ry * dy; if (along <= 0 || along > 20 * o.h) return 0;
  const across = Math.abs(rx * -dy + ry * dx); const half = o.r + along * 0.25; if (across > half) return 0;
  return 1 - along / (20 * o.h); // 1 — сразу за зданием, 0 — на 20·H
}
export function siteCheck(px: number, py: number, obs: Obst[], fromDeg: number, hub: number): { maxH: number; needHub: number; ok: boolean; wake: number; siteK: number } {
  let maxH = 0, wake = 0;
  for (const o of obs) { const d = Math.hypot(o.x - px, o.y - py); if (d <= 150) maxH = Math.max(maxH, o.h); if (hub < o.h * 2) wake = Math.max(wake, inWake(px, py, o, fromDeg)); }
  const needHub = maxH > 0 ? maxH + 9 : 9; const ok = hub >= needHub;
  // грубый штраф: ниже «9 м над препятствиями» — турбулентность и потери; в тени — ещё до −50 %
  const below = Math.max(0, needHub - hub); const siteK = Math.max(0.3, (1 - Math.min(0.4, below * 0.04)) * (1 - 0.5 * wake));
  return { maxH, needHub, ok, wake, siteK };
}
/** Честный вердикт */
export function verdict(cf: number, payback: number, ok: boolean): { tone: 'bad' | 'warn' | 'ok'; text: string } {
  if (!isFinite(payback) || payback > 25 || cf < 0.08) return { tone: 'bad', text: `Невыгодно: коэффициент использования ${Math.round(cf * 100)}%${isFinite(payback) ? `, окупаемость ≈${Math.round(payback)} лет` : ''}. В городе ветер у земли слабый и порывистый — солнечные панели здесь окупаются в разы быстрее.` };
  if (payback > 12 || !ok) return { tone: 'warn', text: `Сомнительно: окупаемость ≈${Math.round(payback)} лет${ok ? '' : ', мачта ниже правила «9 м над препятствиями»'}. Имеет смысл только как дополнение к солнцу зимой или для дачи на открытом месте.` };
  return { tone: 'ok', text: `Может окупиться (≈${Math.round(payback)} лет) — но это упрощённая оценка, перед покупкой нужен замер ветра анемометром на месте хотя бы 3–6 месяцев.` };
}
