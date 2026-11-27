// Скриншоты v4 (desktop + mobile): регресс тура и цифр v3 + новые экраны. Кабинет с сервером снимает scripts/e2e-v4.mjs (e01–e08), ассистента — check-assistant.mjs (a01–a04), районы — check-districts.mjs (c01–c05). Нужен запущенный `npm run preview` (порт 4173).
import { chromium } from '@playwright/test';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://localhost:4173';
const OUT = process.env.OUT || '/workspace/kun-shatyr-shots/v4';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
const results = {};
async function ctx(vp, theme = 'light', onb = true) {
  const c = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, acceptDownloads: true });
  await c.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  const p = await c.newPage();
  p.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  await p.addInitScript(([th, ob]) => { if (!localStorage.getItem('ks-theme')) localStorage.setItem('ks-theme', th); if (ob) localStorage.setItem('ks-onb', '1'); }, [theme, onb]);
  return p;
}
const snap = async (p, n, full = false) => { await p.screenshot({ path: `${OUT}/${n}.png`, fullPage: full }); console.log('saved', n); };
const ready = async (p, ms = 4000) => { await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 }); await p.waitForTimeout(ms); };
const D = { width: 1440, height: 900 }, M = { width: 390, height: 844 };
const only = process.env.ONLY;

if (!only || only === 'tour') {
  // --- Демо-тур: снимки на каждом шаге ---
  const p = await ctx(D);
  await p.goto(BASE + '/?demo=1'); await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  const seen = new Set(); let t0 = Date.now(); let k = 0; let tStart = 0;
  while (Date.now() - t0 < 90000) {
    const cap = await p.evaluate(() => { const c = document.querySelector('#caption'); return c && !c.hidden ? c.textContent.trim().slice(0, 40) : ''; });
    if (!cap && seen.size > 3) { await p.waitForFunction(() => window.__tourMs > 0, null, { timeout: 30000 }).catch(() => {}); console.log('TOUR_DURATION_S', ((await p.evaluate(() => window.__tourMs)) / 1000).toFixed(1)); break; }
    if (cap && !tStart) tStart = Date.now();
    if (cap && !seen.has(cap)) { seen.add(cap); await p.waitForTimeout(cap.startsWith('3/7Нажимаем') ? 600 : 2200); k++; await snap(p, `t${String(k).padStart(2, '0')}-tour`); }
    await p.waitForTimeout(250);
  }
  await p.close();
}
if (!only || only === 'desk') {
  let p = await ctx(D, 'light', false);
  await p.goto(BASE + '/#/'); await p.waitForTimeout(1500);
  await snap(p, 'd01-landing-hero');
  await snap(p, 'd02-landing-full', true);
  await p.goto(BASE + '/#/map'); await ready(p, 5000);
  await snap(p, 'd03-map-onboarding');
  await p.click('#onbOk');
  await p.evaluate(() => window.__selectExample({ zoom: 19.3, pitch: 58, bearing: -25 })); await p.waitForTimeout(8000);
  await snap(p, 'd04-result-card');
  await p.evaluate(() => { const d = document.querySelector('#moreFold'); if (d) d.open = true; }); await p.waitForTimeout(400);
  await p.evaluate(() => document.querySelector('#variantsCard, .variant')?.scrollIntoView({ block: 'center' })); await p.waitForTimeout(300);
  await snap(p, 'd04b-details-variants');
  console.log('EXAMPLE', JSON.stringify(await p.evaluate(() => { const S = window.__S; return { rows: [...document.querySelectorAll('#sbody .row')].slice(0, 12).map((r) => r.innerText.replace(/\s+/g, ' ')), kpi: [...document.querySelectorAll('.kpi b')].map((x) => x.textContent), aspect: S.aspect, mode: S.layoutMode, src: S.yield.source, E_y: S.yield.E_y, E_m: S.yield.E_m, variants: [...document.querySelectorAll('.variant')].map((x) => x.innerText.replace(/\n/g, ' | ')) }; })));
  await p.click('.variant >> nth=2'); await p.waitForTimeout(2500);
  await snap(p, 'd05-variant-max');
  await p.click('.variant >> nth=1'); await p.waitForTimeout(2000);
  await p.evaluate(() => { const set = (id, v) => { const e = document.querySelector(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }; set('#sunMonth', 12); set('#sunHour', 13); }); await p.waitForTimeout(2500);
  await p.evaluate(() => window.__map.easeTo({ zoom: 18.4, pitch: 50, duration: 0 })); await p.waitForTimeout(2500);
  await snap(p, 'd06-sun-december-13h');
  await p.evaluate(() => { const set = (id, v) => { const e = document.querySelector(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }; set('#sunMonth', 6); set('#sunHour', 19); }); await p.waitForTimeout(2500);
  await snap(p, 'd07-sun-june-19h');
  await p.evaluate(() => document.querySelector('.chart').scrollIntoView({ block: 'center' })); await p.waitForTimeout(300);
  await snap(p, 'd08-monthly-chart');
  // возвращаем 9 панелей (≈5 кВт, как в цифрах для слайдов) перед «Поделиться» и отчётом
  await p.evaluate(() => { const e = document.querySelector('#panels'); e.value = 9; e.dispatchEvent(new Event('input', { bubbles: true })); }); await p.waitForTimeout(1200);
  await p.evaluate(() => document.querySelector('#shareBtn').scrollIntoView({ block: 'center' }));
  await p.click('#shareBtn'); await p.waitForTimeout(800);
  const share = await p.inputValue('#shareUrl');
  await snap(p, 'd09-share-link');
  await p.evaluate(() => { const d = document.querySelector('#moreFold'); if (d) d.open = true; }); await p.waitForTimeout(400); await p.click('#reportBtn'); await p.waitForTimeout(1500);
  await snap(p, 'd10-report', true);
  await p.waitForTimeout(2800); // тост «Сохранено» исчезает
  await p.emulateMedia({ media: 'print' }); await snap(p, 'd11-report-print-preview', true);
  await p.pdf({ path: `${OUT}/report-example.pdf`, format: 'A4', printBackground: true }).catch((e) => console.log('pdf', e.message));
  await p.emulateMedia({ media: 'screen' });
  // ссылка «Поделиться» в чистом браузере
  const p2 = await ctx(D);
  await p2.goto(share); await ready(p2, 8000);
  await snap(p2, 'd12-opened-share-link');
  console.log('share-check', await p2.evaluate(() => ({ panels: document.querySelector('#panels')?.value, kwh: document.querySelectorAll('.kpi b')[1]?.textContent })));
  await p2.close();
  await p.goto(BASE + '/#/map?tab=akimat'); await p.waitForTimeout(1500);
  await p.evaluate(() => window.__map.jumpTo({ center: [71.4425, 51.1745], zoom: 15.6, pitch: 35, bearing: 0 })); await p.waitForTimeout(5000);
  await p.click('#coalToggle'); await p.waitForTimeout(2500);
  await snap(p, 'd13-akimat-top-streets');
  console.log('AKIMAT', JSON.stringify(await p.evaluate(() => ({ kpi: [...document.querySelectorAll('#sbody .kpi')].map((x) => x.innerText.replace(/\s+/g, ' ')), top: [...document.querySelectorAll('.trow')].map((x) => x.innerText.replace(/\s+/g, ' ')) }))));
  await p.fill('#akMin', '120'); await p.dispatchEvent('#akMin', 'change'); await p.waitForTimeout(2000);
  await snap(p, 'd14-akimat-filter-120m2');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#csvBtn')]);
  await dl.saveAs(`${OUT}/akimat-export-example.csv`); console.log('csv saved');
  // v4: панель слоёв + хороплет, рельеф Алматы
  await p.goto(BASE + '/#/map'); await p.waitForTimeout(1500);
  await p.evaluate(() => window.__map.jumpTo({ center: [71.4425, 51.1745], zoom: 15.4, pitch: 45, bearing: 0 })); await p.waitForTimeout(3000);
  await p.click('#layersBtn').catch(() => {}); await p.waitForTimeout(600);
  await p.click('#layersPop [data-ly=choro]').catch(() => {}); await p.waitForTimeout(3000);
  await snap(p, 'd15-layers-choropleth');
  await p.keyboard.press('Escape');
  await p.goto(BASE + '/#/nope'); await p.waitForTimeout(800);
  await snap(p, 'd17-404');
  await p.click('#lang button[data-l=kk]'); await p.goto(BASE + '/#/'); await p.waitForTimeout(1200);
  await snap(p, 'd18-landing-kk');
  await p.click('#lang button[data-l=ru]');
  await p.close();
  // тёмная тема
  p = await ctx(D, 'dark');
  await p.goto(BASE + '/#/map'); await ready(p, 4000);
  await p.evaluate(() => window.__selectExample({ zoom: 19.0, pitch: 60, bearing: 20 })); await p.waitForTimeout(8000);
  await snap(p, 'd19-dark-result');
  await p.close();
}
if (!only || only === 'mob') {
  const p = await ctx(M);
  await p.goto(BASE + '/#/'); await p.waitForTimeout(1200);
  await snap(p, 'm01-landing');
  await p.goto(BASE + '/#/map'); await ready(p, 4000);
  await p.evaluate(() => window.__selectExample({ zoom: 19.0, pitch: 55, bearing: -25 })); await p.waitForTimeout(8000);
  await snap(p, 'm02-result');
  await p.evaluate(() => { const d = document.querySelector('#moreFold'); if (d) d.open = true; }); await p.waitForTimeout(400);
  await p.evaluate(() => document.querySelector('#variantsCard')?.scrollIntoView()); await p.waitForTimeout(300);
  await snap(p, 'm03-variants');
  await p.click('#reportBtn'); await p.waitForTimeout(1200);
  await snap(p, 'm04-report');
  await p.goto(BASE + '/#/map'); await p.waitForTimeout(1000);
  await p.evaluate(() => { window.__tour(); }); await p.waitForTimeout(16000);
  await snap(p, 'm05-tour');
  await p.keyboard.press('Escape');
  await p.close();
}
console.log('errors:', errors);
await browser.close();
