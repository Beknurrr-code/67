import { describe, it, expect } from 'vitest';
import { buildMesh } from '../src/roofmesh';
import { buildTurbineParts } from '../src/wind/turbinemesh';
import type { LngLat } from '../src/layout';
// дом 12×8 м
const o: LngLat = [71.44, 51.17]; const kx = 111320 * Math.cos((o[1] * Math.PI) / 180), ky = 110540;
const ring: LngLat[] = [[0, 0], [12, 0], [12, 8], [0, 8]].map(([x, y]) => [o[0] + x / kx, o[1] + y / ky]);
describe('крыша на карте без ступенек и 3D-турбина (v5.3)', () => {
  it('двускатная: 2 ската + 2 фронтона, высоты от карниза до конька', () => {
    const { tris, roof } = buildMesh({ ring, eave: 3, kind: 'gable', angleDeg: 0, pitch: 30, panels: [], dark: false });
    const z: number[] = []; for (let i = 2; i < tris.length; i += 6) z.push(tris[i]);
    expect(Math.min(...z)).toBeCloseTo(3, 1); expect(Math.max(...z)).toBeCloseTo(roof.ridge, 1);
    expect(roof.ridge).toBeCloseTo(3 + 4 * Math.tan(Math.PI / 6), 1);
    const n = tris.length / 18; expect(n).toBe(4 + 8); // 2 ската по 2 треугольника + 2 фронтона из 2 половин-четырёхугольников
  });
  it('вальмовая: 4 ската, без вертикальных фронтонов', () => {
    const { tris } = buildMesh({ ring, eave: 3, kind: 'hip', angleDeg: 0, pitch: 30, panels: [], dark: false });
    expect(tris.length / 18).toBe(2 + 2 + 1 + 1); // 2 трапеции (по 2) + 2 треугольника
  });
  it('панель лежит на скате (над плоскостью на ≈7–10 см), рама, стекло и UV сетки ячеек', () => {
    const p: LngLat[] = [[2, 0.6], [3.1, 0.6], [3.1, 2.6], [2, 2.6]].map(([x, y]) => [o[0] + x / kx, o[1] + y / ky]);
    const { tris, uvs } = buildMesh({ ring, eave: 3, kind: 'gable', angleDeg: 0, pitch: 30, panels: [{ ring: p, drop: 0, sh: false }], dark: true, sun: [-0.3, -0.4, 0.1] });
    const base = buildMesh({ ring, eave: 3, kind: 'gable', angleDeg: 0, pitch: 30, panels: [], dark: true }).tris.length;
    expect((tris.length - base) / 18).toBe(4);
    expect(uvs.length / 2).toBe(tris.length / 6);
    // последние 6 вершин — стекло панели, у них UV ∈ [0, 1]
    const glassUvs = uvs.slice(-12);
    expect(glassUvs.every((v) => v >= 0 && v <= 1)).toBe(true);
    for (let i = base; i < tris.length; i += 6) { const y = tris[i + 1]; const roofZ = 3 + Math.min(y, 8 - y) * Math.tan(Math.PI / 6); expect(tris[i + 2] - roofZ).toBeGreaterThan(0.05); expect(tris[i + 2] - roofZ).toBeLessThan(0.12); }
  });
  it('buildTurbineParts строит 3D-мачту заданной высоты и 3-лопастной ротор', () => {
    const t18 = buildTurbineParts({ mast: o, hubM: 18, rotorM: 4.5, windFromDeg: 225, windSpeedMs: 5.2, siteOk: true, dark: false });
    expect(t18.tower.length).toBeGreaterThan(18 * 10);
    expect(t18.rotor.length).toBeGreaterThan(18 * 12);
    expect(t18.hubOffset[2]).toBeGreaterThan(18);
  });
});
