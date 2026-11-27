// Клиент бэкенда. Режим «server» — REST API /api/v1 (вход, БД). Режим «demo» — если сервера/БД нет
// (статический деплой): всё в localStorage этого браузера, с честным бейджем «демо-режим».
import type { CityId } from './config';
import type { LngLat } from './layout';

export type Role = 'resident' | 'installer' | 'akimat';
export type LeadStatus = 'new' | 'assigned' | 'in_work' | 'done' | 'cancelled';
export interface User { id: string; email: string; role: Role; name: string; city: CityId }
export interface HouseIn { city: CityId; district?: string; title: string; ring: LngLat[]; roofH: number; flat: boolean; panels: number; hasCoal: boolean;
  metrics: { roofM2: number; kwp: number; kwhYear: number; savingsYear: number; paybackYears: number; co2Tons: number; yieldSource: string } }
export interface House extends Omit<HouseIn, 'metrics'> { id: string; at: string; roofM2: number; kwp: number; kwhYear: number; savingsYear: number; paybackYears: number; co2Tons: number; yieldSource: string }
export interface LeadIn { houseId?: string; city: CityId; district?: string; lat: number; lon: number; roofM2: number; kwp: number; measures: string[]; contactName: string; phone: string; consent: true }
export interface Lead { id: string; houseId: string | null; city: CityId; district: string | null; lat: number; lon: number; roofM2: number; kwp: number; measures: string[]; contactName: string; phone: string; contactHidden: boolean; status: LeadStatus; installerId: string | null; installerName: string | null; note: string; at: string; updatedAt: string; demo?: boolean }
export interface InstallerProfile { company: string; cities: CityId[]; districts: string[]; phone: string; about: string }
export interface AkimatStats { byStatus: { city: string; status: LeadStatus; n: number; kwp: number }[]; byDistrict: { city: string; district: string; n: number; kwp: number }[]; houses: { city: string; n: number }[]; installers: number; note: string }
export class ApiError extends Error { constructor(public status: number, public code: string, public issues?: { path: string; message: string }[]) { super(code); } }

export const STATUS: Record<LeadStatus, { ru: string; cls: string }> = {
  new: { ru: 'Новая', cls: 'pri' }, assigned: { ru: 'Взята монтажником', cls: 'ok' }, in_work: { ru: 'В работе', cls: 'ok' }, done: { ru: 'Выполнена', cls: '' }, cancelled: { ru: 'Отменена', cls: 'bad' },
};

let modeP: Promise<'server' | 'demo'> | null = null;
export function backendMode(): Promise<'server' | 'demo'> {
  modeP ??= fetch('/api/v1/health', { headers: { accept: 'application/json' } })
    .then(async (r) => (r.ok && (await r.json())?.db ? 'server' : 'demo') as 'server' | 'demo').catch(() => 'demo' as const);
  return modeP;
}
async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch('/api/v1' + path, { method, credentials: 'same-origin', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, j.error || 'error', j.issues);
  return j as T;
}

// ---------- демо-режим (localStorage) ----------
const get = <T>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) || '') ?? d; } catch { return d; } };
const set = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v));
const rid = () => Math.random().toString(36).slice(2, 10);
const demo = {
  me: (): User | null => get('ks-demo-user', null),
  houses: (): House[] => get('ks-houses', []),
  leads: (): Lead[] => get<any[]>('kun-shatyr-leads', []).map((l) => ({ houseId: null, district: null, contactName: l.name ?? '', contactHidden: false, installerId: null, installerName: null, note: '', updatedAt: l.at, ...l, status: l.status === 'taken' ? 'assigned' : l.status || 'new', demo: true })),
  saveLeads: (ls: Lead[]) => set('kun-shatyr-leads', ls),
};

