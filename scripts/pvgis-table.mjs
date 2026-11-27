// v4: заранее посчитанная таблица PVGIS для новых городов (центр частного района), юг, потери 14%.
// Запуск: node scripts/pvgis-table.mjs → дописывает src/pvgis-fallback.json (Астану и Алматы не трогает).
import fs from 'node:fs';
const PTS = { karaganda: [49.968, 73.21], shymkent: [42.38, 69.644], kostanay: [53.1993, 63.63], 'ust-kamenogorsk': [49.944, 82.524] };
const file = new URL('../src/pvgis-fallback.json', import.meta.url);
const fb = JSON.parse(fs.readFileSync(file, 'utf8'));
for (const [city, [lat, lon]] of Object.entries(PTS)) {
  const byAngle = {};
  for (const angle of [0, 10, 20, 30, 35, 40]) {
    const u = `https://re.jrc.ec.europa.eu/api/v5_2/PVcalc?lat=${lat}&lon=${lon}&peakpower=1&loss=14&angle=${angle}&aspect=0&outputformat=json`;
    let j; for (let t = 0; t < 5 && !j; t++) { try { j = await (await fetch(u)).json(); } catch (e) { console.log('повтор', angle, e.message); await new Promise((r) => setTimeout(r, 2000 * (t + 1))); } }
    if (!j?.outputs) throw new Error('PVGIS недоступен');
    byAngle[angle] = { E_y: j.outputs.totals.fixed.E_y, E_m: j.outputs.monthly.fixed.map((m) => m.E_m) };
    await new Promise((r) => setTimeout(r, 400));
  }
  fb.data[city] = { lat, lon, byAngle, requested: new Date().toISOString().slice(0, 10) };
  console.log(city, 'E_y(30°)=', byAngle[30].E_y);
}
fs.writeFileSync(file, JSON.stringify(fb, null, 1));
