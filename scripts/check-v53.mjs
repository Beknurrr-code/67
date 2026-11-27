// v5.3: Комплексная браузерная проверка всех новинок и задач:
// 1) Демо-тур (?demo=1, ≈45 с) после редизайна + замер времени + кадры;
// 2) Тёмная и светлая тема на новых гладких скатных крышах (WebGL roof-mesh + 6×12 ячеек) + переключение темы налету;
// 3) Исправление бага потенциала крыш (хороплет osm-choro за пределами 1 района + 3 режима Акимата: Кенесары 1 158, вся Астана 2 458, весь экран);
// 4) Встроенный каталог (#/shop), Справка (#/help), отчёт с QR-кодом (#/report) и живой ИИ (/api/v1/health + чат).
import { launchBrowser, outDir } from './_browser.mjs';

const BASE = process.env.BASE || 'http://localhost:4173';
const OUT = outDir('shots-v5');
const b = await launchBrowser();
let fails = 0;
const errs = [];
const ok = (c, m) => {
  console.log(c ? '✓' : '✗', m);
  if (!c) fails++;
};

// --- 1. Лендинг, Каталог (#/shop) и Справка (#/help) ---
{
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => localStorage.setItem('ks-onb', '1'));
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push('landing/shop: ' + e.message));

  await p.goto(BASE + '/#/');
  await p.waitForSelector('.lp-h1', { timeout: 20000 });
  await p.screenshot({ path: `${OUT}/v5-01-landing.png` });
  await p.locator('.lp-count').scrollIntoViewIfNeeded();
  await p.waitForTimeout(1400);
  const heroCounts = (await p.textContent('.lp-count')).replace(/[\s\u202f\u00a0]+/g, ' ');
  ok(heroCounts.includes('2 458') && heroCounts.includes('34,1') && heroCounts.includes('44,3') && heroCounts.includes('35 643'), 'лендинг: эталонные цифры Астаны (2 458 / 34,1 / 44,3 / 35 643)');

  // Встроенный каталог
  await p.goto(BASE + '/#/shop');
  await p.waitForSelector('.shop-card', { timeout: 15000 });
  const cardsN = await p.locator('.shop-card').count();
  ok(cardsN >= 12, `каталог (#/shop): ${cardsN} товаров на экране`);
  await p.click('#shopAutoHyb');
  await p.waitForTimeout(400);
  const cartText = await p.textContent('.shop-cart');
  ok(/Гибрид/.test(cartText) && /оценка/.test(cartText), 'каталог: автоподбор собрал гибридный комплект в смету');
  await p.screenshot({ path: `${OUT}/v5-02-shop.png` });

  // Справка
  await p.goto(BASE + '/#/help');
  await p.waitForSelector('.help-card', { timeout: 15000 });
  const helpTxt = await p.textContent('.help-sec');
  ok(/PVGIS/.test(helpTxt) && /НЕ CFD/.test(helpTxt) && /LCOE/.test(helpTxt), 'справка (#/help): формулы PVGIS, ветра (не CFD) и LCOE на месте');
  await p.screenshot({ path: `${OUT}/v5-03-help.png` });
  await ctx.close();
}

