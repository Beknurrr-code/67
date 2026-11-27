// v5.2 D: скрин скатной крыши на карте (гладкие скаты + панели) — светлая и тёмная тема
import { chromium } from '@playwright/test';
const BASE = process.env.BASE || 'http://localhost:4173'; const OUT = process.env.OUT || '/workspace/kun-shatyr-shots/v5';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errs = [];
for (const th of ['light', 'dark']) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript((t) => { localStorage.setItem('ks-onb', '1'); localStorage.setItem('ks-theme', t); }, th);
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'warning' && /roof mesh/.test(m.text())) errs.push(m.text()); });
  await p.goto(BASE + '/#/map'); await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  await p.click('#demoHouse'); await p.waitForSelector('.kpis.big .kpi b'); await p.waitForTimeout(1500);
  await p.evaluate(() => { const d = document.querySelector('#moreFold'); if (d) d.open = true; });
  await p.selectOption('#roofType', 'pitched'); await p.waitForTimeout(3500);
  await p.evaluate(() => { const m = window.__map; m.jumpTo({ zoom: 20.3, pitch: 62, bearing: m.getBearing() + 25 }); }); await p.waitForTimeout(3000);
  await p.screenshot({ path: `${OUT}/d-roof-pitched-${th}.png` }); await ctx.close();
}
console.log('errors', errs); await b.close();
