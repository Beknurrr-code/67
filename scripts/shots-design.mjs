// v5.1: скрины редизайна (лендинг, карточка дома, отчёт, кабинет, редактор) — светлая/тёмная, десктоп/телефон.
import { chromium } from '@playwright/test';
const BASE = process.env.BASE || 'http://localhost:4173'; const OUT = process.env.OUT || '/workspace/kun-shatyr-shots/v5/design';
const ONLY = (process.env.ONLY || 'landing,card,report,cabinet,editor').split(',');
import fs from 'fs'; fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errs = [];
async function page(w, h, theme = 'light', mobile = false) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
  await ctx.addInitScript((t) => { localStorage.setItem('ks-theme', t); localStorage.setItem('ks-onb', '1'); }, theme);
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(String(e))); return p;
}
if (ONLY.includes('landing')) for (const [tag, w, h, th, mob] of [['d-light', 1440, 900, 'light', false], ['d-dark', 1440, 900, 'dark', false], ['m-light', 390, 844, 'light', true]]) {
  const p = await page(w, h, th, mob); await p.goto(BASE + '/#/'); await p.waitForTimeout(1500);
  await p.screenshot({ path: `${OUT}/landing-${tag}-hero.png` });
  // прокрутка, чтобы сработали reveal
  const H = await p.evaluate(() => document.body.scrollHeight); for (let y = 0; y < H; y += 500) { await p.evaluate((yy) => scrollTo(0, yy), y); await p.waitForTimeout(120); }
  await p.waitForTimeout(1600); await p.evaluate(() => scrollTo(0, 0));
  await p.screenshot({ path: `${OUT}/landing-${tag}-full.png`, fullPage: true }); await p.context().close();
}
if (ONLY.includes('card')) for (const [tag, w, h, th, mob] of [['d-light', 1440, 900, 'light', false], ['d-dark', 1440, 900, 'dark', false], ['m-light', 390, 844, 'light', true]]) {
  const p = await page(w, h, th, mob); await p.goto(BASE + '/#/map'); await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  await p.click('#demoHouse'); await p.waitForSelector('.kpis.big .kpi b'); await p.waitForTimeout(4000);
  await p.screenshot({ path: `${OUT}/card-${tag}.png` }); await p.context().close();
}
if (ONLY.includes('report')) { const p = await page(1280, 900); await p.goto(BASE + '/#/map'); await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  await p.click('#demoHouse'); await p.waitForSelector('.kpis.big .kpi b'); await p.waitForTimeout(2500);
  await p.evaluate(() => { const d = document.querySelector('#moreFold'); if (d) d.open = true; });
  const r = await p.$('#reportBtn'); if (r) { await r.click(); await p.waitForTimeout(2500); await p.screenshot({ path: `${OUT}/report.png`, fullPage: true }); } else errs.push('нет #reportBtn'); await p.context().close(); }
if (ONLY.includes('cabinet')) { const p = await page(1280, 900); await p.goto(BASE + '/#/cabinet?role=akimat'); await p.waitForTimeout(2500); await p.screenshot({ path: `${OUT}/cabinet-akimat.png`, fullPage: true }); await p.context().close(); }
if (ONLY.includes('editor')) { const p = await page(1440, 900); await p.goto(BASE + '/#/map'); await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  await p.click('#demoHouse'); await p.waitForSelector('#roofEdBtn'); await p.waitForTimeout(1500); await p.click('#roofEdBtn');
  await p.waitForFunction(() => window.__ed && window.__ed.ready?.() !== false, null, { timeout: 60000 }).catch(() => {}); await p.waitForTimeout(6000);
  await p.screenshot({ path: `${OUT}/editor.png` }); await p.context().close(); }
console.log('errors', errs); await b.close();
