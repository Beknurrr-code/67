// v4.1: клик по зданию выбирает именно его. Для каждого вида карты (город, 2D/3D) берём видимые здания,
// кликаем мышью в центр их КРЫШИ на экране и сверяем: выбранный контур содержит центр этого здания.
// Эталон «что видно под курсором» — сортировка MapLibre по глубине (queryRenderedFeatures[0]).
import { chromium } from '@playwright/test';
const BASE = process.env.BASE || 'http://localhost:4173', OUT = process.env.OUT || '/workspace/kun-shatyr-shots/v4.1';
const PER = Number(process.env.PER || 6);
const VIEWS0 = [
  { name: 'Астана, Кенесары 3D', city: 'astana', c: [71.4425, 51.1745], z: 18.2, p: 60, b: -25 },
  { name: 'Астана, Кенесары 2D', city: 'astana', c: [71.4440, 51.1752], z: 18.4, p: 0, b: 0 },
  { name: 'Астана, центр (многоэтажки, вне районов) 3D', city: 'astana', c: [71.4304, 51.1282], z: 17.2, p: 62, b: 30 },
  { name: 'Алматы, частный сектор 3D (рельеф)', city: 'almaty', c: null, z: 18.2, p: 60, b: 15 },
  { name: 'Алматы, центр 2D (вне районов)', city: 'almaty', c: [76.9455, 43.2385], z: 17.6, p: 0, b: 0 },
  { name: 'Шымкент, Кайтпас 3D', city: 'shymkent', c: null, z: 18.3, p: 55, b: -40 },
];
const VIEWS = process.env.V ? VIEWS0.filter((_, i) => String(i) === process.env.V) : VIEWS0;
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); await ctx.addInitScript(() => localStorage.setItem('ks-onb', '1'));
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto(BASE + '/#/map'); await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 }); await p.waitForTimeout(1500);
let ok = 0, bad = 0, oldBad = 0, tested = 0; const rows = [];
for (const v of VIEWS) {
  if (await p.inputValue('#city') !== v.city) { await p.selectOption('#city', v.city); await p.waitForTimeout(2500); }
  const center = v.c || await p.evaluate(() => window.__distCenter());
  const view = { center, zoom: v.z, pitch: v.p, bearing: v.b, padding: { top: 0, bottom: 0, left: 0, right: 0 } };
  await p.evaluate((vw) => window.__map.jumpTo(vw), view);
  await p.waitForTimeout(500); await p.evaluate(() => new Promise((r) => { const m = window.__map; const done = () => setTimeout(r, 500); if (m.loaded() && m.areTilesLoaded()) done(); else { m.once('idle', done); setTimeout(r, 8000); } }));
  console.log('вид:', v.name);
  // мишени: видимые здания, у которых центр крыши на экране и это здание первое под курсором
  const targets = await p.evaluate(({ PER }) => {
    const m = window.__map, tr = m.transform, ML = window.__ML;
    const proj = (ll, h) => { const mc = ML.MercatorCoordinate.fromLngLat(ll); const pt = tr.coordinatePoint(mc, h + (m.queryTerrainElevation?.(ll) || 0), tr._pixelMatrix3D || tr.pixelMatrix3D); return [pt.x, pt.y]; };
    const ringsOf = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []).map((pl) => pl[0].slice(0, -1));
    const cen = (r) => { let a = 0, cx = 0, cy = 0; const o = r[0]; for (let i = 0; i < r.length; i++) { const x1 = r[i][0] - o[0], y1 = r[i][1] - o[1], x2 = r[(i + 1) % r.length][0] - o[0], y2 = r[(i + 1) % r.length][1] - o[1]; const f = x1 * y2 - x2 * y1; a += f; cx += (x1 + x2) * f; cy += (y1 + y2) * f; } return [o[0] + cx / (3 * a), o[1] + cy / (3 * a)]; };
    const pip = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c; } return c; };
    const W = m.getCanvas().clientWidth, H = m.getCanvas().clientHeight;
    const all = m.queryRenderedFeatures({ layers: ['ms-3d', 'osm-3d'] });
    const out = []; const seen = new Set();
    let qn = 0;
    for (const f of all) {
      if (out.length >= PER * 4 || qn > 400) break;
      const isMs = f.layer.id === 'ms-3d'; const h = isMs ? (+f.properties.h || 4) : (+f.properties.render_height || 5);
      for (const r of ringsOf(f.geometry)) {
        if (r.length < 4) continue; const c = cen(r); if (!pip(c, r)) continue;
        const key = c.map((x) => x.toFixed(6)).join(','); if (seen.has(key)) continue; seen.add(key);
        const [x, y] = proj(c, h - 0.05);
        if (x < 40 || y < 120 || x > W - 470 || y > H - 110) continue;
        { const cr = m.getCanvas().getBoundingClientRect(); const el = document.elementFromPoint(x + cr.left, y + cr.top); if (!el || !el.classList.contains('maplibregl-canvas')) continue; }
        qn++; const top = m.queryRenderedFeatures([x, y], { layers: ['ms-3d', 'osm-3d'] })[0];
        if (!top || top.layer.id !== f.layer.id || (isMs ? top.properties.id !== f.properties.id : top.id !== f.id)) continue; // заслонено
        // старый алгоритм (v4): точка на земле → кольцо, иначе polys[0]
        const g = m.unproject([x, y]); const gp = [g.lng, g.lat]; const rs = ringsOf(top.geometry);
        const old = rs.find((rr) => pip(gp, rr)) || rs[0]; const oldOk = pip(c, old);
        out.push({ x, y, c, src: isMs ? 'ms' : 'osm', multi: rs.length, oldOk });
      }
    }
    // перемешиваем детерминированно и берём PER штук, по возможности и MS, и OSM
    out.sort((a, b) => ((a.c[0] * 1e7) % 97) - ((b.c[0] * 1e7) % 97));
    const ms = out.filter((t) => t.src === 'ms'), osm = out.filter((t) => t.src === 'osm');
    const pickN = [...ms.slice(0, Math.ceil(PER / 2)), ...osm.slice(0, PER)].slice(0, PER);
    return pickN;
  }, { PER });
  console.log('  мишеней', targets.length);
  for (const t of targets) {
    await p.evaluate((vw) => window.__map.jumpTo(vw), view); await p.waitForTimeout(250);
    await p.evaluate(() => { window.__S.roof = null; });
    const off = await p.evaluate(() => { const r = window.__map.getCanvas().getBoundingClientRect(); return [r.left, r.top]; });
    await p.mouse.click(t.x + off[0], t.y + off[1]); await p.waitForTimeout(350);
    const res = await p.evaluate((c) => { const r = window.__S.roof; if (!r) return { got: false }; let ins = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > c[1]) !== (yj > c[1]) && c[0] < ((xj - xi) * (c[1] - yi)) / (yj - yi) + xi) ins = !ins; } return { got: true, ins }; }, t.c);
    if (process.env.DBG) console.log(JSON.stringify({ el: await p.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id + '.' + document.elementFromPoint(x, y)?.className, [t.x + off[0], t.y + off[1]]), t, res, pk: await p.evaluate(([x, y]) => { const r = window.__pick(x, y); return r && { src: r.src, id: r.id, n: r.ring.length, r0: r.ring[0] }; }, [t.x, t.y]) }));
    tested++; const good = res.got && res.ins; good ? ok++ : bad++; if (!t.oldOk) oldBad++;
    rows.push(`${good ? '✓' : '✗'} ${v.name}: ${t.src}${t.multi > 1 ? ` (мультиполигон из ${t.multi})` : ''} — старый алгоритм ${t.oldOk ? 'верно' : 'ОШИБСЯ БЫ'}`);
  }
  await p.evaluate((vw) => window.__map.jumpTo(vw), view); await p.waitForTimeout(800);
  await p.screenshot({ path: `${OUT}/p-${v.city}-${v.p ? '3d' : '2d'}-${VIEWS.indexOf(v)}.png` });
}
console.log(rows.join('\n'));
console.log(`ИТОГ: проверено ${tested}, верно ${ok}, ошибок ${bad}; старый алгоритм v4 ошибся бы в ${oldBad}`);
console.log('errors:', errs);
await b.close();
if (bad || tested < 20 || errs.length) process.exit(1);