// --- 2. Тёмная тема на новых гладких крышах + отчёт с QR + фикс потенциала крыш + 3 режима Акимата + ИИ ---
{
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => { localStorage.setItem('ks-onb', '1'); localStorage.setItem('ks-theme', 'light'); });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push('map: ' + e.message));

  await p.goto(BASE + '/#/map');
  await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  await p.click('#demoHouse');
  await p.waitForSelector('.kpis.big .kpi b', { timeout: 30000 });
  await p.waitForTimeout(3500);

  // Сверка эталонных цифр дома 582 (плоская по умолчанию для примера)
  const k582 = await p.$$eval('.kpis.big .kpi b', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
  const kwh582 = (await p.textContent('.kwh-line')).replace(/\s+/g, ' ');
  ok(
    k582[0].includes('200 422') && kwh582.includes('6 426') && k582[1].includes('9,4') && k582[3].includes('5,2'),
    `дом 582 эталон: ${JSON.stringify(k582)} | ${kwh582.trim()}`,
  );
  await p.screenshot({ path: `${OUT}/v5-04-house582-card.png` });

  // Скатная гладкая крыша: светлая тема -> переключение налету в тёмную тему
  await p.evaluate(() => { const d = document.querySelector('#moreFold'); if (d) d.open = true; });
  await p.selectOption('#roofType', 'pitched');
  await p.waitForTimeout(2000);
  await p.evaluate(() => window.__map.jumpTo({ zoom: 20.3, pitch: 63, bearing: window.__map.getBearing() + 25 }));
  await p.waitForTimeout(2200);
  const meshLight = await p.evaluate(() => ({ n: window.__mesh?.dbg?.n?.() || 0, err: window.__mesh?.dbg?.err || '' }));
  ok(meshLight.n > 30 && !meshLight.err, `гладкая скатная крыша (светлая тема): ${meshLight.n} вершин WebGL, ошибок шейдера нет`);
  await p.screenshot({ path: `${OUT}/v5-05-roof-pitched-light.png` });

  // Нажимаем #theme для переключения в тёмную тему налету!
  await p.click('#theme');
  await p.waitForTimeout(3500);
  const meshDark = await p.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    n: window.__mesh?.dbg?.n?.() || 0,
    err: window.__mesh?.dbg?.err || '',
  }));
  ok(meshDark.theme === 'dark' && meshDark.n > 30 && !meshDark.err, `гладкая скатная крыша после переключения в тёмную тему: ${meshDark.n} вершин WebGL`);
  await p.screenshot({ path: `${OUT}/v5-06-roof-pitched-dark.png` });

  // Возвращаем светлую тему и плоскую крышу дома 582 для чистого отчёта с QR-кодом
  await p.click('#theme');
  await p.waitForTimeout(2500);
  await p.selectOption('#roofType', 'flat');
  await p.waitForTimeout(1000);

  // Проверяем экран 3D-турбины ветра
  await p.click('#windBtn');
  await p.waitForSelector('.w-verdict', { timeout: 30000 });
  await p.waitForTimeout(2200);
  await p.screenshot({ path: `${OUT}/v5-07-wind-3d.png` });
  await p.click('#modeBack');
  await p.waitForTimeout(600);

  // Проверяем фикс бага «Потенциал крыш» за пределами одного района (перелетаем на Левый берег Астаны!)
  await p.click('#layersBtn');
  await p.click('#layersPop [data-ly="choro"]');
  await p.click('#layersClose');
  await p.evaluate(() => window.__map.jumpTo({ center: [71.418, 51.128], zoom: 16.4, pitch: 52, bearing: -15 }));
  await p.waitForTimeout(3500);
  const osmChoroCount = await p.evaluate(() => {
    const s = window.__map.getSource('osm-choro');
    return s?._data?.features?.length ?? 0;
  });
  ok(osmChoroCount > 10, `фикс бага потенциала крыш: на Левом берегу (вне Кенесары) раскрашено ${osmChoroCount} зданий OSM`);
  await p.screenshot({ path: `${OUT}/v5-08-citywide-choro.png` });

  // Проверяем 3 режима Акимата: Район (1 158) -> Все районы Астаны (2 458) -> Весь экран
  await p.evaluate(() => window.__map.jumpTo({ center: [71.4425, 51.1745], zoom: 15.3, pitch: 38, bearing: 0 }));
  await p.waitForTimeout(1500);
  await p.click('#layersBtn');
  await p.click('#modeAkimat');
  await p.waitForTimeout(1500);
  const akDist = await p.$$eval('#sbody .kpi', (els) => els.map((e) => e.innerText.replace(/[\s\u202f\u00a0]+/g, ' ').trim()));
  ok(akDist.join('|') === 'Домов 1 158|Потенциал 15,9 МВт|Выработка 20,6 ГВт·ч/год|Минус CO₂ 16 619 т/год', `Акимат (Район Кенесары): ${akDist.join(' · ')}`);

  await p.click('[data-akscope="city"]');
  await p.waitForTimeout(2200);
  const akCity = await p.$$eval('#sbody .kpi', (els) => els.map((e) => e.innerText.replace(/[\s\u202f\u00a0]+/g, ' ').trim()));
  ok(akCity.join('|') === 'Домов 2 458|Потенциал 34,1 МВт|Выработка 44,3 ГВт·ч/год|Минус CO₂ 35 643 т/год', `Акимат (Все 4 района Астаны): ${akCity.join(' · ')}`);
  await p.screenshot({ path: `${OUT}/v5-09-akimat-city.png` });
  await p.click('#modeBack');
  await p.waitForTimeout(600);

  // Проверяем живой ИИ (/api/v1/health + реальный ответ чата)
  const health = await p.evaluate(() => fetch('/api/v1/health').then((r) => r.json()));
  console.log('health:', JSON.stringify(health));
  ok(health.ok === true, `API /health: ai=${health.ai}, model=${health.aiModel || '—'}`);
  if (await p.locator('#demoHouse').isVisible()) {
    await p.click('#demoHouse');
    await p.waitForTimeout(2000);
  }
  await p.click('#asstBtn2');
  await p.waitForSelector('#asst.open', { timeout: 10000 });
  await p.click('.asst-chips button:nth-child(2)'); // «А ветряк выгоден?»
  await p.waitForFunction(() => document.querySelectorAll('#asstLog .msg.assistant').length >= 2 && !document.querySelector('#asstLog .typing'), null, { timeout: 35000 });
  await p.waitForTimeout(600);
  const aiMsg = await p.locator('#asstLog .msg.assistant').last().textContent();
  ok(aiMsg.length > 25, `ИИ-ассистент ответил на вопрос про ветряк (${aiMsg.slice(0, 75)}…)`);
  await p.screenshot({ path: `${OUT}/v5-10-ai-assistant.png` });
  await p.click('#asstClose');

  // Проверяем PDF-отчёт с векторным QR-кодом
  await p.evaluate(() => { const d = document.querySelector('#moreFold'); if (d) d.open = true; });
  await p.click('#reportBtn');
  await p.waitForSelector('.rp-qr svg', { timeout: 15000 });
  await p.waitForTimeout(600);
  ok((await p.locator('.rp-qr svg path').count()) === 1, 'отчёт (#/report): векторный SVG QR-код отрендерен');
  await p.screenshot({ path: `${OUT}/v5-11-report-qr.png` });
  await ctx.close();
}

