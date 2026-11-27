// E2E v4: регистрация жителя → сохранение дома → заявка → вход монтажника → смена статуса → житель видит статус.
// Нужен `npm run preview` (порт 4173) с локальной БД (по умолчанию data/kun-shatyr.db, демо-аккаунты из seed).
import { chromium } from '@playwright/test';
const BASE = process.env.BASE || 'http://localhost:4173';
const OUT = process.env.OUT || '/workspace/kun-shatyr-shots/v4';
const INSTALLER = { email: 'installer@demo.kz', password: process.env.DEMO_INSTALLER_PASSWORD || 'demo-installer-2026' };
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = []; const ok = (c, m) => { if (!c) throw new Error('E2E FAIL: ' + m); console.log('✓', m); };
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => localStorage.setItem('ks-onb', '1'));
const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
const snap = (n) => p.screenshot({ path: `${OUT}/${n}.png` });
const email = `erlan.${Date.now()}@test.kz`;
// 1. регистрация жителя
await p.goto(BASE + '/#/cabinet'); await p.waitForSelector('#authForm');
await p.click('[data-auth=register]'); await p.waitForSelector('input[name=name]');
await p.fill('input[name=name]', 'Ерлан (e2e)'); await p.fill('input[name=email]', email); await p.fill('input[name=password]', 'e2e-password-1');
await snap('e01-register'); await p.click('#authSubmit'); await p.waitForSelector('[data-cab=houses]');
ok(await p.isVisible('text=сервер и БД'), 'житель зарегистрирован, режим «сервер и БД»');
// 2. дом на карте → сохранить → заявка с согласием
await p.goto(BASE + '/#/map'); await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 }); await p.waitForTimeout(1500);
await p.evaluate(() => window.__selectExample({ zoom: 19.3, pitch: 58, bearing: -25 })); await p.waitForSelector('#saveHouse', { state: 'attached', timeout: 30000 }); await p.waitForTimeout(5000);
await p.evaluate(() => { const d = document.querySelector('#moreFold'); if (d) d.open = true; }); await p.waitForTimeout(200); await p.click('#saveHouse'); await p.waitForTimeout(1200);
await p.click('#leadBtn'); await p.fill('#lname', 'Ерлан'); await p.fill('#lphone', '+7 700 000 00 01');
await p.click('#leadSave'); await p.waitForTimeout(500);
ok((await p.textContent('#leadErr')).includes('согласие'), 'без согласия заявка не уходит');
await p.check('#lconsent'); await p.evaluate(() => document.querySelector('#leadSave').scrollIntoView({ block: 'center' })); await snap('e02-lead-consent');
await p.click('#leadSave'); await p.waitForSelector('text=Заявка создана', { timeout: 10000 }); ok(true, 'заявка создана');
await p.goto(BASE + '/#/cabinet'); await p.waitForSelector('[data-cab=houses]'); await p.waitForSelector('.card.house');
ok((await p.textContent('#cabBody')).includes('149 м² в плане'), 'дом-пример (149 м²) сохранён в кабинете'); await snap('e03-resident-houses');
await p.click('[data-cab=leads]'); await p.waitForSelector('.tl'); ok((await p.textContent('#cabBody')).includes('Ждёт монтажника'), 'житель видит заявку «Новая»');
await p.click('[data-cab=profile]'); await p.click('#logout'); await p.waitForSelector('#authForm');
// 3. монтажник: взять → в работу
await p.fill('input[name=email]', INSTALLER.email); await p.fill('input[name=password]', INSTALLER.password); await p.click('#authSubmit');
await p.waitForSelector('[data-cab=inbox]'); await p.waitForSelector('.lead');
ok((await p.textContent('#cabBody')).includes('Контакты откроются'), 'монтажник не видит контакты до «взять»'); await snap('e04-installer-inbox');
const card = p.locator('.card.lead', { hasText: '149 м²' }).first();
await card.locator('[data-act=take]').click(); await p.waitForTimeout(800);
const taken = p.locator('.card.lead', { hasText: '+7 700 000 00 01' }).first();
ok(await taken.count() > 0, 'после «взять» видны контакты');
await taken.locator('[data-act=in_work]').click(); await p.waitForTimeout(800); await snap('e05-installer-in-work');
await p.click('[data-cab=profile]'); await p.click('#logout'); await p.waitForSelector('#authForm');
// 4. житель видит статус
await p.fill('input[name=email]', email); await p.fill('input[name=password]', 'e2e-password-1'); await p.click('#authSubmit');
await p.waitForSelector('[data-cab=leads]'); await p.click('[data-cab=leads]'); await p.waitForSelector('.tl');
const txt = await p.textContent('#cabBody');
ok(txt.includes('Сункар Монтаж') && /В работе/.test(await p.locator('.tl span.on').last().textContent()), 'житель видит статус «В работе» и монтажника'); await snap('e06-resident-status');
// 5. акимат — агрегаты без личных данных
await p.click('[data-cab=profile]'); await p.click('#logout'); await p.waitForSelector('#authForm');
await p.fill('input[name=email]', 'akimat@demo.kz'); await p.fill('input[name=password]', process.env.DEMO_AKIMAT_PASSWORD || 'demo-akimat-2026'); await p.click('#authSubmit');
await p.waitForSelector('.grid4'); const at = await p.textContent('#cabBody'); ok(!at.includes('+7 700 000 00 01') && !at.includes(email), 'акимат видит агрегаты без телефонов и email'); await snap('e07-akimat-stats');
console.log('errors:', errors); if (errors.length) process.exit(1);
await b.close();
