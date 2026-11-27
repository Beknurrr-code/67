// v4.1: проход «как новый пользователь» (чистый браузер): лендинг → карта → подсказка → клик по дому → карточка → «Подробнее» →
// заявка → помощник → «Ещё» (все слои) → акимат → монтажник → 2D/3D → тема/язык → телефон. Собирает ошибки, предупреждения, 4xx/5xx и время шагов.
import { chromium } from '@playwright/test';
const BASE = process.env.BASE || 'http://localhost:4173';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const issues = []; const times = []; let fails = 0;
const ok = (c, m) => { console.log(c ? '✓' : '✗', m); if (!c) fails++; };
const page = async (w, h) => {
  const ctx = await b.newContext({ viewport: { width: w, height: h } }); const p = await ctx.newPage();
  p.on('pageerror', (e) => issues.push('JS: ' + e.message));
  p.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/Image ".*" could not be loaded/.test(t)) issues.push(m.type() + ': ' + t.slice(0, 180)); });
  p.on('response', (r) => { const u = r.url(); if (r.status() >= 400 && !/nominatim|arcgis|elevation-tiles/.test(u)) issues.push(`HTTP ${r.status()} ${u.slice(0, 120)}`); });
  return [ctx, p];
};
const step = async (name, fn) => { const t = Date.now(); try { await fn(); } catch (e) { ok(false, name + ': ' + e.message.split('\n')[0]); } times.push([name, Date.now() - t]); };
const [ctx, p] = await page(1440, 900);
await step('лендинг', async () => { await p.goto(BASE + '/#/'); await p.waitForSelector('a[href="#/map"], [href*="#/map"]', { timeout: 20000 }); });
await step('карта готова', async () => { await p.goto(BASE + '/#/map'); await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 }); });
await step('подсказка 3 шага', async () => { await p.waitForSelector('.onb', { timeout: 8000 }); ok((await p.locator('.onb .steps li').count()) === 3, 'подсказка: 3 шага'); await p.click('#onbOk2'); ok(!(await p.locator('.onb').isVisible().catch(() => false)), 'подсказка закрылась'); });
await step('кнопок на карте мало', async () => { const n = await p.evaluate(() => [...document.querySelectorAll('.m-ctrls .btn')].filter((e) => e.offsetParent).length); ok(n <= 3, `кнопок на карте ${n} (2D, 3D, «Ещё»)`); });
let picked = null;
await step('клик по дому', async () => {
  await p.evaluate(() => window.__map.jumpTo({ zoom: 18.6, pitch: 55 })); await p.waitForTimeout(4000);
  const box = await p.locator('.maplibregl-canvas').boundingBox(); let pt = null;
  for (let r = 0; r < 300 && !pt; r += 25) for (let a = 0; a < 8 && !pt; a++) { const x = 420 + r * Math.cos(a), y = 450 + r * Math.sin(a); const h = await p.evaluate(([x, y]) => window.__pick(x, y), [x, y]); if (h) { pt = [x, y]; picked = h; } }
  ok(!!pt, 'нашли дом под курсором');
  await p.mouse.move(box.x + pt[0], box.y + pt[1]); await p.waitForTimeout(400); await p.mouse.click(box.x + pt[0], box.y + pt[1]);
  await p.waitForSelector('.kpis.big', { timeout: 20000 });
  const sel = await p.evaluate(() => window.__S?.pickId || ''); ok(sel.endsWith(':' + picked.id), `выбран тот дом, что под курсором (${sel})`);
  const k = await p.evaluate(() => [...document.querySelectorAll('.kpis.big .kpi b')].map((x) => x.textContent)); ok(k.length === 4 && k.every((x) => /\d/.test(x)), 'карточка: 4 цифры ' + JSON.stringify(k));
  ok(await p.locator('#leadBtn').isVisible() && await p.locator('#asstBtn2').isVisible(), 'кнопки «Оставить заявку» и «Спросить помощника»');
  ok(!(await p.locator('#moreFold').evaluate((d) => d.open)), '«Подробнее» свёрнуто по умолчанию');
});
await step('Подробнее', async () => { await p.click('#moreFold summary'); await p.waitForTimeout(400); ok(await p.locator('.variant').first().isVisible(), 'варианты внутри «Подробнее»'); ok(await p.locator('.chart').isVisible(), 'график внутри «Подробнее»'); await p.click('#moreFold summary'); });
await step('заявка (форма)', async () => { await p.click('#leadBtn'); await p.waitForTimeout(500); ok(await p.locator('#leadForm').isVisible(), 'форма заявки открылась'); });
await step('помощник', async () => { await p.click('#asstBtn2'); await p.waitForSelector('.asst, #asst, [class*=assist]', { timeout: 10000 }); await p.waitForTimeout(500); await p.keyboard.press('Escape'); await p.evaluate(() => document.querySelector('.asst-close, #asstClose')?.click()); });
await step('солнце: пресеты и проигрывание', async () => {
  await p.click('[data-sunp="dec"]'); await p.waitForTimeout(800); ok(/дек/.test(await p.textContent('#sunMonth option:checked')), 'пресет 21 декабря');
  await p.click('[data-sunp="jun"]'); await p.waitForTimeout(800);
  const h0 = await p.evaluate(() => window.__S.hour); await p.click('#sunPlay'); await p.waitForTimeout(2500); await p.click('#sunPlay'); const h1 = await p.evaluate(() => window.__S.hour); ok(h1 !== h0, `проигрывание дня: ${h0} → ${h1}`);
});
await step('Ещё: все слои', async () => {
  await p.click('#layersBtn'); await p.waitForSelector('#layersPop:not([hidden])');
  for (const ly of ['choro', 'terrain', 'sat', 'osm', 'sun']) { for (let i = 0; i < 2; i++) { await p.click(`#layersPop [data-ly="${ly}"]`).catch(() => {}); await p.waitForTimeout(700); if (!(await p.locator('#layersPop').isVisible())) await p.click('#layersBtn'); } }
  ok(true, 'слои переключаются (ошибки — ниже)');
});
await step('режим акимата', async () => { if (!(await p.locator('#layersPop').isVisible())) await p.click('#layersBtn'); await p.click('#modeAkimat'); await p.waitForTimeout(2500); ok(await p.locator('.mode-h').isVisible(), 'экран акимата отдельно'); ok(!(await p.locator('#sunbar').isVisible()), 'шкала солнца скрыта у акимата'); await p.click('#modeBack'); await p.waitForTimeout(800); });
await step('режим монтажника', async () => { await p.goto(BASE + '/#/map?leads=1'); await p.waitForTimeout(3000); ok(await p.locator('.mode-h').isVisible(), 'экран монтажника отдельно'); await p.click('#modeBack'); await p.waitForTimeout(800); ok(!/leads/.test(p.url()), 'выход из монтажника сбрасывает ?leads'); });
await step('2D/3D', async () => { await p.click('#m2d'); await p.waitForTimeout(1500); ok((await p.evaluate(() => window.__map.getPitch())) < 1, '2D: наклон 0'); await p.click('#m3d'); await p.waitForTimeout(1500); ok((await p.evaluate(() => window.__map.getPitch())) > 20, '3D: наклон'); });
await step('пустое место', async () => { await p.evaluate(() => window.__map.jumpTo({ center: [71.47, 51.12], zoom: 17, pitch: 0 })); await p.waitForTimeout(3000); const box = await p.locator('.maplibregl-canvas').boundingBox(); await p.mouse.click(box.x + 380, box.y + 400); await p.waitForTimeout(600); });
await step('тёмная тема + казахский', async () => { await p.goto(BASE + '/?lang=kk&theme=dark#/map'); await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 }); await p.waitForTimeout(1500); ok(true, 'kk + dark открылись'); });
await ctx.close();
const [c2, m] = await page(390, 844);
await step('телефон: карта и дом', async () => { await m.goto(BASE + '/#/map'); await m.waitForFunction(() => window.__ready === true, null, { timeout: 60000 }); await m.waitForTimeout(1500); await m.click('#onbOk2').catch(() => {}); await m.click('#demoHouse'); await m.waitForSelector('.kpis.big', { timeout: 30000 }); ok(true, 'телефон: «Пример» открыл карточку'); });
await c2.close(); await b.close();
console.log('\nвремя шагов, мс:', times.map(([n, t]) => `${n} ${t}`).join(' · '));
const uniq = [...new Set(issues)]; console.log(`\nзамечания консоли/сети (${uniq.length}):\n` + uniq.join('\n'));
if (uniq.some((x) => x.startsWith('JS:') || x.startsWith('error') || x.startsWith('HTTP 5'))) fails++;
console.log(fails ? `FAIL ${fails}` : 'OK'); process.exit(fails ? 1 : 0);