// --- 3. Полный прогон Демо-тура (?demo=1) с замером времени ---
{
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push('tour: ' + e.message));

  const t0 = Date.now();
  await p.goto(BASE + '/?demo=1');
  await p.waitForSelector('#caption:not([hidden])', { timeout: 30000 });
  const seenSteps = new Set();
  while (Date.now() - t0 < 85000) {
    const st = await p.locator('#caption .step').textContent().catch(() => '');
    if (st) seenSteps.add(st.trim());
    if (seenSteps.has('3/7') && seenSteps.size === 3) {
      await p.screenshot({ path: `${OUT}/v5-12-tour-step3.png` }).catch(() => {});
    }
    const tourMs = await p.evaluate(() => window.__tourMs || 0);
    if (tourMs > 0) break;
    await p.waitForTimeout(400);
  }
  const tourSec = ((await p.evaluate(() => window.__tourMs || 0)) / 1000).toFixed(1);
  console.log('Шаги демо-тура:', [...seenSteps].join(', '), `· время: ${tourSec} с`);
  ok(seenSteps.has('1/7') && seenSteps.has('4/7') && seenSteps.has('7/7'), `демо-тур прошёл все этапы (${[...seenSteps].join(' → ')})`);
  ok(Number(tourSec) >= 35 && Number(tourSec) <= 58, `длительность демо-тура ≈45 с (факт: ${tourSec} с)`);
  await ctx.close();
}

ok(errs.length === 0, 'без ошибок JS: ' + errs.join('; '));
await b.close();
console.log(fails ? `FAIL (${fails})` : 'ALL V5.3 BROWSER CHECKS OK');
process.exit(fails ? 1 : 0);
