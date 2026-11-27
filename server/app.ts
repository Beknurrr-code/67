// REST API Күн-шатыр v4 (Hono): вход, дома, заявки, монтажники, агрегаты для акимата.
// Работает в Node (vite dev/preview, `npm run api`) и в Vercel Functions (api/v1/[...route].ts).
import { Hono, type Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Db } from './db.js';
import { chatSchema, sseResponse, type Provider } from './assistant.js';

export type Role = 'resident' | 'installer' | 'akimat';
export interface User { id: string; email: string; role: Role; name: string; city: string }
type Env = { Variables: { user: User | null } };

const COOKIE = 'ks_sid';
const SESSION_DAYS = 14;
const LOGIN_LIMIT = 5; // неудачных попыток за 15 минут на пару email+IP
const now = () => new Date().toISOString();
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const J = (s: unknown, d: any = null) => { try { return typeof s === 'string' ? JSON.parse(s) : s ?? d; } catch { return d; } };

const CITY = z.enum(['astana', 'almaty', 'karaganda', 'shymkent', 'ust-kamenogorsk', 'kostanay']);
const Email = z.string().trim().toLowerCase().email().max(120);
const Password = z.string().min(8, 'Пароль — не короче 8 символов').max(100);
const LngLat = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
export const schemas = {
  register: z.object({ email: Email, password: Password, name: z.string().trim().min(1).max(80), role: z.enum(['resident', 'installer']), city: CITY.default('astana'), company: z.string().trim().max(120).optional() }),
  login: z.object({ email: Email, password: z.string().min(1).max(100) }),
  house: z.object({
    city: CITY, district: z.string().max(40).optional(), title: z.string().trim().min(1).max(160), ring: z.array(LngLat).min(3).max(500),
    roofH: z.number().min(0).max(200), flat: z.boolean(), panels: z.number().int().min(0).max(2000), hasCoal: z.boolean(),
    metrics: z.object({ roofM2: z.number(), kwp: z.number(), kwhYear: z.number(), savingsYear: z.number(), paybackYears: z.number(), co2Tons: z.number(), yieldSource: z.string().max(60) }),
  }),
  lead: z.object({
    houseId: z.string().max(60).optional(), city: CITY, district: z.string().max(40).optional(),
    lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180), roofM2: z.number().min(0).max(100000), kwp: z.number().min(0).max(200),
    measures: z.array(z.string().max(400)).max(12).default([]), contactName: z.string().trim().max(80).default(''),
    phone: z.string().trim().max(30).regex(/^[0-9+()\-\s]*$/, 'Телефон: только цифры, +, -, ( )').default(''),
    consent: z.literal(true, { error: 'Нужно согласие на обработку данных' }),
  }),
  leadPatch: z.object({ action: z.enum(['take', 'in_work', 'done', 'cancel', 'release']), note: z.string().max(500).optional() }),
  installer: z.object({ company: z.string().trim().max(120), cities: z.array(CITY).min(1).max(6), districts: z.array(z.string().max(40)).max(40), phone: z.string().trim().max(30), about: z.string().max(800) }),
};

const bad = (c: Context, e: z.ZodError) => c.json({ error: 'validation', issues: e.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) }, 400);
const ip = (c: Context) => c.req.header('x-forwarded-for')?.split(',')[0].trim() || c.req.header('x-real-ip') || 'local';

