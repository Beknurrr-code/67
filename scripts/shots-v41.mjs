// Скриншоты v4.1: простая карточка, «Ещё», онбординг, скатная крыша, солнце (полдень/утро/вечер/ночь), здание вне районов (Алматы)
import { chromium } from '@playwright/test';
import fs from 'node:fs';
const OUT = process.env.OUT || '/workspace/kun-shatyr-shots/v4.1'; fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.BASE || 'http://localhost:4173';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errs = [];
const snap = async (p, n) => { await p.screenshot({ path: `${OUT}/${n}.png` }); console.log('saved', n); };
const setv = (p, id, v) => p.evaluate(([id, v]) => { const e = document.querySelector(id); e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, [id, v]);
for (const [w, h, tag] of [[1440, 900, 'v'], [390, 844, 'vm']]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: tag === 'vm' ? 2 : 1 });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '/#/map'); await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 }); await p.waitForTimeout(3000);
  await snap(p, `${tag}01-onboarding`); await p.click('#onbOk2'); await p.waitForTimeout(400);
  await snap(p, `${tag}02-empty-map`);
  await p.click('#layersBtn'); await p.waitForTimeout(500); await snap(p, `${tag}03-menu-more`); await p.click('#layersBtn').catch(() => {}); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.evaluate(() => { const pop = document.querySelector('#layersPop'); if (pop) pop.hidden = true; });
  // клик по частному дому → скатная крыша
  await p.evaluate(() => window.__selectFirst(7, { zoom: 19.2, pitch: 58, bearing: 160 })); await p.waitForTimeout(3000);
  await p.evaluate(() => { const d = document.querySelector('#moreFold'); d.open = true; const s = document.querySelector('#roofType'); s.value = 'pitched'; s.dispatchEvent(new Event('change', { bubbles: true })); d.open = false; }); await p.waitForTimeout(3000);
  await setv(p, '#sunMonth', 6); await setv(p, '#sunHour', 12.25); await p.waitForTimeout(2500); await snap(p, `${tag}04-pitched-june-noon`);
  if (tag === 'v') {
    await setv(p, '#sunHour', 8); await p.waitForTimeout(2500); await snap(p, `${tag}05-june-8h-shadows-west`);
    await setv(p, '#sunHour', 20.5); await p.waitForTimeout(2500); await snap(p, `${tag}06-june-sunset`);
    await setv(p, '#sunMonth', 12); await setv(p, '#sunHour', 13); await p.waitForTimeout(2500); await snap(p, `${tag}07-december-13h-long-shadows`);
    await setv(p, '#sunHour', 21.5); await p.waitForTimeout(2500); await snap(p, `${tag}08-night`);
    await p.evaluate(() => { const d = document.querySelector('#moreFold'); d.open = true; }); await p.waitForTimeout(400); await snap(p, `${tag}09-details-open`);
    // здание вне районов: Алматы, Медеу
    await p.selectOption('#city', 'almaty'); await p.waitForTimeout(3000);
    await p.evaluate(() => window.__map.jumpTo({ center: [76.98, 43.205], zoom: 18.3, pitch: 55, bearing: 0 })); await p.waitForTimeout(5000);
    const box = await p.locator('.maplibregl-canvas').boundingBox(); let pt = null;
    for (let r = 0; r < 300 && !pt; r += 20) for (let a = 0; a < 8 && !pt; a++) { const x = 380 + r * Math.cos(a), y = 420 + r * Math.sin(a); if (await p.evaluate(([x, y]) => window.__pick(x, y), [x, y])) pt = [x, y]; }
    if (pt) { await p.mouse.click(box.x + pt[0], box.y + pt[1]); await p.waitForTimeout(5000); await snap(p, `${tag}10-almaty-any-building`); }
  }
  await ctx.close();
}
console.log('errors', errs);
await b.close();
