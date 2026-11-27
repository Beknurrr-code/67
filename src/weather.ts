// v5.3: Живые метеоданные Open-Meteo (Forecast + ERA5 Archive) для координат выбранного дома:
// 1) текущая погода и солнечная радиация прямо сейчас -> мгновенная мощность СЭС в эту минуту;
// 2) реальный климат точки за год (ГСОП при +18 °C, годовые осадки, минимум зимой, солнечные дни) с офлайн-фолбэком.
import type { CityId } from './config.js';

export interface LiveWeatherNow {
  tempC: number;
  windMs: number;
  gustMs: number;
  windDeg: number;
  cloudPct: number;
  radiationWm2: number; // коротковолновая солнечная радиация GHI, Вт/м²
  isDay: boolean;
  fetchedAt: string;
  source: 'open-meteo-live' | 'fallback';
}

export interface ClimatePoint {
  hdd18: number; // градусо-сутки отопительного периода (база +18 °C), °C·сут/год
  precipMm: number; // годовые осадки, мм/год
  minWinterC: number; // самая холодная среднесуточная t за год, °C
  maxSummerC: number; // самая жаркая среднесуточная t за год, °C
  frostDays: number; // дней со средней t < 0 °C
  source: 'open-meteo-era5-live' | 'era5-city-baseline';
}

/** Справочные климатические показатели ERA5 (2015–2025) по 6 городам для работы без сети. */
export const CLIMATE_FALLBACK: Record<CityId, Omit<ClimatePoint, 'source'>> = {
  astana: { hdd18: 5580, precipMm: 406, minWinterC: -29.4, maxSummerC: 27.8, frostDays: 156 },
  almaty: { hdd18: 3120, precipMm: 662, minWinterC: -14.8, maxSummerC: 28.9, frostDays: 94 },
  karaganda: { hdd18: 5340, precipMm: 417, minWinterC: -28.1, maxSummerC: 26.9, frostDays: 151 },
  shymkent: { hdd18: 2290, precipMm: 657, minWinterC: -9.6, maxSummerC: 32.4, frostDays: 52 },
  kostanay: { hdd18: 5490, precipMm: 432, minWinterC: -28.9, maxSummerC: 27.4, frostDays: 154 },
  'ust-kamenogorsk': { hdd18: 5190, precipMm: 561, minWinterC: -29.8, maxSummerC: 26.5, frostDays: 148 },
};

/** Мгновенная электрическая мощность СЭС (кВт) при текущей солнечной радиации и температуре воздуха (модель NOCT). */
export function instantSolarKw(kwp: number, radiationWm2: number, tempC: number, pvLossPct = 14): number {
  if (kwp <= 0 || radiationWm2 <= 5) return 0;
  const g = Math.min(1300, Math.max(0, radiationWm2));
  const tCell = tempC + ((45 - 20) / 800) * g; // NOCT ≈ 45 °C
  const tempFactor = Math.max(0.75, Math.min(1.12, 1 - 0.0038 * (tCell - 25)));
  const sysFactor = Math.max(0.5, 1 - pvLossPct / 100);
  return +Math.min(kwp, kwp * (g / 1000) * tempFactor * sysFactor).toFixed(2);
}

/** Расчёт ГСОП и климатических метрик по суточным рядам ERA5 за полный год. */
export function summarizeClimate(tMean: number[], precip: number[]): Omit<ClimatePoint, 'source'> {
  let hdd18 = 0;
  let precipMm = 0;
  let minW = 99;
  let maxS = -99;
  let frostDays = 0;
  for (let i = 0; i < tMean.length; i++) {
    const t = tMean[i];
    const p = precip[i] ?? 0;
    if (t != null && Number.isFinite(t)) {
      if (t < 18) hdd18 += 18 - t;
      if (t < minW) minW = t;
      if (t > maxS) maxS = t;
      if (t < 0) frostDays++;
    }
    if (Number.isFinite(p) && p > 0) precipMm += p;
  }
  return {
    hdd18: Math.round(hdd18),
    precipMm: Math.round(precipMm),
    minWinterC: minW < 90 ? +minW.toFixed(1) : -25,
    maxSummerC: maxS > -90 ? +maxS.toFixed(1) : 28,
    frostDays,
  };
}

/** Загружает живую текущую погоду и солнечную радиацию Open-Meteo (кэш 15 минут). */
export async function loadWeatherNow(lat: number, lon: number, f: typeof fetch = fetch): Promise<LiveWeatherNow> {
  const key = `ks-wx-now-${lat.toFixed(2)}-${lon.toFixed(2)}`;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Date.now() - parsed._ts < 15 * 60_000) return parsed.d;
    }
  } catch { /* */ }
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current=temperature_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m,cloud_cover,shortwave_radiation,is_day&wind_speed_unit=ms&timezone=Asia%2FAlmaty`;
    const ctl = new AbortController();
    const tm = setTimeout(() => ctl.abort(), 6500);
    const res = await f(url, { signal: ctl.signal });
    clearTimeout(tm);
    if (!res.ok) throw new Error(String(res.status));
    const j = await res.json();
    const c = j.current;
    if (!c) throw new Error('empty current');
    const out: LiveWeatherNow = {
      tempC: +(c.temperature_2m ?? 0).toFixed(1),
      windMs: +(c.wind_speed_10m ?? 0).toFixed(1),
      gustMs: +(c.wind_gusts_10m ?? c.wind_speed_10m ?? 0).toFixed(1),
      windDeg: Math.round(c.wind_direction_10m ?? 225),
      cloudPct: Math.round(c.cloud_cover ?? 0),
      radiationWm2: Math.round(c.shortwave_radiation ?? 0),
      isDay: Boolean(c.is_day),
      fetchedAt: String(c.time || new Date().toISOString()),
      source: 'open-meteo-live',
    };
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify({ _ts: Date.now(), d: out }));
    } catch { /* */ }
    return out;
  } catch {
    return {
      tempC: -6,
      windMs: 4.2,
      gustMs: 7.5,
      windDeg: 225,
      cloudPct: 35,
      radiationWm2: 260,
      isDay: true,
      fetchedAt: '',
      source: 'fallback',
    };
  }
}

/** Загружает годовой климат ERA5 (2025) для точных координат дома (кэш в localStorage, фолбэк по городу). */
export async function loadClimatePoint(lat: number, lon: number, city: CityId, f: typeof fetch = fetch): Promise<ClimatePoint> {
  const key = `ks-clim-${lat.toFixed(2)}-${lon.toFixed(2)}`;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    if (raw) return JSON.parse(raw);
  } catch { /* */ }
  try {
    const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&start_date=2025-01-01&end_date=2025-12-31&daily=temperature_2m_mean,precipitation_sum&timezone=Asia%2FAlmaty`;
    const ctl = new AbortController();
    const tm = setTimeout(() => ctl.abort(), 7500);
    const res = await f(url, { signal: ctl.signal });
    clearTimeout(tm);
    if (!res.ok) throw new Error(String(res.status));
    const j = await res.json();
    const d = j.daily;
    if (!d?.temperature_2m_mean?.length) throw new Error('empty daily');
    const out: ClimatePoint = {
      ...summarizeClimate(d.temperature_2m_mean, d.precipitation_sum || []),
      source: 'open-meteo-era5-live',
    };
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(out));
    } catch { /* */ }
    return out;
  } catch {
    const base = CLIMATE_FALLBACK[city] || CLIMATE_FALLBACK.astana;
    return { ...base, source: 'era5-city-baseline' };
  }
}