export function createApp(getDb: () => Promise<Db | null>, opts: { secureCookies?: boolean; ai?: () => Provider | null } = {}) {
  const app = new Hono<Env>().basePath('/api/v1');
  let dbp: Promise<Db | null> | null = null;
  const db = async () => { dbp ??= getDb(); return dbp; };

  app.onError((err, c) => { console.error('[api]', err); return c.json({ error: 'server' }, 500); });

  // Ассистент: не требует БД. Нет ключа → 501, клиент включает офлайн-режим «без ИИ».
  const chatHits = new Map<string, number[]>();
  app.post('/chat', async (c) => {
    const p = opts.ai?.() ?? null;
    if (!p) return c.json({ error: 'no-ai-key' }, 501);
    const k = ip(c); const t = Date.now(); const hits = (chatHits.get(k) ?? []).filter((x) => t - x < 60_000);
    if (hits.length >= 20) return c.json({ error: 'rate-limit' }, 429);
    hits.push(t); chatHits.set(k, hits); if (chatHits.size > 5000) chatHits.clear();
    const parsed = chatSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return bad(c, parsed.error);
    return sseResponse(p, parsed.data);
  });

  // БД нет → 503: фронтенд показывает «демо-режим (без сервера)»
  app.use('*', async (c, next) => {
    if (c.req.path.endsWith('/health')) return next();
    if (!(await db())) return c.json({ error: 'no-database' }, 503);
    return next();
  });
  // сессия из httpOnly-куки
  app.use('*', async (c, next) => {
    c.set('user', null);
    const tok = getCookie(c, COOKIE); const d = await db();
    if (tok && d) {
      const r = await d.all<User & { expires_at: string }>('SELECT u.id, u.email, u.role, u.name, u.city, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?', [sha(tok)]);
      if (r[0] && r[0].expires_at > now()) { const { expires_at: _e, ...u } = r[0]; c.set('user', u); }
    }
    return next();
  });
  const need = (...roles: Role[]) => async (c: Context<Env>, next: () => Promise<void>) => {
    const u = c.get('user');
    if (!u) return c.json({ error: 'auth' }, 401);
    if (roles.length && !roles.includes(u.role)) return c.json({ error: 'forbidden' }, 403);
    await next();
  };
  async function startSession(c: Context<Env>, userId: string) {
    const tok = randomBytes(32).toString('base64url');
    const exp = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
    await (await db())!.run('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', [sha(tok), userId, exp]);
    const secure = opts.secureCookies ?? c.req.url.startsWith('https:');
    setCookie(c, COOKIE, tok, { httpOnly: true, sameSite: 'Lax', secure, path: '/', maxAge: SESSION_DAYS * 86400 });
  }

  app.get('/health', async (c) => { const d = await db(); const ai = opts.ai?.(); return c.json({ ok: true, db: d?.kind ?? null, ai: ai?.name ?? null, ...(ai?.model ? { aiModel: ai.model } : {}) }); });

  // ---------- вход ----------
  app.post('/auth/register', async (c) => {
    const p = schemas.register.safeParse(await c.req.json().catch(() => null)); if (!p.success) return bad(c, p.error);
    const d = (await db())!; const v = p.data;
    if ((await d.all('SELECT id FROM users WHERE email = ?', [v.email])).length) return c.json({ error: 'email-taken' }, 409);
    const id = randomUUID();
    await d.run('INSERT INTO users (id, email, pass_hash, role, name, city, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [id, v.email, await bcrypt.hash(v.password, 10), v.role, v.name, v.city, now()]);
    if (v.role === 'installer') await d.run('INSERT INTO installers (user_id, company, cities) VALUES (?, ?, ?)', [id, v.company ?? '', JSON.stringify([v.city])]);
    await startSession(c, id);
    return c.json({ user: { id, email: v.email, role: v.role, name: v.name, city: v.city } }, 201);
  });
  app.post('/auth/login', async (c) => {
    const p = schemas.login.safeParse(await c.req.json().catch(() => null)); if (!p.success) return bad(c, p.error);
    const d = (await db())!; const key = `${p.data.email}|${ip(c)}`; const since = new Date(Date.now() - 15 * 60e3).toISOString();
    const n = Number((await d.all<{ n: number }>('SELECT COUNT(*) AS n FROM login_attempts WHERE key = ? AND at > ?', [key, since]))[0]?.n ?? 0);
    if (n >= LOGIN_LIMIT) return c.json({ error: 'rate-limit', retryAfterMin: 15 }, 429);
    const u = (await d.all<User & { pass_hash: string }>('SELECT id, email, role, name, city, pass_hash FROM users WHERE email = ?', [p.data.email]))[0];
    if (!u || !(await bcrypt.compare(p.data.password, u.pass_hash))) {
      await d.run('INSERT INTO login_attempts (key, at) VALUES (?, ?)', [key, now()]);
      return c.json({ error: 'bad-credentials' }, 401);
    }
    await d.run('DELETE FROM login_attempts WHERE key = ?', [key]);
    await startSession(c, u.id);
    const { pass_hash: _p, ...user } = u;
    return c.json({ user });
  });
  app.post('/auth/logout', async (c) => {
    const tok = getCookie(c, COOKIE); if (tok) await (await db())!.run('DELETE FROM sessions WHERE token_hash = ?', [sha(tok)]);
    deleteCookie(c, COOKIE, { path: '/' }); return c.json({ ok: true });
  });
  app.get('/auth/me', (c) => c.json({ user: c.get('user') }));

  // ---------- дома (житель) ----------
  const houseOut = (h: any) => ({ id: h.id, city: h.city, district: h.district, title: h.title, ring: J(h.ring, []), roofH: Number(h.roof_h), flat: !!Number(h.flat), panels: Number(h.panels), hasCoal: !!Number(h.has_coal), at: h.created_at, ...J(h.metrics, {}) });
  app.get('/houses', need('resident'), async (c) => c.json({ houses: (await (await db())!.all('SELECT * FROM houses WHERE user_id = ? ORDER BY created_at DESC', [c.get('user')!.id])).map(houseOut) }));
  app.post('/houses', need('resident'), async (c) => {
    const p = schemas.house.safeParse(await c.req.json().catch(() => null)); if (!p.success) return bad(c, p.error);
    const v = p.data; const id = randomUUID(); const d = (await db())!;
    await d.run('INSERT INTO houses (id, user_id, city, district, title, ring, roof_h, flat, panels, has_coal, metrics, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [id, c.get('user')!.id, v.city, v.district ?? null, v.title, JSON.stringify(v.ring), v.roofH, v.flat ? 1 : 0, v.panels, v.hasCoal ? 1 : 0, JSON.stringify(v.metrics), now()]);
    return c.json({ house: houseOut((await d.all('SELECT * FROM houses WHERE id = ?', [id]))[0]) }, 201);
  });
  app.delete('/houses/:id', need('resident'), async (c) => {
    await (await db())!.run('DELETE FROM houses WHERE id = ? AND user_id = ?', [c.req.param('id'), c.get('user')!.id]); return c.json({ ok: true });
  });

  // ---------- заявки ----------
  // Монтажник видит контакты только после того, как взял заявку.
  const leadOut = (l: any, viewer: User) => {
    const mine = viewer.role === 'resident' || l.installer_id === viewer.id;
    return { id: l.id, houseId: l.house_id, city: l.city, district: l.district, lat: Number(l.lat), lon: Number(l.lon), roofM2: Number(l.roof_m2), kwp: Number(l.kwp), measures: J(l.measures, []),
      contactName: mine ? l.contact_name : '', phone: mine ? l.phone : '', contactHidden: !mine, status: l.status, installerId: l.installer_id, installerName: l.installer_name ?? null, note: l.note, at: l.created_at, updatedAt: l.updated_at };
  };
  app.post('/leads', need('resident'), async (c) => {
    const p = schemas.lead.safeParse(await c.req.json().catch(() => null)); if (!p.success) return bad(c, p.error);
    const v = p.data; const u = c.get('user')!; const d = (await db())!;
    if (v.houseId && !(await d.all('SELECT id FROM houses WHERE id = ? AND user_id = ?', [v.houseId, u.id])).length) return c.json({ error: 'house-not-found' }, 404);
    const recent = Number((await d.all<{ n: number }>('SELECT COUNT(*) AS n FROM leads WHERE user_id = ? AND created_at > ?', [u.id, new Date(Date.now() - 864e5).toISOString()]))[0]?.n ?? 0);
    if (recent >= 10) return c.json({ error: 'rate-limit' }, 429);
    const id = randomUUID(); const t = now();
    await d.run('INSERT INTO leads (id, user_id, house_id, city, district, lat, lon, roof_m2, kwp, measures, contact_name, phone, consent_at, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [id, u.id, v.houseId ?? null, v.city, v.district ?? null, v.lat, v.lon, v.roofM2, v.kwp, JSON.stringify(v.measures), v.contactName, v.phone, t, 'new', t, t]);
    return c.json({ lead: leadOut((await d.all('SELECT * FROM leads WHERE id = ?', [id]))[0], u) }, 201);
  });
  app.get('/leads', need('resident', 'installer'), async (c) => {
    const u = c.get('user')!; const d = (await db())!;
    const sel = 'SELECT l.*, iu.name AS installer_name FROM leads l LEFT JOIN users iu ON iu.id = l.installer_id';
    if (u.role === 'resident') return c.json({ leads: (await d.all(`${sel} WHERE l.user_id = ? ORDER BY l.created_at DESC`, [u.id])).map((l) => leadOut(l, u)) });
    const prof = (await d.all<{ cities: string }>('SELECT cities FROM installers WHERE user_id = ?', [u.id]))[0];
    const cities: string[] = J(prof?.cities, [u.city]); const ph = cities.map(() => '?').join(',');
    const rows = await d.all(`${sel} WHERE (l.status = 'new' AND l.city IN (${ph})) OR l.installer_id = ? ORDER BY l.created_at DESC`, [...cities, u.id]);
    return c.json({ leads: rows.map((l) => leadOut(l, u)) });
  });
  app.patch('/leads/:id', need('resident', 'installer'), async (c) => {
    const p = schemas.leadPatch.safeParse(await c.req.json().catch(() => null)); if (!p.success) return bad(c, p.error);
    const u = c.get('user')!; const d = (await db())!; const id = c.req.param('id');
    const l = (await d.all<any>('SELECT * FROM leads WHERE id = ?', [id]))[0]; if (!l) return c.json({ error: 'not-found' }, 404);
    const a = p.data.action; let status = l.status as string; let inst = l.installer_id as string | null;
    if (u.role === 'resident') {
      if (l.user_id !== u.id) return c.json({ error: 'not-found' }, 404);
      if (a !== 'cancel' || !['new', 'assigned'].includes(l.status)) return c.json({ error: 'forbidden' }, 403);
      status = 'cancelled';
    } else {
      if (a === 'take') { if (l.status !== 'new') return c.json({ error: 'conflict' }, 409); status = 'assigned'; inst = u.id; }
      else {
        if (l.installer_id !== u.id) return c.json({ error: 'forbidden' }, 403);
        if (a === 'in_work' && l.status === 'assigned') status = 'in_work';
        else if (a === 'done' && ['assigned', 'in_work'].includes(l.status)) status = 'done';
        else if (a === 'release' && ['assigned', 'in_work'].includes(l.status)) { status = 'new'; inst = null; }
        else return c.json({ error: 'bad-transition' }, 409);
      }
    }
    // условие по старому статусу — защита от гонки «двое взяли одну заявку»
    await d.run('UPDATE leads SET status = ?, installer_id = ?, note = ?, updated_at = ? WHERE id = ? AND status = ?', [status, inst, p.data.note ?? l.note, now(), id, l.status]);
    const r = (await d.all('SELECT l.*, iu.name AS installer_name FROM leads l LEFT JOIN users iu ON iu.id = l.installer_id WHERE l.id = ?', [id]))[0];
    if (r.status !== status) return c.json({ error: 'conflict' }, 409);
    return c.json({ lead: leadOut(r, u) });
  });

  // ---------- профиль монтажника ----------
  app.get('/installer/profile', need('installer'), async (c) => {
    const r = (await (await db())!.all<any>('SELECT * FROM installers WHERE user_id = ?', [c.get('user')!.id]))[0];
    return c.json({ profile: r ? { company: r.company, cities: J(r.cities, []), districts: J(r.districts, []), phone: r.phone, about: r.about } : null });
  });
  app.put('/installer/profile', need('installer'), async (c) => {
    const p = schemas.installer.safeParse(await c.req.json().catch(() => null)); if (!p.success) return bad(c, p.error);
    const v = p.data; const d = (await db())!; const id = c.get('user')!.id;
    await d.run('DELETE FROM installers WHERE user_id = ?', [id]);
    await d.run('INSERT INTO installers (user_id, company, cities, districts, phone, about) VALUES (?, ?, ?, ?, ?, ?)', [id, v.company, JSON.stringify(v.cities), JSON.stringify(v.districts), v.phone, v.about]);
    return c.json({ profile: v });
  });

  // ---------- акимат: только агрегаты, без личных данных ----------
  app.get('/akimat/stats', need('akimat'), async (c) => {
    const d = (await db())!;
    const byStatus = (await d.all<any>('SELECT city, status, COUNT(*) AS n, SUM(kwp) AS kwp FROM leads GROUP BY city, status')).map((r) => ({ city: r.city, status: r.status, n: Number(r.n), kwp: Number(r.kwp) || 0 }));
    const byDistrict = (await d.all<any>("SELECT city, COALESCE(district, '—') AS district, COUNT(*) AS n, SUM(kwp) AS kwp FROM leads WHERE status <> 'cancelled' GROUP BY city, COALESCE(district, '—')")).map((r) => ({ city: r.city, district: r.district, n: Number(r.n), kwp: Number(r.kwp) || 0 }));
    const houses = (await d.all<any>('SELECT city, COUNT(*) AS n FROM houses GROUP BY city')).map((r) => ({ city: r.city, n: Number(r.n) }));
    const installers = Number((await d.all<any>('SELECT COUNT(*) AS n FROM installers'))[0]?.n ?? 0);
    return c.json({ byStatus, byDistrict, houses, installers, note: 'Агрегаты без личных данных: ни имён, ни телефонов, ни точных адресов.' });
  });

  return app;
}
