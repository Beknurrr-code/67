import fallback from './pvgis-fallback.json';
import type { PvYield } from './calc';
import type { CityId } from './config';
import { orientationFactor } from './layout';

export interface YieldResult extends PvYield { source: 'pvgis-live' | 'pvgis-cached'; angle: number; aspect: number; note: string }

const cache = new Map<string, YieldResult>();

function nearestAngle(angle: number): string {
  const keys = [0, 10, 20, 30, 35, 40];
  return String(keys.reduce((b, k) => (Math.abs(k - angle) < Math.abs(b - angle) ? k : b), 0));
}

/** Заранее посчитанная таблица PVGIS (юг). Для другого азимута — множитель-ОЦЕНКА orientationFactor. */
export function cachedYield(city: CityId, angle: number, aspect = 0): YieldResult {
  const k = nearestAngle(angle);
  const d = (fallback as any).data[city].byAngle[k];
  const f = orientationFactor(aspect);
  return { E_y: d.E_y * f, E_m: d.E_m.map((m: number) => m * f), source: 'pvgis-cached', angle: Number(k), aspect,
    note: `заранее посчитано PVGIS для центра города (${(fallback as any)._source})${aspect ? `; азимут ${aspect}° учтён множителем-оценкой ${f.toFixed(2)}` : ''}` };
}

/** Живой запрос PVGIS через прокси /api/pvgis (у PVGIS нет CORS). aspect: 0 — юг, + запад, − восток. */
export async function liveYield(lat: number, lon: number, angle: number, loss: number, city: CityId, aspect = 0, timeoutMs = 8000): Promise<YieldResult> {
  const key = `${lat.toFixed(3)},${lon.toFixed(3)},${angle},${loss},${aspect}`;
  if (cache.has(key)) return cache.get(key)!;
  const q = new URLSearchParams({ lat: lat.toFixed(5), lon: lon.toFixed(5), peakpower: '1', loss: String(loss), angle: String(angle), aspect: String(aspect), outputformat: 'json' });
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    const r = await fetch(`/api/pvgis?${q}`, { signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) throw new Error(String(r.status));
    const j = await r.json();
    const res: YieldResult = {
      E_y: j.outputs.totals.fixed.E_y, E_m: j.outputs.monthly.fixed.map((m: any) => m.E_m),
      source: 'pvgis-live', angle, aspect, note: `PVGIS v5.2, точка ${lat.toFixed(4)}, ${lon.toFixed(4)}, азимут ${aspect}°`,
    };
    cache.set(key, res);
    return res;
  } catch {
    return cachedYield(city, angle, aspect);
  }
}
