// v5.5 «Ветер»: экран в панели карты + слои на карте (одиночная мачта или группа ветряков, зоны ветровой тени, частицы). Модель — НЕ CFD.
import { SECTORS, TURBINES, ALL_TURBINES, TERRAIN_META, arrayWakeFactor, findTurbine, aep, terrainHubFactor, power, prevailing, siteCheck, summarize, verdict, weibullPdf, type Obst, type TerrainClass, type WindSummary } from './model';
import fb from './fallback.json';
import { fmt, esc, ic } from '../ui';
import { figure } from '../media';

export type LngLat = [number, number];
export interface WindState { mast: LngLat | null; tid: string; hub: number; terrain?: 'auto' | TerrainClass; count?: number; sum: WindSummary | null; loading: boolean; key: string }
export const windState = (): WindState => ({ mast: null, tid: 't3', hub: 18, terrain: 'auto', count: 1, sum: null, loading: false, key: '' });

const FB = (fb as any).data as Record<string, WindSummary>;
const MON = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

/** Open-Meteo Archive (ERA5) по точке дома за 2025 год; кэш в localStorage; без сети — заранее посчитанный год для города. */
export async function loadWind(lat: number, lon: number, city: string): Promise<WindSummary> {
  const key = `ks-wind-${lat.toFixed(2)}-${lon.toFixed(2)}`;
  try { const c = localStorage.getItem(key); if (c) return JSON.parse(c); } catch { /* */ }
  try {
    const u = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&start_date=2025-01-01&end_date=2025-12-31&hourly=wind_speed_10m,wind_direction_10m,wind_speed_100m&wind_speed_unit=ms&timezone=Asia%2FAlmaty`;
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 9000);
    const j = await (await fetch(u, { signal: ctl.signal })).json(); clearTimeout(tm);
    const h = j.hourly; if (!h?.time?.length) throw new Error('пустой ответ');
    const s = summarize({ time: h.time, s10: h.wind_speed_10m, d10: h.wind_direction_10m, s100: h.wind_speed_100m }, { lat, lon, year: 2025, live: true });
    try { localStorage.setItem(key, JSON.stringify(s)); } catch { /* */ }
    return s;
  } catch { return { ...(FB[city] || FB.astana), source: 'open-meteo-cached' }; }
}

/** Метры ↔ градусы около точки */
export const toM = (o: LngLat, p: LngLat): [number, number] => [(p[0] - o[0]) * 111320 * Math.cos((o[1] * Math.PI) / 180), (p[1] - o[1]) * 110540];
export const toLL = (o: LngLat, x: number, y: number): LngLat => [o[0] + x / (111320 * Math.cos((o[1] * Math.PI) / 180)), o[1] + y / 110540];

export function resolveTerrain(st: WindState, obs: Obst[]): TerrainClass {
  if (st.terrain && st.terrain !== 'auto') return st.terrain;
  const near = obs.filter((o) => Math.hypot(o.x, o.y) <= 150).length;
  return near === 0 ? 'steppe' : near <= 3 ? 'suburb' : 'urban';
}

export interface WindCalc {
  t: (typeof ALL_TURBINES)[number];
  count: number;
  terrain: TerrainClass;
  wakeLossK: number;
  prev: number;
  site: ReturnType<typeof siteCheck>;
  kwh: number;
  byMonth: number[];
  cf: number;
  tg: number;
  totalPriceTg: number;
  payback: number;
  v: ReturnType<typeof verdict>;
  vHub: number;
}
export function windCalc(st: WindState, obs: Obst[], tariff: number): WindCalc | null {
  if (!st.sum || !st.mast) return null;
  const t = findTurbine(st.tid);
  const count = Math.max(1, Math.min(12, Math.round(st.count ?? 1)));
  const terrain = resolveTerrain(st, obs);
  const prev = prevailing(st.sum);
  const site = siteCheck(0, 0, terrain === 'steppe' ? [] : obs, prev, st.hub);
  const wakeLossK = arrayWakeFactor(count);
  const effSite = (terrain === 'steppe' ? 1 : site.siteK) * wakeLossK;
  const single = aep(t, st.sum, st.hub, effSite, terrain);
  const kwh = single.kwh * count;
  const byMonth = single.byMonth.map((m) => m * count);
  const totalPriceTg = t.priceTg * count * (count >= 3 ? 0.92 : 1);
  const tg = kwh * tariff;
  const payback = tg > 0 ? totalPriceTg / tg : Infinity;
  const siteOk = terrain === 'steppe' ? st.hub >= Math.max(12, t.rotor * 1.1) : site.ok;
  return {
    t, count, terrain, wakeLossK, prev, site: { ...site, ok: siteOk },
    kwh, byMonth, cf: single.cf, tg, totalPriceTg, payback,
    v: verdict(single.cf, payback, siteOk),
    vHub: st.sum.mean10 * terrainHubFactor(st.hub, terrain) * (terrain === 'steppe' ? 1 : site.siteK),
  };
}

/** Координаты группы мачт при расстановке поперёк преобладающего ветра с шагом 5D */
export function windGroupMasts(origin: LngLat, count: number, rotorM: number, prevDeg: number): LngLat[] {
  if (count <= 1) return [origin];
  const step = Math.max(18, rotorM * 5);
  const rad = (prevDeg * Math.PI) / 180;
  const rx = Math.cos(rad), ry = -Math.sin(rad); // поперёк ветра
  const dx = -Math.sin(rad), dy = -Math.cos(rad); // по ветру (для 2-го ряда)
  const out: LngLat[] = [];
  const perRow = Math.min(6, count);
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / perRow);
    const col = (i % perRow) - (Math.min(perRow, count - row * perRow) - 1) / 2;
    const stag = row % 2 ? step * 0.5 : 0;
    out.push(toLL(origin, rx * (col * step + stag) + dx * (row * rotorM * 7), ry * (col * step + stag) + dy * (row * rotorM * 7)));
  }
  return out;
}

// ---------- графики (SVG, без библиотек) ----------
export function roseSvg(s: WindSummary, size = 170): string {
  const c = size / 2, R = c - 18; const maxF = Math.max(...s.rose.map((r) => r.f)) || 1; const maxV = Math.max(...s.rose.map((r) => r.v)) || 1; const prev = prevailing(s) / 22.5;
  const petals = s.rose.map((r, i) => {
    const a0 = ((i * 22.5 - 9) * Math.PI) / 180, a1 = ((i * 22.5 + 9) * Math.PI) / 180, rr = 6 + (R - 6) * (r.f / maxF);
    const p = (a: number, rad: number) => `${(c + rad * Math.sin(a)).toFixed(1)},${(c - rad * Math.cos(a)).toFixed(1)}`;
    const op = 0.35 + 0.65 * (r.v / maxV);
    return `<path d="M${p(a0, 5)} L${p(a0, rr)} A${rr} ${rr} 0 0 1 ${p(a1, rr)} L${p(a1, 5)} Z" fill="${i === prev ? 'var(--saffron)' : 'var(--fg)'}" fill-opacity="${i === prev ? 1 : op * 0.55}"><title>${SECTORS[i]}: ${fmt(r.f * 100, 1)}% часов, ${fmt(r.v, 1)} м/с</title></path>`;
  }).join('');
  const rings = [0.33, 0.66, 1].map((k) => `<circle cx="${c}" cy="${c}" r="${(6 + (R - 6) * k).toFixed(1)}" fill="none" stroke="var(--line-2)" stroke-dasharray="2 3"/>`).join('');
  const lab = (t: string, x: number, y: number) => `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="middle" font-size="10" font-weight="600" fill="var(--mu)">${t}</text>`;
  return `<svg class="w-rose" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="Роза ветров">${rings}${petals}${lab('С', c, 7)}${lab('Ю', c, size - 7)}${lab('В', size - 7, c)}${lab('З', 7, c)}</svg>`;
}
/** Часы в год по скорости на высоте мачты + Вейбулл + кривая мощности турбины */
export function distSvg(s: WindSummary, hub: number, siteK: number, tid: string, w = 340, h = 150, terrain: TerrainClass = 'urban'): string {
  const f = terrainHubFactor(hub, terrain) * siteK; const t = findTurbine(tid);
  const bins = new Array(20).fill(0); s.hist.forEach((m) => m.forEach((n, i) => { const v = (i + 0.5) * f; bins[Math.min(19, Math.floor(v))] += n; }));
  const tot = bins.reduce((a, b) => a + b, 0) || 1; const maxB = Math.max(...bins) / tot; const pl = 26, pb = 18, W = w - pl - 6, H = h - pb - 8;
  const x = (v: number) => pl + (v / 20) * W; const y = (p: number) => 8 + H - (p / (maxB * 1.1)) * H;
  const bars = bins.map((n, i) => `<rect x="${x(i) + 1}" y="${y(n / tot)}" width="${W / 20 - 2}" height="${8 + H - y(n / tot)}" fill="var(--fg)" fill-opacity=".16"/>`).join('');
  const k = s.k10, cc = s.c10 * f; let wp = ''; for (let v = 0.2; v <= 20; v += 0.4) wp += `${wp ? 'L' : 'M'}${x(v).toFixed(1)},${y(weibullPdf(v, k, cc)).toFixed(1)}`;
  let pc = ''; for (let v = 0; v <= 20; v += 0.5) pc += `${pc ? 'L' : 'M'}${x(v).toFixed(1)},${(8 + H - (power(t, v) / t.rated) * H).toFixed(1)}`;
  const ax = [0, 5, 10, 15, 20].map((v) => `<text x="${x(v)}" y="${h - 4}" font-size="9" text-anchor="middle" fill="var(--mu)">${v}</text>`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="Распределение скорости ветра">${bars}<path d="${wp}" fill="none" stroke="var(--fg)" stroke-width="1.6"/><path d="${pc}" fill="none" stroke="var(--saffron)" stroke-width="2.2" stroke-dasharray="5 3"/>${ax}<text x="${w - 6}" y="${h - 4}" font-size="9" text-anchor="end" fill="var(--mu)">м/с</text><line x1="${pl}" x2="${w - 6}" y1="${8 + H}" y2="${8 + H}" stroke="var(--line-2)"/></svg>`;
}
/** Солнце + ветер по месяцам (кВт·ч), линия — потребление */
export function hybridSvg(sun: number[], wind: number[], use: number, w = 340, h = 150): string {
  const max = Math.max(use, ...sun.map((s, i) => s + wind[i])) * 1.1 || 1; const pl = 8, pb = 16, W = w - pl * 2, H = h - pb - 6, bw = W / 12;
  const y = (v: number) => 6 + H - (v / max) * H;
  const bars = sun.map((s, i) => `<rect x="${pl + i * bw + 2}" y="${y(s)}" width="${bw - 4}" height="${6 + H - y(s)}" fill="var(--saffron)"><title>${MON[i]}: солнце ${fmt(s)} кВт·ч</title></rect><rect x="${pl + i * bw + 2}" y="${y(s + wind[i])}" width="${bw - 4}" height="${Math.max(0, y(s) - y(s + wind[i]))}" fill="var(--fg)" fill-opacity=".75"><title>${MON[i]}: ветер ${fmt(wind[i])} кВт·ч</title></rect><text x="${pl + i * bw + bw / 2}" y="${h - 3}" font-size="9" text-anchor="middle" fill="var(--mu)">${MON[i][0].toUpperCase()}</text>`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="Солнце и ветер по месяцам">${bars}<line x1="${pl}" x2="${w - pl}" y1="${y(use)}" y2="${y(use)}" stroke="var(--ember)" stroke-dasharray="4 3" stroke-width="1.5"/></svg>`;
}

// ---------- панель ----------
export function windView(st: WindState, r: WindCalc | null, solarMonthly: number[] | null, use: number): string {
  if (st.loading || !st.sum) return `<div class="w-load"><div class="w-spin"></div><p class="small muted">Загружаем часовой ветер за 2025 год для этой точки (Open-Meteo, реанализ ERA5)…</p></div>`;
  const s = st.sum;
  const head = `<div class="w-head"><span class="eyebrow">Ветроэнергетика · двор vs степь · не CFD</span><p class="xs muted">${s.source === 'open-meteo-live' ? 'Open-Meteo Archive, ERA5, 2025 г., 8 760 часов для точки' : 'Open-Meteo, ERA5, 2025 г. — кэш города (офлайн)'} · CC BY 4.0</p></div>`;
  if (!r) return `${head}<div class="note warn small"><span>Нажмите на карте место во дворе или в поле, где могла бы стоять мачта.</span></div>`;
  const sun = solarMonthly ?? new Array(12).fill(0);
  const homeOpts = TURBINES.map((t) => `<option value="${t.id}" ${t.id === r.t.id ? 'selected' : ''}>${t.name}</option>`).join('');
  const farmOpts = ALL_TURBINES.filter((t) => t.scale === 'farm').map((t) => `<option value="${t.id}" ${t.id === r.t.id ? 'selected' : ''}>${t.name}</option>`).join('');
  return `${head}
  <div class="w-verdict ${r.v.tone}"><b>${r.v.tone === 'bad' ? 'Невыгодно' : r.v.tone === 'warn' ? 'Условно / зимний гибрид' : 'Окупается на открытом месте'}</b><p>${esc(r.v.text.replace(/^[^:]+:\s*/, '').replace(/окупаемость ≈(\d{3,}) лет/, 'за срок службы турбины (20–25 лет) не окупится'))}</p></div>
  <div class="kpis w-kpis">
    <div class="kpi"><small>Выработка${r.count > 1 ? ` (${r.count} шт.)` : ''}</small><b>${r.kwh >= 100_000 ? `${fmt(r.kwh / 1000, 1)} <i>МВт·ч</i>` : `${fmt(r.kwh)} <i>кВт·ч</i>`}</b></div>
    <div class="kpi"><small>Экономия</small><b>${r.tg >= 10_000_000 ? `${fmt(r.tg / 1_000_000, 2)} <i>млн ₸</i>` : `${fmt(r.tg)} <i>₸/год</i>`}</b></div>
    <div class="kpi"><small>Окупаемость</small><b>${isFinite(r.payback) && r.payback < 99 ? `${fmt(r.payback, 1)} <i>лет</i>` : '—'}</b></div>
    <div class="kpi"><small>КИУМ</small><b>${fmt(r.cf * 100, 1)} <i>%</i></b></div>
  </div>
  <div class="card w-ctl">
    <div class="row"><span>Рельеф площадки</span>
      <div class="seg sm" id="wTerrSeg">
        ${(['urban', 'suburb', 'steppe'] as TerrainClass[]).map((tc) => `<button type="button" data-wterr="${tc}" class="${r.terrain === tc ? 'on' : ''}">${TERRAIN_META[tc].short}</button>`).join('')}
      </div>
    </div>
    <label class="row"><span>Турбина</span><select id="wTurb"><optgroup label="Бытовые (частный двор)">${homeOpts}</optgroup><optgroup label="Фермерские и пром. (участок / КХ)">${farmOpts}</optgroup></select></label>
    <div class="row"><span>Число ветряков (шаг 5D)</span>
      <div class="seg sm" id="wCntSeg">${[1, 2, 3, 5, 8].map((n) => `<button type="button" data-wcnt="${n}" class="${r.count === n ? 'on' : ''}">${n}</button>`).join('')}</div>
    </div>
    <label class="row"><span>Высота мачты <b id="wHubV">${st.hub} м</b></span><span class="xs muted">ветер <b>${fmt(r.vHub, 1)} м/с</b></span></label>
    <input type="range" id="wHub" min="6" max="60" step="1" value="${st.hub}" aria-label="Высота мачты">
    ${r.count > 1 ? `<div class="row"><span>Парковый КПД (след соседей)</span><b>${fmt(r.wakeLossK * 100, 1)}%</b></div>` : ''}
    <div class="row"><span>Бюджет под ключ <span class="badge warn">оценка</span></span><b>${fmt(r.totalPriceTg)} ₸</b></div>
  </div>
  <button class="btn roofed-btn" id="goLandFromWind">${ic('compass')} <span><b>Спроектировать большой участок (СЭС + Ветропарк)</b><small>гектары, наземные столы 35° + фермерские ветряки в 3D</small></span></button>
  <div class="card w-site ${r.site.ok ? 'ok' : 'bad'}"><b>Проверка площадки (${TERRAIN_META[r.terrain].label})</b>
    <p class="small">${r.terrain === 'steppe'
      ? `Открытый участок без плотной застройки: ветер не тормозится крышами соседей (на 100 м по ERA5 в среднем <b>${fmt(s.mean100, 1)} м/с</b>). Рекомендуемая мачта для ротора ${r.t.rotor} м — от <b>${Math.ceil(Math.max(12, r.t.rotor * 1.1))} м</b>.`
      : `Самое высокое здание в радиусе 150 м — <b>${fmt(r.site.maxH, 1)} м</b>. Правило «ротор на 9 м выше препятствий» требует мачту от <b>${fmt(r.site.needHub, 0)} м</b>. ${r.site.ok ? 'Выполнено.' : `Сейчас ${st.hub} м — ниже, потери ≈${fmt((1 - r.site.siteK) * 100)}%.`}${r.site.wake > 0.05 ? ` Мачта в ветровой тени при ${SECTORS[Math.round(r.prev / 22.5) % 16]} ветре.` : ''}`}</p>
    <p class="xs muted">Кликните по карте, чтобы переставить мачту${r.count > 1 ? ` (ряд из ${r.count} турбин выстроится поперёк ${SECTORS[Math.round(r.prev / 22.5) % 16]} ветра)` : ''}.</p></div>
  <div class="card w-two"><div><h4>Роза ветров, 10 м</h4>${roseSvg(s)}<p class="xs muted">Преобладает ${SECTORS[Math.round(r.prev / 22.5) % 16]} (по Σv³). На 10 м: ${fmt(s.mean10, 1)} м/с · на 100 м: ${fmt(s.mean100, 1)} м/с.</p></div>
    <div><h4>Скорость на ${st.hub} м</h4>${distSvg(s, st.hub, r.terrain === 'steppe' ? r.wakeLossK : r.site.siteK * r.wakeLossK, r.t.id, 340, 150, r.terrain)}<p class="xs muted">Столбики — часы в год, линия — Вейбулл (k=${fmt(s.k10, 2)}), пунктир — кривая турбины.</p></div></div>
  <div class="card"><h4>Солнце + ветер по месяцам</h4>${hybridSvg(sun, r.byMonth, use)}
    <p class="xs muted"><span class="sw" style="background:var(--saffron)"></span>солнце <span class="sw" style="background:var(--fg)"></span>ветер <span class="sw" style="background:var(--ember)"></span>потребление. За год: солнце ${fmt(sun.reduce((a, b) => a + b, 0))}, ветер ${fmt(r.kwh)} кВт·ч.</p></div>
  ${figure('photo-domestic-turbine-kellner', { ratio: '4/3', cls: 'w-photo', sizes: '380px' })}
  <p class="xs muted">Оценка, НЕ CFD: логарифмический профиль шероховатости (${TERRAIN_META[r.terrain].short.toLowerCase()}), предел Бетца × 0,75, правило 20·H для зданий и шаг 5D между мачтами. Перед закупкой ВЭУ обязателен инструментальный ветромониторинг на площадке от 3–6 мес.</p>`;
}

// ---------- карта: зоны ветровой тени ----------
export function wakeGeo(mast: LngLat, obs: (Obst & { ring?: LngLat[] })[], fromDeg: number, hub: number): any {
  const a = (fromDeg * Math.PI) / 180; const dx = -Math.sin(a), dy = -Math.cos(a); const nx = -dy, ny = dx; const feats: any[] = [];
  for (const o of obs) {
    if (Math.hypot(o.x, o.y) > 160 || hub >= o.h * 2) continue; const L = Math.min(20 * o.h, 160);
    const p = (al: number, ac: number) => toLL(mast, o.x + dx * al + nx * ac, o.y + dy * al + ny * ac);
    const ring = [p(0, -o.r), p(L, -(o.r + L * 0.25)), p(L, o.r + L * 0.25), p(0, o.r)];
    feats.push({ type: 'Feature', properties: { h: o.h }, geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] } });
  }
  const circ: LngLat[] = []; for (let i = 0; i <= 64; i++) { const t = (i / 64) * Math.PI * 2; circ.push(toLL(mast, 150 * Math.cos(t), 150 * Math.sin(t))); }
  feats.push({ type: 'Feature', properties: { ring150: 1 }, geometry: { type: 'LineString', coordinates: circ } });
  return { type: 'FeatureCollection', features: feats };
}

// ---------- частицы ветра (canvas поверх карты) ----------
export function windParticles(host: HTMLElement, getDir: () => { from: number; bearing: number; speed: number } | null): () => void {
  const cv = document.createElement('canvas'); cv.className = 'w-particles'; host.appendChild(cv); const ctx = cv.getContext('2d')!;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches; let raf = 0, alive = true; const N = 220;
  const P = Array.from({ length: N }, () => ({ x: Math.random(), y: Math.random(), age: Math.random() * 80 }));
  const fit = () => { const r = host.getBoundingClientRect(); cv.width = r.width * devicePixelRatio; cv.height = r.height * devicePixelRatio; cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px'; };
  fit(); const ro = new ResizeObserver(fit); ro.observe(host);
  const dark = () => document.documentElement.dataset.theme === 'dark';
  const step = () => {
    if (!alive) return; const d = getDir(); const W = cv.width, H = cv.height;
    ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over';
    if (d) {
      const a = ((d.from + 180 - d.bearing) * Math.PI) / 180; const vx = Math.sin(a), vy = -Math.cos(a); const sp = (0.6 + d.speed * 0.45) * devicePixelRatio;
      ctx.strokeStyle = dark() ? 'rgba(243,237,226,.55)' : 'rgba(27,42,74,.45)'; ctx.lineWidth = 1.2 * devicePixelRatio; ctx.beginPath();
      for (const p of P) {
        const x0 = p.x * W, y0 = p.y * H; const wob = Math.sin((p.y * 9 + p.age * 0.05)) * 0.25;
        p.x += ((vx + wob * vy) * sp) / W; p.y += ((vy - wob * vx) * sp) / H; p.age++;
        if (p.age > 90 || p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) { p.x = Math.random(); p.y = Math.random(); p.age = 0; continue; }
        ctx.moveTo(x0, y0); ctx.lineTo(p.x * W, p.y * H);
      }
      ctx.stroke();
    }
    if (!reduce) raf = requestAnimationFrame(step);
  };
  step();
  return () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); cv.remove(); };
}

/** HTML-маркер ветряка с вращающимся ротором (скорость — от ветра на высоте мачты) */
export function turbineEl(): HTMLElement {
  const el = document.createElement('div'); el.className = 'w-turbine';
  el.innerHTML = `<svg viewBox="0 0 60 90" width="60" height="90" aria-hidden="true"><path d="M29 30 L27.5 88 H32.5 L31 30Z" fill="var(--ink)"/><ellipse cx="30" cy="88" rx="9" ry="2.5" fill="rgb(0 0 0/.25)"/><g class="w-rotor"><path d="M30 28 C28 18 29 6 30 2 C31 6 32 18 30 28Z" fill="var(--paper)" stroke="var(--ink)" stroke-width="1.2"/><path d="M30 28 C28 18 29 6 30 2 C31 6 32 18 30 28Z" transform="rotate(120 30 28)" fill="var(--paper)" stroke="var(--ink)" stroke-width="1.2"/><path d="M30 28 C28 18 29 6 30 2 C31 6 32 18 30 28Z" transform="rotate(240 30 28)" fill="var(--paper)" stroke="var(--ink)" stroke-width="1.2"/><circle cx="30" cy="28" r="3" fill="var(--saffron)" stroke="var(--ink)"/></g></svg><span class="w-tag"></span>`;
  return el;
}
