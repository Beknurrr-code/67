// v4: вырезки Microsoft Global ML Building Footprints для новых районов (ленивая загрузка по районам).
// Источник: https://github.com/microsoft/GlobalMLBuildingFootprints (ODbL), список тайлов — dataset-links.csv.
// Запуск: node scripts/build-districts.mjs  → public/data/d/<city>-<district>.geojson
// Координаты округляются до 6 знаков (~0,1 м), свойства — только id. Дубли с OSM и улицы — затем scripts/precompute-dedup.mjs.
import fs from 'node:fs';
import zlib from 'node:zlib';
import readline from 'node:readline';
import { Readable } from 'node:stream';
import { NEW_DISTRICTS } from './districts.mjs';

const LINKS = process.env.MS_LINKS || '/workspace/msbf/links.csv';
const CACHE = process.env.MS_CACHE || '/workspace/msbf/qk';
fs.mkdirSync(CACHE, { recursive: true }); fs.mkdirSync('public/data/d', { recursive: true });

const links = new Map();
for (const line of fs.readFileSync(LINKS, 'utf8').split('\n')) { const [loc, qk, url] = line.split(','); if (loc === 'Kazakhstan') { (links.get(qk) || links.set(qk, []).get(qk)).push(url); } }

function quadkey(lon, lat, z = 9) {
  const x = Math.floor(((lon + 180) / 360) * 2 ** z);
  const s = Math.sin((lat * Math.PI) / 180); const y = Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 2 ** z);
  let q = ''; for (let i = z; i > 0; i--) { let d = 0; const m = 1 << (i - 1); if (x & m) d++; if (y & m) d += 2; q += d; } return q;
}
async function fetchQk(qk) {
  const urls = links.get(qk); if (!urls) throw new Error('нет тайла ' + qk);
  const files = [];
  for (const [i, u] of urls.entries()) {
    const f = `${CACHE}/${qk}-${i}.csv.gz`; files.push(f);
    if (fs.existsSync(f) && fs.statSync(f).size > 0) continue;
    const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`);
    fs.writeFileSync(f + '.tmp', Buffer.from(await r.arrayBuffer())); fs.renameSync(f + '.tmp', f);
    console.log('скачан', qk, (fs.statSync(f).size / 1e6).toFixed(1), 'МБ');
  }
  return files;
}
const r6 = (x) => Math.round(x * 1e6) / 1e6;

for (const d of NEW_DISTRICTS) {
  const out = `public/data/d/${d.city}-${d.id}.geojson`;
  if (fs.existsSync(out) && !process.argv.includes('--force')) { console.log('есть', out); continue; }
  const [w, s, e, n] = d.bbox;
  const qks = new Set([quadkey(w, s), quadkey(e, s), quadkey(w, n), quadkey(e, n)]);
  const feats = [];
  for (const qk of qks) for (const f of await fetchQk(qk)) {
    const rl = readline.createInterface({ input: fs.createReadStream(f).pipe(zlib.createGunzip()) });
    for await (const line of rl) {
      if (!line.trim()) continue;
      const g = JSON.parse(line).geometry; if (g.type !== 'Polygon') continue;
      const ring = g.coordinates[0]; let cx = 0, cy = 0; for (const p of ring) { cx += p[0]; cy += p[1]; } cx /= ring.length; cy /= ring.length;
      if (cx < w || cx > e || cy < s || cy > n) continue;
      feats.push({ type: 'Feature', properties: { id: feats.length }, geometry: { type: 'Polygon', coordinates: [ring.map((p) => [r6(p[0]), r6(p[1])])] } });
    }
  }
  const fc = { type: 'FeatureCollection', name: `${d.city}-${d.id}`, kun_shatyr_source: { data: 'Microsoft Global ML Building Footprints (ODbL)', bbox: d.bbox, quadkeys: [...qks], built: new Date().toISOString().slice(0, 10) }, features: feats };
  fs.writeFileSync(out, JSON.stringify(fc));
  console.log(out, feats.length, 'контуров', (fs.statSync(out).size / 1e6).toFixed(2), 'МБ');
}
