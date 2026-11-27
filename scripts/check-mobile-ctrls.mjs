// Проверка: кнопки управления картой не перекрываются нижней панелью, панелью инструментов, поиском и крошками.
import { chromium } from '@playwright/test';
const BASE = process.env.BASE || 'http://localhost:4173';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const sizes = [[360, 740], [360, 640], [390, 844], [430, 932], [844, 390], [1440, 900], [1024, 768]];
let fails = 0;
const inter = (a, c) => a && c && a.w > 0 && c.w > 0 && a.x < c.x + c.w - 0.5 && c.x < a.x + a.w - 0.5 && a.y < c.y + c.h - 0.5 && c.y < a.y + a.h - 0.5;
for (const [w, h] of sizes) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } }); await ctx.addInitScript(() => localStorage.setItem('ks-onb', '1'));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '/#/map'); await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  await p.evaluate(() => window.__selectExample({ zoom: 19, pitch: 55, bearing: -25 })); await p.waitForTimeout(3500);
  const r = await p.evaluate(() => {
    const R = (el) => { if (!el) return null; const q = el.getBoundingClientRect(); const s = getComputedStyle(el); return s.display === 'none' || s.visibility === 'hidden' ? null : { x: q.x, y: q.y, w: q.width, h: q.height }; };
    const vis = (sel) => [...document.querySelectorAll(sel)].map(R).filter(Boolean);
    return { btns: vis('.m-ctrls .btn'), sheet: R(document.querySelector('.sheet')), tools: vis('.m-tools > .glass, #sunbar'), top: vis('.m-top > *'), nav: R(document.querySelector('.bottomnav')), wrap: R(document.querySelector('.mapwrap')) };
  });
  const bad = [];
  for (const [i, bt] of r.btns.entries()) {
    if (inter(bt, r.sheet)) bad.push(`кнопка ${i} под панелью`);
    r.tools.forEach((t) => inter(bt, t) && bad.push(`кнопка ${i} × инструменты`));
    r.top.forEach((t) => inter(bt, t) && bad.push(`кнопка ${i} × поиск/крошки`));
    if (inter(bt, r.nav)) bad.push(`кнопка ${i} × нижнее меню`);
    if (r.wrap && (bt.y < r.wrap.y || bt.x + bt.w > r.wrap.x + r.wrap.w + 0.5)) bad.push(`кнопка ${i} вне карты`);
  }
  r.tools.forEach((t, i) => inter(t, r.sheet) && bad.push(`инструменты ${i} под панелью`));
  const n = r.btns.length;
  console.log(`${w}×${h}: кнопок видно ${n}/3 (2D, 3D, «Ещё»)`, bad.length || errs.length ? '✗ ' + [...new Set(bad)].join('; ') + errs.join(';') : '✓');
  if (bad.length || errs.length || n !== 3) fails++;
  if (process.env.OUT) await p.screenshot({ path: `${process.env.OUT}/m-ctrls-${w}x${h}.png` });
  await ctx.close();
}
await b.close();
if (fails) { console.log('FAIL', fails); process.exit(1); } else console.log('OK: перекрытий нет');
