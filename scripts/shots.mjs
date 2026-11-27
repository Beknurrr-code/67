// Скриншоты v2 (desktop + mobile). Нужен запущенный `npm run preview`.
import { chromium } from '@playwright/test';
const BASE = process.env.BASE || 'http://localhost:4173';
const OUT = process.env.OUT || '/workspace/kun-shatyr-shots/v2';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
async function ctx(vp, theme = 'light') {
  const c = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, colorScheme: theme });
  const p = await c.newPage();
  p.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  await p.addInitScript((th) => { if (!localStorage.getItem('ks-theme')) localStorage.setItem('ks-theme', th); }, theme);
  return p;
}
const snap = async (p, n, full = false) => { await p.screenshot({ path: `${OUT}/${n}.png`, fullPage: full }); console.log('saved', n); };
const ready = async (p, ms = 5000) => { await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 }); await p.waitForTimeout(ms); };
const D = { width: 1440, height: 900 }, M = { width: 390, height: 844 };

// --- Desktop, светлая тема ---
let p = await ctx(D);
await p.goto(BASE + '/#/'); await p.waitForTimeout(1500);
await snap(p, 'd01-landing-hero');
await snap(p, 'd02-landing-full', true);
await p.goto(BASE + '/#/map'); await ready(p, 6000);
await snap(p, 'd03-map-3d');
await p.click('#m2d'); await p.waitForTimeout(2500);
await snap(p, 'd04-map-2d');
await p.click('#m3d'); await p.waitForTimeout(2000);
await p.click('#q'); await p.waitForTimeout(400);
await snap(p, 'd05-city-districts');
await p.fill('#q', 'Кенесары'); await p.waitForTimeout(3500);
await snap(p, 'd06-address-search');
await p.keyboard.press('Escape'); await p.click('#map', { position: { x: 300, y: 500 } }).catch(() => {});
await p.selectOption('#city', 'almaty'); await p.waitForTimeout(6000);
await snap(p, 'd07-almaty-private-sector');
await p.selectOption('#city', 'astana'); await p.waitForTimeout(4000);
await p.evaluate(() => window.__selectFirst(25, { zoom: 19.6, pitch: 60, bearing: -25 })); await p.waitForTimeout(7000);
await snap(p, 'd08-result-3d');
await p.click('#saveHouse'); await p.waitForTimeout(300);
await p.click('#leadBtn'); await p.fill('#lname', 'Ерлан (тест)'); await p.click('#leadSave'); await p.waitForTimeout(300);
await p.click('#m2d'); await p.waitForTimeout(2500);
await snap(p, 'd09-result-2d');
await p.click('#personBtn2'); await p.waitForTimeout(5000);
await snap(p, 'd10-person-view');
await p.click('[data-tab=measures]'); await p.waitForTimeout(500);
await snap(p, 'd11-measures');
await p.click('[data-tab=akimat]'); await p.evaluate(() => window.__map.jumpTo({ zoom: 15.4, pitch: 40, bearing: 0 })); await p.waitForTimeout(4000);
await p.click('#coalToggle'); await p.waitForTimeout(2500);
await snap(p, 'd12-akimat-map');
await p.goto(BASE + '/#/cabinet'); await p.waitForTimeout(800);
await snap(p, 'd13-cabinet-login');
await p.fill('#pName', 'Ерлан'); await p.click('#doLogin'); await p.waitForTimeout(800);
await snap(p, 'd14-cabinet-houses');
await p.click('[data-cab=leads]'); await p.waitForTimeout(400);
await snap(p, 'd15-cabinet-leads');
await p.click('[data-cab=profile]'); await p.selectOption('#pRole', 'installer'); await p.click('#saveProfile'); await p.waitForTimeout(600);
await snap(p, 'd16-cabinet-installer');
await p.click('[data-cab=profile]'); await p.selectOption('#pRole', 'akimat'); await p.click('#saveProfile'); await p.waitForTimeout(600);
await snap(p, 'd17-cabinet-akimat');
const hero = await p.evaluate(() => JSON.parse(localStorage.getItem('ks-houses'))[0]);
console.log('saved house:', { roofM2: Math.round(hero.roofM2), kwp: hero.kwp, kwh: Math.round(hero.kwhYear), save: Math.round(hero.savingsYear), payback: hero.paybackYears.toFixed(1), src: hero.yieldSource });

// --- Desktop, тёмная тема ---
p = await ctx(D, 'dark');
await p.goto(BASE + '/#/'); await p.waitForTimeout(1200);
await snap(p, 'd18-dark-landing');
await p.goto(BASE + '/#/map'); await ready(p, 5000);
await p.evaluate(() => window.__selectFirst(25, { zoom: 19.4, pitch: 60, bearing: -25 })); await p.waitForTimeout(7000);
await snap(p, 'd19-dark-result');

// --- Mobile ---
p = await ctx(M);
await p.goto(BASE + '/#/'); await p.waitForTimeout(1200);
await snap(p, 'm01-landing');
await p.goto(BASE + '/#/map'); await ready(p, 5000);
await snap(p, 'm02-map-3d');
await p.click('#m2d'); await p.waitForTimeout(2500);
await snap(p, 'm03-map-2d');
await p.click('#m3d'); await p.evaluate(() => window.__selectFirst(25, { zoom: 19.2, pitch: 60, bearing: -25 })); await p.waitForTimeout(7000);
await snap(p, 'm04-result');
await p.click('#saveHouse'); await p.waitForTimeout(300);
await p.click('#q'); await p.waitForTimeout(400);
await snap(p, 'm05-city-districts');
await p.goto(BASE + '/#/cabinet'); await p.waitForTimeout(600); await p.click('#doLogin'); await p.waitForTimeout(600);
await snap(p, 'm06-cabinet');
console.log('page errors:', errors.length ? errors : 'none');
await browser.close();
