// v5.2: браузерная проверка экрана «Ветер»: открыть из карточки, вердикт, роза/график, зоны тени, частицы, ветряк, перестановка мачты кликом, высота мачты.
import { chromium } from '@playwright/test';
const BASE = process.env.BASE || 'http://localhost:4173'; const OUT = process.env.OUT || '/workspace/kun-shatyr-shots/v5';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let fails = 0; const ok = (c, m) => { console.log(c ? '✓' : '✗', m); if (!c) fails++; }; const errs = [];
for (const [w, h, tag, th] of [[1440, 900, 'd', 'light'], [390, 844, 'm', 'dark']]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: tag === 'm', hasTouch: tag === 'm' });
  await ctx.addInitScript((t) => { localStorage.setItem('ks-onb', '1'); localStorage.setItem('ks-theme', t); }, th);
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(BASE + '/#/map'); await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  await p.click('#demoHouse'); await p.waitForSelector('#windBtn'); await p.waitForTimeout(1500);
  await p.click('#windBtn'); await p.waitForSelector('.w-verdict', { timeout: 30000 }); await p.waitForTimeout(2500);
  const v = await p.textContent('.w-verdict'); ok(/Невыгодно|Сомнительно|окупиться/.test(v), `${tag}: вердикт — «${v.slice(0, 60)}…»`);
  const k = await p.$$eval('.w-kpis .kpi b', (e) => e.map((x) => x.textContent.trim())); ok(k.length === 4 && /кВт·ч/.test(k[0]), `${tag}: цифры ${JSON.stringify(k)}`);
  ok(await p.$('.w-rose path') !== null, `${tag}: роза ветров`);
  ok(await p.$('.w-particles') !== null, `${tag}: частицы ветра`); ok(await p.$('.w-turbine') !== null, `${tag}: ветряк на карте`);
  const vis = await p.evaluate(() => window.__map?.getLayoutProperty?.('wake-fill', 'visibility')); if (vis !== undefined) ok(vis === 'visible', `${tag}: зоны ветровой тени видны`);
  await p.screenshot({ path: `${OUT}/${tag}-wind-01.png` });
  const k1 = k[0]; await p.evaluate(() => { const r = document.querySelector('#wHub'); r.value = '30'; r.dispatchEvent(new Event('input', { bubbles: true })); }); await p.waitForTimeout(800);
  const k2 = await p.textContent('.w-kpis .kpi b'); ok(k2 !== k1, `${tag}: мачта 30 м → ${k2} (было ${k1})`);
  const tag1 = await p.textContent('.w-tag');
  const box = await p.$eval('canvas.maplibregl-canvas', (c) => { const r = c.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
  await p.mouse.click(box[0] + box[2] * 0.25, box[1] + box[3] * 0.25); await p.waitForTimeout(1200);
  const site = await p.textContent('.w-site'); ok(/150 м/.test(site), `${tag}: мачта переставлена, проверка площадки: ${site.slice(0, 70)}…`);
  await p.screenshot({ path: `${OUT}/${tag}-wind-02-moved.png` }); void tag1;
  await p.click('#modeBack'); await p.waitForTimeout(600); ok(await p.$('.w-particles') === null && await p.$('.kpis.big') !== null, `${tag}: назад к дому — частицы убраны`);
  await ctx.close();
}
console.log('errors', errs); ok(errs.length === 0, 'без ошибок JS'); await b.close(); console.log(fails ? 'FAIL' : 'OK'); process.exit(fails ? 1 : 0);
