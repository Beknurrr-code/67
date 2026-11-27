import { describe, it, expect } from 'vitest';
import { roofModel } from '../src/roof';
import { layoutBest, polygonAreaM2, type LngLat } from '../src/layout';

const lon = 71.44, lat = 51.17, m = 1 / 111000, k = 1 / Math.cos((lat * Math.PI) / 180);
const rect = (w: number, d: number): LngLat[] => [[lon, lat], [lon + w * m * k, lat], [lon + w * m * k, lat + d * m], [lon, lat + d * m]];
const opts = { panelLen: 2.28, panelWid: 1.13, setback: 0.5, rowPitch: 1.7, flat: false };

describe('3D-модель крыши (v4.1)', () => {
  it('дом 16×8 м (длинная сторона восток–запад): двускатная, конёк = карниз + 4 м × tg30° ≈ +2,31 м', () => {
    const r = rect(16, 8); const lay = layoutBest(r, opts, true);
    const mdl = roofModel(r, 3, false, lay.angleDeg, lay.aspectDeg, lay.rings);
    expect(mdl.kind).toBe('gable');
    expect(mdl.ridgeH).toBeCloseTo(3 + 4 * Math.tan(Math.PI / 6), 1);
    expect(Math.max(...mdl.roof.map((p) => p.h))).toBeLessThanOrEqual(mdl.ridgeH + 1e-6);
    // площадь ступенек ≈ площадь дома в плане
    const s = mdl.roof.reduce((a, p) => a + polygonAreaM2(p.ring), 0);
    expect(Math.abs(s - polygonAreaM2(r)) / polygonAreaM2(r)).toBeLessThan(0.02);
  });
  it('панели на южном скате: азимут ≈ 0° (юг), высота растёт к коньку (северу)', () => {
    const r = rect(16, 8); const lay = layoutBest(r, opts, true);
    expect(Math.abs(lay.aspectDeg)).toBeLessThanOrEqual(1);
    const mdl = roofModel(r, 3, false, lay.angleDeg, lay.aspectDeg, lay.rings);
    expect(mdl.panels.length).toBeGreaterThan(0);
    const p0 = mdl.panels.filter((p) => p.i === 0);
    const lat0 = (p: { ring: LngLat[] }) => p.ring.reduce((a, q) => a + q[1], 0) / p.ring.length;
    const south = p0.reduce((a, b) => (lat0(a) < lat0(b) ? a : b)), north = p0.reduce((a, b) => (lat0(a) > lat0(b) ? a : b));
    expect(north.b).toBeGreaterThan(south.b); // уклон 30°: выше к коньку
    expect((north.b - south.b) / ((lat0(north) - lat0(south)) / m)).toBeCloseTo(Math.tan(Math.PI / 6), 1);
    // все панели — над поверхностью крыши и ниже конька
    for (const p of mdl.panels) { expect(p.b).toBeGreaterThan(3); expect(p.b).toBeLessThan(mdl.ridgeH + 0.2); }
  });
  it('почти квадратный дом — вальмовая (четырёхскатная) крыша', () => {
    const r = rect(10, 9); const lay = layoutBest(r, opts, true);
    expect(roofModel(r, 3, false, lay.angleDeg, lay.aspectDeg, lay.rings).kind).toBe('hip');
  });
  it('плоская крыша: панели на стойках, нижний край — к солнцу (югу)', () => {
    const r = rect(14, 10); const lay = layoutBest(r, { ...opts, flat: true }, false);
    const mdl = roofModel(r, 4, true, lay.angleDeg, lay.aspectDeg, lay.rings);
    expect(mdl.kind).toBe('flat'); expect(mdl.roof).toHaveLength(0);
    const p0 = mdl.panels.filter((p) => p.i === 0); const lat0 = (p: { ring: LngLat[] }) => p.ring.reduce((a, q) => a + q[1], 0) / p.ring.length;
    const south = p0.reduce((a, b) => (lat0(a) < lat0(b) ? a : b)), north = p0.reduce((a, b) => (lat0(a) > lat0(b) ? a : b));
    expect(north.b).toBeGreaterThan(south.b);
  });
  it('панель в тени помечается', () => {
    const r = rect(16, 8); const lay = layoutBest(r, opts, true);
    const mdl = roofModel(r, 3, false, lay.angleDeg, lay.aspectDeg, lay.rings, 30, 2.28, new Set([0]));
    expect(mdl.panels.filter((p) => p.i === 0).every((p) => p.sh === 1)).toBe(true);
    expect(mdl.panels.filter((p) => p.i === 1).every((p) => p.sh === 0)).toBe(true);
  });
});
