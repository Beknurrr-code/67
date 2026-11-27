// Заранее считает для вырезок Microsoft: dup (дом уже есть в OSM → скрываем, высота из OSM) и st (ближайшая улица OSM ≤≈100 м).
// Делает цифры района и выбор дома для тура детерминированными (не зависят от того, какие тайлы загружены).
// Запуск: npm run preview (порт 4173), затем node scripts/precompute-dedup.mjs [--write] [--legacy]
// v4: по умолчанию — новые районы из scripts/districts.mjs; --legacy — исходные вырезки Астаны и Алматы (их цифры зафиксированы для слайдов, не пересчитывать без нужды).
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import { NEW_DISTRICTS } from './districts.mjs';
const BASE = process.env.BASE || 'http://localhost:4173';
const WRITE = process.argv.includes('--write');
const LEGACY = process.argv.includes('--legacy');
const CITIES = LEGACY
  ? { astana: { city: 'astana', bb: [71.430, 51.168, 71.455, 51.181], url: '/data/astana-footprints.geojson' }, almaty: { city: 'almaty', bb: [76.950, 43.272, 76.972, 43.287], url: '/data/almaty-footprints.geojson' } }
  : Object.fromEntries(NEW_DISTRICTS.map((d) => [`${d.city}-${d.id}`, { city: d.city, bb: d.bbox, url: `/data/d/${d.city}-${d.id}.geojson` }]));
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const out = {};
for (const [key, { city, bb, url }] of Object.entries(CITIES)) {
  const p = await (await browser.newContext({ viewport: { width: 1600, height: 1200 } })).newPage();
  await p.addInitScript(() => localStorage.setItem('ks-onb', '1'));
  await p.goto(`${BASE}/#/map?city=${city}`); await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  await p.evaluate((b) => window.__map.fitBounds([[b[0] - 0.003, b[1] - 0.002], [b[2] + 0.003, b[3] + 0.002]], { pitch: 0, bearing: 0, duration: 0, padding: 0, maxZoom: 14.4 }), bb);
  await p.waitForTimeout(1500);
  await p.evaluate(() => new Promise((r) => { const m = window.__map; if (m.loaded() && m.areTilesLoaded()) r(); else m.once('idle', r); }));
  await p.waitForTimeout(2000);
  const res = await p.evaluate(async (url) => {
    const m = window.__map;
    const fc = await (await fetch(url)).json();
    const centroid = (r) => [r.reduce((s, q) => s + q[0], 0) / r.length, r.reduce((s, q) => s + q[1], 0) / r.length];
    const pip = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c; } return c; };
    const cell = 0.002, grid = new Map(); let osmParts = 0;
    for (const f of m.querySourceFeatures('openmaptiles', { sourceLayer: 'building' })) {
      const g = f.geometry; const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      const h = Number(f.properties.render_height ?? 4);
      for (const poly of polys) { osmParts++; const c = centroid(poly[0]); const k = `${Math.floor(c[0] / cell)},${Math.floor(c[1] / cell)}`; (grid.get(k) || grid.set(k, []).get(k)).push({ ring: poly[0], h }); }
    }
    const lines = []; const seen = new Set();
    for (const f of m.querySourceFeatures('openmaptiles', { sourceLayer: 'transportation_name' })) {
      const pr = f.properties; const name = pr['name:ru'] || pr.name || pr['name:latin']; if (!name) continue;
      const g = f.geometry; const ls = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
      for (const l of ls) { const k = name + l[0]; if (seen.has(k)) continue; seen.add(k); const pts = []; for (let i = 0; i < l.length - 1; i++) for (let t = 0; t < 1; t += 0.25) pts.push([l[i][0] + (l[i + 1][0] - l[i][0]) * t, l[i][1] + (l[i + 1][1] - l[i][1]) * t]); pts.push(l[l.length - 1]); lines.push([name, pts]); }
    }
    let dup = 0, st = 0;
    const props = fc.features.map((f) => {
      const c = centroid(f.geometry.coordinates[0].slice(0, -1)); const kx = Math.floor(c[0] / cell), ky = Math.floor(c[1] / cell);
      const p = { id: f.properties.id };
      outer: for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const o of grid.get(`${kx + dx},${ky + dy}`) || []) if (pip(c, o.ring)) { p.dup = 1; p.h = o.h; dup++; break outer; }
      const kxs = Math.cos((c[1] * Math.PI) / 180); let best = '', bd = 0.0012 ** 2;
      for (const [name, pts] of lines) for (const q of pts) { const ddx = (q[0] - c[0]) * kxs, ddy = q[1] - c[1]; const d = ddx * ddx + ddy * ddy; if (d < bd) { bd = d; best = name; } }
      if (best) { p.st = best; st++; }
      return p;
    });
    return { props, dup, st, osmParts, lines: lines.length, total: fc.features.length, zoom: m.getZoom() };
  }, url);
  console.log(key, { total: res.total, dup: res.dup, withStreet: res.st, osmParts: res.osmParts, streetLines: res.lines, zoom: res.zoom.toFixed(2) });
  out[key] = res;
  await p.close();
}
await browser.close();
fs.writeFileSync('/tmp/dedup-result.json', JSON.stringify(Object.fromEntries(Object.entries(out).map(([c, r]) => [c, r.props]))));
if (WRITE) {
  for (const [key, r] of Object.entries(out)) {
    const file = 'public' + CITIES[key].url; const fc = JSON.parse(fs.readFileSync(file, 'utf8'));
    fc.features.forEach((f, i) => { const p = r.props[i]; if (p.id !== f.properties.id) throw new Error('id mismatch'); f.properties = { id: p.id, ...(p.dup ? { dup: 1, h: p.h } : {}), ...(p.st ? { st: p.st } : {}) }; });
    fc.kun_shatyr_dedup = { date: '2026-11-27', method: 'центр контура Microsoft внутри здания OSM (OpenFreeMap, тайлы z14) → dup=1; st — ближайшая подписанная улица OSM ≤≈100 м', dup: r.dup, total: r.total };
    fs.writeFileSync(file, JSON.stringify(fc));
    console.log('written', file);
  }
}
