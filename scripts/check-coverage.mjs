import { chromium } from '@playwright/test';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto('http://localhost:4173/#/map'); await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 }); await p.waitForTimeout(2000); await p.click('#onbOk2');
const pts = { astana: [['Левый берег', 71.418, 51.125], ['Юго-Восток', 71.505, 51.132], ['Өндіріс', 71.385, 51.235], ['Пригородный', 71.36, 51.13]], almaty: [['Аксай', 76.845, 43.228], ['Калкаман', 76.79, 43.255], ['Медеу (частный сектор)', 76.98, 43.205], ['Алатау р-н', 76.88, 43.31]] };
for (const city of ['astana', 'almaty']) {
  await p.selectOption('#city', { value: city }).catch(() => {}); await p.waitForTimeout(3000);
  for (const [name, lon, lat] of pts[city]) {
    await p.evaluate(([lon, lat]) => window.__map.jumpTo({ center: [lon, lat], zoom: 18, pitch: 0, bearing: 0 }), [lon, lat]);
    await p.waitForFunction(() => window.__map.loaded() && window.__map.areTilesLoaded(), null, { timeout: 30000 }).catch(() => {}); await p.waitForTimeout(1500);
    const box = await p.locator('.maplibregl-canvas').boundingBox();
    let hit = null, pt = null;
    for (let r = 0; r < 300 && !hit; r += 20) for (let a = 0; a < 8 && !hit; a++) { const x = 400 + r * Math.cos(a), y = 420 + r * Math.sin(a); const h = await p.evaluate(([x, y]) => window.__pick(x, y), [x, y]); if (h) { hit = h; pt = [x, y]; } }
    if (!hit) { console.log(city, name, 'НЕТ ЗДАНИЙ В ТАЙЛАХ'); continue; }
    await p.mouse.click(box.x + pt[0], box.y + pt[1]); await p.waitForTimeout(3500);
    const r = await p.evaluate(() => ({ t: document.querySelector('.house-h')?.textContent?.trim().slice(0, 90), k: [...document.querySelectorAll('.kpi b')].map((x) => x.textContent), n: document.querySelector('.note.warn')?.textContent?.slice(0, 60), src: document.querySelector('.house-h .badge, .house-h [class*=src]')?.textContent }));
    console.log(city, name, hit.src, hit.id, JSON.stringify(r));
  }
}
console.log('errors', errs);
await b.close();
