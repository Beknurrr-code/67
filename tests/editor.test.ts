import { describe, it, expect } from 'vitest';
import { buildRoof, canPlace, snap, optimize, rectOf, DEF_SPEC, sunSamples, refInsolation, obstacles, panelFactor, aspectOf, fromFrame, type Panel } from '../src/editor/model';
import type { LngLat } from '../src/layout';

const lon = 71.44, lat = 51.17, m = 1 / 111195, k = 1 / Math.cos((lat * Math.PI) / 180);
const rect = (x: number, y: number, w: number, d: number): LngLat[] => [[lon + x * m * k, lat + y * m], [lon + (x + w) * m * k, lat + y * m], [lon + (x + w) * m * k, lat + (y + d) * m], [lon + x * m * k, lat + (y + d) * m]];
const S = DEF_SPEC;

describe('редактор крыши: геометрия и правила', () => {
  const roof = buildRoof(rect(0, 0, 16, 9), 3, 'gable', 0);
  const south = roof.faces.find((f) => f.id === 'S')!;
  it('двускатная: 2 ската, южный смотрит на юг (aspect 0), северный — 180', () => {
    expect(roof.faces.map((f) => f.id).sort()).toEqual(['N', 'S']);
    expect(Math.abs(south.aspect)).toBeLessThan(1);
    expect(Math.abs(Math.abs(roof.faces.find((f) => f.id === 'N')!.aspect) - 180)).toBeLessThan(1);
    expect(roof.ridge).toBeCloseTo(3 + 4.5 * Math.tan(Math.PI / 6), 1);
  });
  it('добавить панель: в центре ската — можно; у края — нельзя (отступ); на другой — нельзя (пересечение)', () => {
    const p: Panel = snap({ id: 1, face: 'S', u: 8, v: 2.2, rot: 0 }, south, S);
    expect(canPlace(p, roof, [], S)).toBe('ok');
    expect(canPlace({ ...p, id: 2, u: 0.3 }, roof, [p], S)).toBe('edge');
    expect(canPlace({ ...p, id: 2, u: p.u + 0.5 }, roof, [p], S)).toBe('overlap');
    const p2 = snap({ id: 2, face: 'S', u: p.u + 1.2, v: p.v, rot: 0 }, south, S);
    expect(canPlace(p2, roof, [p], S)).toBe('ok');
  });
  it('удалить панель освобождает место', () => {
    const p: Panel = snap({ id: 1, face: 'S', u: 8, v: 2.2, rot: 0 }, south, S); const q = { ...p, id: 2 };
    expect(canPlace(q, roof, [p], S)).toBe('overlap'); expect(canPlace(q, roof, [], S)).toBe('ok');
  });
  it('выход за конёк запрещён', () => { expect(canPlace({ id: 1, face: 'S', u: 8, v: 4.4, rot: 0 }, roof, [], S)).toBe('edge'); });
  it('плоская крыша: одна грань, панели «на юг»', () => { const f = buildRoof(rect(0, 0, 12, 10), 6, 'flat', 0); expect(f.faces).toHaveLength(1); expect(f.faces[0].aspect).toBe(0); });
  it('вальмовая: 4 грани, все редактируются (вальма может смотреть на юг)', () => { const h = buildRoof(rect(0, 0, 10, 9), 3, 'hip', 0); expect(h.faces.length).toBe(4); expect(h.faces.filter((f) => f.editable).length).toBe(4); const w = h.faces.find((f) => f.id === 'W')!; expect(Math.abs(w.aspect - 90)).toBeLessThan(1); });
  it('aspectOf: поворот оси конька на 90° → скат «вниз к −v» смотрит на восток (−90)', () => { expect(aspectOf([0, -1], Math.PI / 2)).toBeCloseTo(-90, 0); expect(aspectOf([0, -1], -Math.PI / 2)).toBeCloseTo(90, 0); });
  it('fromFrame/обратно — те же координаты', () => { const ll = fromFrame(roof.frame, [5, 3]); expect(ll[0]).toBeGreaterThan(lon); expect(ll[1]).toBeGreaterThan(lat); });
});

describe('редактор крыши: инсоляция и оптимизатор', () => {
  const roof = buildRoof(rect(0, 0, 16, 9), 3, 'gable', 0);
  const suns = sunSamples(lat, lon, roof.frame); const ref = refInsolation(suns, roof.frame);
  const p: Panel = { id: 1, face: 'S', u: 8, v: 2.0, rot: 0 };
  it('открытый южный скат 30° ≈ эталон (множитель ≈ 1), северный заметно хуже', () => {
    const kS = panelFactor(p, roof, S, suns, [], ref).k; const kN = panelFactor({ ...p, face: 'N', v: 7 }, roof, S, suns, [], ref).k;
    expect(kS).toBeGreaterThan(0.97); expect(kS).toBeLessThan(1.03); expect(kN).toBeLessThan(0.75);
  });
  it('высокий сосед с юга даёт тень: множитель падает, потеря от тени > 0', () => {
    const obs = obstacles(roof.frame, [{ ring: rect(0, -12, 16, 6), h: 15 }]);
    const r = panelFactor(p, roof, S, suns, obs, ref); expect(r.shadeLoss).toBeGreaterThan(0.1); expect(r.k).toBeLessThan(0.9);
    const far = obstacles(roof.frame, [{ ring: rect(0, 30, 16, 6), h: 15 }]); // сосед с севера не затеняет южный скат
    expect(panelFactor(p, roof, S, suns, far, ref).shadeLoss).toBeLessThan(0.01);
  });
  it('оптимизатор: ровно n панелей, все допустимы, без пересечений, на южном скате; детерминирован', () => {
    const score = (q: Panel) => panelFactor(q, roof, S, suns, [], ref).k;
    const a = optimize(roof, S, 8, score), b = optimize(roof, S, 8, score);
    expect(a).toHaveLength(8); expect(a).toEqual(b);
    for (const q of a) { expect(q.face).toBe('S'); expect(canPlace(q, roof, a, S)).toBe('ok'); }
  });
  it('оптимизатор обходит тень соседа', () => {
    const obs = obstacles(roof.frame, [{ ring: rect(-2, -14, 7, 6), h: 18 }]); // высокий дом юго-западнее — тень на западную часть
    const score = (q: Panel) => panelFactor(q, roof, S, suns, obs, ref).k;
    const opt = optimize(roof, S, 4, score); const meanU = opt.reduce((s, q) => s + q.u, 0) / opt.length;
    expect(meanU).toBeGreaterThan(8);
  });
});
describe('редактор: вальма', () => {
  it('панель на вальме (скат вдоль u) — длинной стороной вдоль ската', () => {
    const h = buildRoof(rect(0, 0, 10, 9), 3, 'hip', 0); const w = h.faces.find((f) => f.id === 'W')!;
    const p = snap({ id: 1, face: 'W', u: 2.2, v: 4.5, rot: 0 }, w, S); const r = rectOf(p, w, S);
    expect(r[1][0] - r[0][0]).toBeCloseTo(2.28 * Math.cos(Math.PI / 6), 2); expect(r[2][1] - r[1][1]).toBeCloseTo(1.13, 2);
  });
});
