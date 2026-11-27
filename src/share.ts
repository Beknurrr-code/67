// «Поделиться»: состояние расчёта в URL (без сервера).
import type { CityId } from './config';
import type { LngLat } from './layout';
/** e — раскладка из редактора «Моя крыша»: панели [грань, u, v, поворот], средний множитель k, потеря от тени l, тип крыши и угол конька */
export interface EditShare { p: [string, number, number, 0 | 1][]; k: number; l: number; t: 'flat' | 'gable' | 'hip'; a: number }
export interface ShareState { c: CityId; r: LngLat[]; h: number; f: boolean; p: number; k: boolean; u?: number; e?: EditShare }
const b64e = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64d = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
export function encodeShare(s: ShareState): string {
  return b64e(JSON.stringify({ ...s, r: s.r.map(([x, y]) => [Math.round(x * 1e6) / 1e6, Math.round(y * 1e6) / 1e6]) }));
}
export function decodeShare(t: string): ShareState | null {
  try { const j = JSON.parse(b64d(t)); if (!Array.isArray(j.r) || j.r.length < 3 || typeof j.c !== 'string') return null; return j; } catch { return null; }
}