export const api = {
  mode: backendMode,
  async me(): Promise<User | null> { return (await backendMode()) === 'server' ? (await call<{ user: User | null }>('GET', '/auth/me')).user : demo.me(); },
  async login(email: string, password: string): Promise<User> { return (await call<{ user: User }>('POST', '/auth/login', { email, password })).user; },
  async register(v: { email: string; password: string; name: string; role: 'resident' | 'installer'; city: CityId; company?: string }): Promise<User> { return (await call<{ user: User }>('POST', '/auth/register', v)).user; },
  /** Демо-режим: вход без пароля, только в этом браузере */
  demoLogin(v: { name: string; role: Role; city: CityId }): User { const u = { id: 'demo', email: 'demo@local', ...v }; set('ks-demo-user', u); return u; },
  async logout() { if ((await backendMode()) === 'server') await call('POST', '/auth/logout'); else localStorage.removeItem('ks-demo-user'); },
  houses: {
    async list(): Promise<House[]> { return (await backendMode()) === 'server' ? (await call<{ houses: House[] }>('GET', '/houses')).houses : demo.houses(); },
    async save(h: HouseIn): Promise<House> {
      if ((await backendMode()) === 'server') return (await call<{ house: House }>('POST', '/houses', h)).house;
      const x: House = { ...h, ...h.metrics, id: rid(), at: new Date().toISOString() } as any; delete (x as any).metrics; set('ks-houses', [x, ...demo.houses()]); return x;
    },
    async remove(id: string) { if ((await backendMode()) === 'server') await call('DELETE', `/houses/${id}`); else set('ks-houses', demo.houses().filter((h) => h.id !== id)); },
    async get(id: string): Promise<House | undefined> { return (await api.houses.list()).find((h) => h.id === id); },
  },
  leads: {
    async list(): Promise<Lead[]> { return (await backendMode()) === 'server' ? (await call<{ leads: Lead[] }>('GET', '/leads')).leads : demo.leads(); },
    async create(l: LeadIn): Promise<Lead> {
      if ((await backendMode()) === 'server') return (await call<{ lead: Lead }>('POST', '/leads', l)).lead;
      const t = new Date().toISOString();
      const x: Lead = { ...l, houseId: l.houseId ?? null, district: l.district ?? null, id: rid(), at: t, updatedAt: t, status: 'new', contactHidden: false, installerId: null, installerName: null, note: '', demo: true };
      demo.saveLeads([x, ...demo.leads()]); return x;
    },
    async act(id: string, action: 'take' | 'in_work' | 'done' | 'cancel' | 'release'): Promise<Lead> {
      if ((await backendMode()) === 'server') return (await call<{ lead: Lead }>('PATCH', `/leads/${id}`, { action })).lead;
      const map: Record<string, LeadStatus> = { take: 'assigned', in_work: 'in_work', done: 'done', cancel: 'cancelled', release: 'new' };
      const ls = demo.leads().map((l) => (l.id === id ? { ...l, status: map[action], installerName: action === 'take' ? demo.me()?.name ?? 'Монтажник' : l.installerName, updatedAt: new Date().toISOString() } : l));
      demo.saveLeads(ls); return ls.find((l) => l.id === id)!;
    },
    clearDemo() { localStorage.removeItem('kun-shatyr-leads'); },
  },
  installer: {
    async get(): Promise<InstallerProfile | null> { return (await backendMode()) === 'server' ? (await call<{ profile: InstallerProfile | null }>('GET', '/installer/profile')).profile : get('ks-demo-installer', null); },
    async put(p: InstallerProfile) { if ((await backendMode()) === 'server') await call('PUT', '/installer/profile', p); else set('ks-demo-installer', p); },
  },
  async akimatStats(): Promise<AkimatStats> {
    if ((await backendMode()) === 'server') return call<AkimatStats>('GET', '/akimat/stats');
    const ls = demo.leads(); const g = new Map<string, any>();
    for (const l of ls) { const k = l.city + l.status; const x = g.get(k) || { city: l.city, status: l.status, n: 0, kwp: 0 }; x.n++; x.kwp += l.kwp; g.set(k, x); }
    return { byStatus: [...g.values()], byDistrict: [], houses: [], installers: 0, note: 'Демо-режим: данные только из этого браузера.' };
  },
};

export function errText(e: unknown): string {
  if (!(e instanceof ApiError)) return 'Сервер недоступен';
  const m: Record<string, string> = { 'bad-credentials': 'Неверный email или пароль', 'email-taken': 'Такой email уже зарегистрирован', 'rate-limit': 'Слишком много попыток. Подождите 15 минут', auth: 'Нужно войти', forbidden: 'Недостаточно прав', conflict: 'Заявку уже взял другой монтажник', 'no-database': 'База данных не подключена' };
  if (e.code === 'validation' && e.issues?.length) return e.issues.map((i) => i.message).join('; ');
  return m[e.code] || `Ошибка: ${e.code}`;
}
