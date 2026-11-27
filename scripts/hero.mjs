// Чистый кадр для лендинга (без UI поверх карты)
import { chromium } from '@playwright/test';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1100, height: 1000 } });
await p.goto('http://localhost:4173/#/map'); await p.waitForFunction(() => window.__ready, null, { timeout: 60000 }); await p.waitForTimeout(4000);
await p.addStyleTag({ content: '.m-top,.m-ctrls,.m-tools,.sheet,.maplibregl-control-container,.nav{display:none!important}.mapwrap{top:0!important}' });
await p.evaluate(() => { window.__map.resize(); window.__selectExample({ zoom: 19.1, pitch: 55, bearing: 160 }); }); await p.waitForTimeout(3000); await p.click('#satBtn', { force: true }).catch(()=>{}); await p.evaluate(() => window.__map.setLayoutProperty('sat','visibility','visible')); await p.waitForTimeout(8000);
await p.screenshot({ path: '/tmp/hero.png' }); await b.close();
