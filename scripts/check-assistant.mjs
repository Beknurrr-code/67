// Проверка ассистента в браузере: офлайн-режим (без ключа) и стриминг (ответ сервера подменён в тесте).
import { chromium } from '@playwright/test';
const BASE = process.env.BASE || 'http://localhost:4173'; const OUT = process.env.OUT || '/workspace/kun-shatyr-shots/v4';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
async function page(w = 1440, h = 900) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } }); await ctx.addInitScript(() => localStorage.setItem('ks-onb', '1'));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.errs = errs;
  await p.goto(BASE + '/#/map'); await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 }); await p.waitForTimeout(1200);
  await p.evaluate(() => window.__selectExample({ zoom: 19.3, pitch: 58, bearing: -25 })); await p.waitForSelector('#asstBtn2', { timeout: 30000 }); await p.waitForTimeout(3500);
  return p;
}
const last = (p) => p.locator('#asstLog .msg.assistant').last();
// 1) офлайн
let p = await page();
await p.click('#asstBtn2'); await p.waitForSelector('#asst.open');
ok(await p.isVisible('#asst >> text=без ИИ: правила'), 'бейдж «без ИИ: правила»');
await p.click('[data-ask="Сколько даст оптимум?"]'); await p.waitForTimeout(400);
ok((await last(p).textContent()).includes('Оптимум'), 'оптимум посчитан'); ok(await last(p).locator('.k4').count() === 1, 'карточка с цифрами');
await p.click('[data-ask="Уголь, газ или насос?"]'); await p.waitForTimeout(400); ok(await last(p).locator('table.cmp').count() === 1, 'сравнение отопления');
await p.screenshot({ path: `${OUT}/a01-assistant-offline.png` });
await p.click('[data-ask="Оформить заявку"]'); await p.waitForTimeout(400);
await last(p).locator('button[type=submit]').click(); await p.waitForTimeout(300);
ok((await last(p).locator('[data-err]').textContent()).includes('согласие'), 'черновик не уходит без согласия');
await p.screenshot({ path: `${OUT}/a02-assistant-lead-draft.png` });
await p.click('[data-alang=kk]'); await p.fill('#asstIn', '20 панель'); await p.press('#asstIn', 'Enter'); await p.waitForTimeout(400);
ok((await last(p).textContent()).includes('бағалау'), 'ответ на казахском'); await p.screenshot({ path: `${OUT}/a03-assistant-kk.png` });
ok(!p.errs.length, 'без ошибок JS ' + p.errs.join(';'));
// 2) стриминг ИИ — ответ сервера подменён (ключа нет; проверяем разбор SSE клиентом)
p = await page();
await p.route('**/api/v1/health', (r) => r.fulfill({ json: { ok: true, db: 'sqlite-file', ai: 'gemini' } }));
await p.route('**/api/v1/chat', async (r) => {
  const req = JSON.parse(r.request().postData()); ok(req.ctx.house.roofM2 > 100 && req.ctx.a.tariff === 31.19, 'в запрос ушёл контекст дома и допущения');
  const ev = (e) => `data: ${JSON.stringify(e)}\n\n`;
  await r.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: ev({ t: 'tool', name: 'recalc_panels', args: { panels: 12 }, result: { panels: 12, maxPanels: 27, kwp: 6.6, kwhYear: 8568, savingsTgYear: 267000, costTg: 2508000, paybackYears: 9.4, co2TonsYear: 6.9, basis: 'ТЕСТ-МОК' } }) + ev({ t: 'delta', v: '(мок) ' }) + ev({ t: 'delta', v: 'Двенадцать панелей.' }) + ev({ t: 'done', provider: 'gemini' }) });
});
await p.click('#layersBtn'); await p.click('#asstBtn'); await p.waitForSelector('#asst.open'); await p.waitForTimeout(300);
ok(await p.isVisible('#asst >> text=ИИ · gemini'), 'бейдж ИИ при ключе на сервере');
await p.fill('#asstIn', '12 панелей'); await p.press('#asstIn', 'Enter'); await p.waitForTimeout(600);
ok((await last(p).textContent()).includes('Двенадцать панелей.'), 'стрим собран из дельт'); ok(await last(p).locator('.k4').count() === 1, 'карточка инструмента из стрима');
await last(p).locator('[data-apply]').click(); await p.waitForTimeout(300); ok(await p.evaluate(() => window.__S.panels) === 12, '«Показать на карте» применяет 12 панелей');
ok(!p.errs.length, 'без ошибок JS');
// 3) отчёт
p = await page(); await p.evaluate(() => { const d = document.querySelector('#moreFold'); if (d) d.open = true; }); await p.waitForTimeout(200); await p.click('#reportBtn'); await p.waitForSelector('#asstRp'); await p.click('#asstRp'); await p.waitForSelector('#asst.open');
await p.click('[data-ask="Откуда тариф?"]'); await p.waitForTimeout(400); ok((await last(p).textContent()).includes('31,19'), 'в отчёте ассистент отвечает по контексту дома');
await p.screenshot({ path: `${OUT}/a04-assistant-report.png` });
await b.close();
