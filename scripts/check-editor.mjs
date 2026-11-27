// v5: браузерная проверка редактора «Моя крыша»: открыть, добавить кликом, перетащить, повернуть, удалить, границы, «Разместить через ИИ», вид с крыши, сохранение.
import { chromium } from '@playwright/test';
const BASE = process.env.BASE || 'http://localhost:4173'; const OUT = process.env.OUT || '/workspace/kun-shatyr-shots/v5';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let fails = 0; const ok = (c, m) => { console.log(c ? '✓' : '✗', m); if (!c) fails++; };
const errs = [];
for (const [w, h, tag] of (process.env.ONLY === 'd' ? [[1440, 900, 'd']] : [[1440, 900, 'd'], [390, 844, 'm']])) {
  const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 160)); });
  const snap = (n) => p.screenshot({ path: `${OUT}/${tag}-${n}.png` });
  await p.goto(BASE + '/#/map'); await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 }); await p.waitForTimeout(1500); await p.click('#onbOk2').catch(() => {});
  await p.evaluate(() => window.__selectFirst(7, { zoom: 19.2, pitch: 55, bearing: -20 })); await p.waitForSelector('#roofEdBtn', { timeout: 30000 }); await p.waitForTimeout(3500);
  if (tag === 'd') { await p.evaluate(() => { const d = document.querySelector('#moreFold'); d.open = true; const s = document.querySelector('#roofType'); s.value = 'pitched'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await p.waitForTimeout(2500); }
  const kpi0 = await p.evaluate(() => [...document.querySelectorAll('.kpis.big .kpi b')].map((x) => x.textContent));
  await p.click('#roofEdBtn'); await p.waitForFunction(() => window.__ed && document.querySelector('#roofEd.in'), null, { timeout: 30000 }); await p.waitForTimeout(2200);
  await p.waitForFunction(() => window.__ed.heatReady(), null, { timeout: 60000 }); await p.waitForTimeout(400);
  await snap('01-editor-heatmap');
  const roof = await p.evaluate(() => { const r = window.__ed.roof; const f = r.faces.find((x) => x.id === 'S' || x.id === 'flat'); const us = f.poly.map((q) => q[0]), vs = f.poly.map((q) => q[1]); return { id: f.id, u: (Math.min(...us) + Math.max(...us)) / 2, v: (Math.min(...vs) + Math.max(...vs)) / 2, v0: Math.min(...vs), u0: Math.min(...us) }; });
  // добавить кликом
  await p.click('#reAdd'); const pt = await p.evaluate((r) => window.__ed.roofScreenPos(r.id, r.u, r.v), roof);
  await p.mouse.click(pt.x, pt.y); await p.waitForTimeout(400);
  ok((await p.evaluate(() => window.__ed.panels().length)) === 1, `${tag}: панель добавлена кликом по скату`);
  // повторный клик в то же место — пересечение
  await p.mouse.click(pt.x, pt.y); await p.waitForTimeout(300);
  ok((await p.evaluate(() => window.__ed.panels().length)) === 1, `${tag}: клик по панели не создаёт вторую (выбор)`);
  // граница: у самого края
  const edge = await p.evaluate((r) => window.__ed.add(r.id, r.u0 + 0.1, r.v, 0), roof); ok(edge === 'edge', `${tag}: у края нельзя (отступ) → ${edge}`);
  // перетащить
  const before = await p.evaluate(() => window.__ed.panels()[0]); const sp = await p.evaluate((id) => window.__ed.screenPos(id), before.id);
  const du = await p.evaluate(([r, b]) => { for (const d of [1.2, -1.2, 2.4, -2.4]) for (const dv of [0, -1.0, 1.0]) if (window.__ed.check(r.id, b.u + d, b.v + dv, 0, b.id) === 'ok') return [d, dv]; return [1.2, 0]; }, [roof, before]);
  const tgt = await p.evaluate(([r, b, du]) => window.__ed.roofScreenPos(r.id, b.u + du[0], b.v + du[1]), [roof, before, du]);
  await p.click('#reOrbit'); await p.mouse.move(sp.x, sp.y); await p.mouse.down(); for (let i = 1; i <= 8; i++) await p.mouse.move(sp.x + (tgt.x - sp.x) * i / 8, sp.y + (tgt.y - sp.y) * i / 8); await p.mouse.up(); await p.waitForTimeout(300);
  const after = await p.evaluate(() => window.__ed.panels()[0]); if (Math.abs(after.u - before.u) < 0.5) console.log('DBG', JSON.stringify({ sp, tgt, before, hint: await p.textContent('#reHint'), sel: await p.textContent('#reSel') })); ok(Math.hypot(after.u - before.u, after.v - before.v) > 0.5, `${tag}: панель перетащена (u ${before.u.toFixed(2)} → ${after.u.toFixed(2)})`);
  // повернуть и удалить
  await p.evaluate((id) => window.__ed.select(id), after.id); await p.keyboard.press('r'); await p.waitForTimeout(200);
  ok((await p.evaluate(() => window.__ed.panels()[0].rot)) === 1, `${tag}: поворот R → альбомная`);
  await p.click('#reDel'); await p.waitForTimeout(200); ok((await p.evaluate(() => window.__ed.panels().length)) === 0, `${tag}: удаление`);
  // ИИ-раскладка
  await p.fill('#reN', '9').catch(() => {}); await p.evaluate(() => { const e = document.querySelector('#reN'); e.value = '9'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await p.click('#reOpt'); await p.waitForTimeout(2500);
  const n = await p.evaluate(() => window.__ed.panels().length); ok(n === 9, `${tag}: «Разместить через ИИ» → ${n} панелей`);
  const st = await p.evaluate(() => { const s = window.__ed.stats(); return { kwh: Math.round(s.s.kwhYear), k: s.meanK, loss: s.shadeLoss }; });
  ok(st.kwh > 1000 && st.k > 0.5 && st.k < 1.1, `${tag}: живые цифры ${st.kwh} кВт·ч/год, множитель ${(st.k * 100).toFixed(0)}%, тень ${(st.loss * 100).toFixed(1)}%`);
  ok(/оптимизатор/i.test(await p.textContent('#reExplain')), `${tag}: пояснение выбора (цифры из оптимизатора)`);
  await snap('02-ai-layout');
  await p.click('#reView'); await p.waitForTimeout(2000); await snap('03-view-from-roof');
  await p.selectOption('#reSeason', '12'); await p.waitForTimeout(400); await snap('04-view-december');
  await p.click('#reView'); await p.waitForTimeout(1600);
  await p.click('#reSave'); await p.waitForTimeout(300); await p.click('#reClose'); await p.waitForTimeout(1200);
  ok(!(await p.$('#roofEd')), `${tag}: редактор закрыт`);
  const kpi1 = await p.evaluate(() => [...document.querySelectorAll('.kpis.big .kpi b')].map((x) => x.textContent));
  ok(/Раскладка из редактора/.test(await p.textContent('#sbody, .sheet, body')), `${tag}: карточка считает по раскладке редактора ${JSON.stringify(kpi0)} → ${JSON.stringify(kpi1)}`);
  await snap('05-card-after-save');
  // ссылка «Поделиться» несёт раскладку
  await p.evaluate(() => { const d = document.querySelector('#moreFold'); if (d) d.open = true; }); await p.click('#shareBtn'); await p.waitForTimeout(500);
  const share = await p.inputValue('#shareUrl'); const p2 = await (await b.newContext({ viewport: { width: 1200, height: 800 } })).newPage(); await p2.goto(share); await p2.waitForFunction(() => window.__ready === true, null, { timeout: 60000 }); await p2.waitForTimeout(5000);
  ok(/Раскладка из редактора «Моя крыша»: 9 панелей/.test(await p2.textContent('body')), `${tag}: ссылка открывает ту же раскладку`);
  await p2.close();
}
console.log('errors', [...new Set(errs)]); if (errs.some((e) => !/Failed to load resource/.test(e))) fails++;
await b.close(); console.log(fails ? `FAIL ${fails}` : 'OK'); process.exit(fails ? 1 : 0);
