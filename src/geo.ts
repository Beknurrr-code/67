// Геодезия для линейки (v4): расстояние по гаверсинусу и площадь контура.
import { polygonAreaM2, type LngLat } from './layout';

export const distM = (a: LngLat, b: LngLat) => { const R = 6371008.8, r = Math.PI / 180; const dLat = (b[1] - a[1]) * r, dLon = (b[0] - a[0]) * r; const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
export function measureStats(pts: LngLat[]) {
  let d = 0; for (let i = 1; i < pts.length; i++) d += distM(pts[i - 1], pts[i]);
  return { dist: d, area: pts.length >= 3 ? polygonAreaM2(pts) : 0, perim: pts.length >= 3 ? d + distM(pts[pts.length - 1], pts[0]) : 0 };
}
