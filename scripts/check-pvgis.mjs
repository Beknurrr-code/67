// Сверка: наш расчёт (кВт × удельная выработка из таблицы) против прямого запроса PVGIS на 5 кВт.
import fs from 'node:fs';
const fb = JSON.parse(fs.readFileSync(new URL('../src/pvgis-fallback.json', import.meta.url)));
let ok = true;
for (const [city, d] of Object.entries(fb.data)) {
  for (const angle of [0, 30]) {
    const u = `https://re.jrc.ec.europa.eu/api/v5_2/PVcalc?lat=${d.lat}&lon=${d.lon}&peakpower=5&loss=14&angle=${angle}&aspect=0&outputformat=json`;
    const j = await (await fetch(u)).json();
    const live = j.outputs.totals.fixed.E_y;
    const ours = 5 * d.byAngle[angle].E_y;
    const diff = Math.abs(live - ours) / live * 100;
    if (diff > 0.5) ok = false;
    console.log(`${city} 5 кВт, наклон ${angle}°: PVGIS ${live.toFixed(0)} кВт·ч, наш расчёт ${ours.toFixed(0)} кВт·ч, расхождение ${diff.toFixed(3)}%`);
  }
  const o = `https://re.jrc.ec.europa.eu/api/v5_2/PVcalc?lat=${d.lat}&lon=${d.lon}&peakpower=5&loss=14&optimalangles=1&outputformat=json`;
  const j = await (await fetch(o)).json();
  console.log(`${city} 5 кВт, оптимальный угол ${j.inputs.mounting_system.fixed.slope.value}°: ${j.outputs.totals.fixed.E_y.toFixed(0)} кВт·ч (справочно)`);
}
process.exit(ok ? 0 : 1);
