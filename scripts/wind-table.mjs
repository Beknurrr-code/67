// Фолбэк ветра по городам: Open-Meteo Historical (ERA5), 2025 год, часовые 10/100 м → src/wind/fallback.json (сводка, не сырые ряды)
import fs from 'node:fs';
const CITIES = { astana: [51.1745, 71.4425], almaty: [43.2795, 76.961], karaganda: [49.968, 73.21], shymkent: [42.38, 69.644], kostanay: [53.1993, 63.63], 'ust-kamenogorsk': [49.944, 82.524] };
const { summarize } = await import('../src/wind/model.ts'); // запуск: npx tsx scripts/wind-table.mjs
const out = { source: 'Open-Meteo Historical Weather API (ERA5), https://open-meteo.com — CC BY 4.0', year: 2025, data: {} };
for (const [id, [lat, lon]] of Object.entries(CITIES)) {
  const u = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&start_date=2025-01-01&end_date=2025-12-31&hourly=wind_speed_10m,wind_direction_10m,wind_speed_100m&wind_speed_unit=ms&timezone=Asia%2FAlmaty`;
  const j = await (await fetch(u)).json(); const h = j.hourly;
  const s = summarize({ time: h.time, s10: h.wind_speed_10m, d10: h.wind_direction_10m, s100: h.wind_speed_100m }, { lat, lon, year: 2025, live: false });
  const r = (x) => Math.round(x * 1000) / 1000; out.data[id] = { ...s, mean10: r(s.mean10), mean100: r(s.mean100), k10: r(s.k10), c10: r(s.c10), rose: s.rose.map((x) => ({ f: r(x.f), v: r(x.v) })), monthMean10: s.monthMean10.map(r), monthMean100: s.monthMean100.map(r) };
  console.log(id, s.mean10.toFixed(2), s.mean100.toFixed(2), 'k', s.k10.toFixed(2));
}
fs.writeFileSync('src/wind/fallback.json', JSON.stringify(out)); console.log('ok');
