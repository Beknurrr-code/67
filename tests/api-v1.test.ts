import { describe, it, expect, beforeEach } from 'vitest';
import { createApp } from '../server/app';
import { libsqlDb, pgliteDb, migrate, type Db } from '../server/db';
import { seedDemo, DEMO_USERS } from '../server/seed';
import fs from 'node:fs';
import { SCHEMA_SQLITE, SCHEMA_POSTGRES } from '../server/schema';

// Простой «браузер»: хранит куки между запросами
function client(app: ReturnType<typeof createApp>) {
  let cookie = '';
  const req = async (method: string, path: string, body?: unknown, ip = '1.1.1.1') => {
    const r = await app.request('http://test/api/v1' + path, { method, headers: { 'content-type': 'application/json', cookie, 'x-forwarded-for': ip }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0].includes('=;') ? '' : sc.split(';')[0];
    return { status: r.status, body: await r.json().catch(() => null) as any, setCookie: sc };
  };
  return { req, get cookie() { return cookie; } };
}
const ring = [[71.4394, 51.1764], [71.4396, 51.1764], [71.4396, 51.1766], [71.4394, 51.1766]];
const metrics = { roofM2: 149, kwp: 4.95, kwhYear: 6426, savingsYear: 200422, paybackYears: 9.4, co2Tons: 5.2, yieldSource: 'PVGIS live' };
const leadBody = { city: 'astana', district: 'kenesary', lat: 51.1764, lon: 71.4395, roofM2: 149, kwp: 4.95, measures: ['панели'], contactName: 'Ерлан', phone: '+7 700 111 22 33', consent: true };

for (const kind of ['sqlite', 'postgres(pglite)'] as const) {
  describe(`API v1 — ${kind}`, () => {
    let db: Db; let app: ReturnType<typeof createApp>;
    beforeEach(async () => { db = kind === 'sqlite' ? await libsqlDb(':memory:') : await pgliteDb(); await migrate(db); app = createApp(async () => db, { secureCookies: false }); });

    it('полный сценарий: житель → дом → заявка → монтажник берёт → статус виден жителю', async () => {
      const res = client(app); const inst = client(app);
      const r1 = await res.req('POST', '/auth/register', { email: 'Erlan@Test.kz', password: 'secret-123', name: 'Ерлан', role: 'resident', city: 'astana' });
      expect(r1.status).toBe(201); expect(r1.setCookie).toMatch(/HttpOnly/i); expect(r1.body.user.email).toBe('erlan@test.kz');
      const h = await res.req('POST', '/houses', { city: 'astana', title: 'Мой дом', ring, roofH: 4, flat: true, panels: 9, hasCoal: true, metrics });
      expect(h.status).toBe(201);
      const noConsent = await res.req('POST', '/leads', { ...leadBody, consent: false }); expect(noConsent.status).toBe(400);
      const l = await res.req('POST', '/leads', { ...leadBody, houseId: h.body.house.id }); expect(l.status).toBe(201); expect(l.body.lead.status).toBe('new');
      await inst.req('POST', '/auth/register', { email: 'm@test.kz', password: 'secret-123', name: 'Монтаж', role: 'installer', city: 'astana', company: 'ТОО' });
      const inbox = await inst.req('GET', '/leads'); expect(inbox.body.leads).toHaveLength(1);
      expect(inbox.body.leads[0].phone).toBe(''); expect(inbox.body.leads[0].contactHidden).toBe(true); // контакты скрыты до «взять»
      const take = await inst.req('PATCH', `/leads/${l.body.lead.id}`, { action: 'take' }); expect(take.status).toBe(200); expect(take.body.lead.phone).toBe('+7 700 111 22 33');
      expect((await inst.req('PATCH', `/leads/${l.body.lead.id}`, { action: 'take' })).status).toBe(409);
      expect((await inst.req('PATCH', `/leads/${l.body.lead.id}`, { action: 'in_work' })).body.lead.status).toBe('in_work');
      const mine = await res.req('GET', '/leads'); expect(mine.body.leads[0].status).toBe('in_work'); expect(mine.body.leads[0].installerName).toBe('Монтаж');
      expect((await res.req('PATCH', `/leads/${l.body.lead.id}`, { action: 'take' })).status).toBe(403);
    });
    it('права по ролям и без входа', async () => {
      const anon = client(app);
      expect((await anon.req('GET', '/houses')).status).toBe(401);
      await seedDemo(db);
      const ak = client(app); const r = await ak.req('POST', '/auth/login', { email: DEMO_USERS[2].email, password: DEMO_USERS[2].password });
      expect(r.status).toBe(200);
      expect((await ak.req('GET', '/leads')).status).toBe(403);
      expect((await ak.req('GET', '/houses')).status).toBe(403);
      const st = await ak.req('GET', '/akimat/stats'); expect(st.status).toBe(200);
      expect(JSON.stringify(st.body)).not.toMatch(/phone|contact|email/);
      const res = client(app); await res.req('POST', '/auth/login', { email: DEMO_USERS[0].email, password: DEMO_USERS[0].password });
      expect((await res.req('GET', '/akimat/stats')).status).toBe(403);
      expect((await res.req('GET', '/installer/profile')).status).toBe(403);
      // регистрация акимата через API запрещена
      expect((await anon.req('POST', '/auth/register', { email: 'x@y.kz', password: '12345678', name: 'x', role: 'akimat' })).status).toBe(400);
    });
    it('rate limit на вход: 6-я неудачная попытка за 15 минут — 429', async () => {
      await seedDemo(db); const c = client(app);
      for (let i = 0; i < 5; i++) expect((await c.req('POST', '/auth/login', { email: 'resident@demo.kz', password: 'wrong' }, '9.9.9.9')).status).toBe(401);
      expect((await c.req('POST', '/auth/login', { email: 'resident@demo.kz', password: DEMO_USERS[0].password }, '9.9.9.9')).status).toBe(429);
      expect((await c.req('POST', '/auth/login', { email: 'resident@demo.kz', password: DEMO_USERS[0].password }, '8.8.8.8')).status).toBe(200);
    });
    it('выход удаляет сессию; чужой дом не виден', async () => {
      const a = client(app), b = client(app);
      await a.req('POST', '/auth/register', { email: 'a@t.kz', password: '12345678', name: 'A', role: 'resident' });
      await b.req('POST', '/auth/register', { email: 'b@t.kz', password: '12345678', name: 'B', role: 'resident' });
      await a.req('POST', '/houses', { city: 'astana', title: 'A', ring, roofH: 4, flat: true, panels: 9, hasCoal: false, metrics });
      expect((await b.req('GET', '/houses')).body.houses).toHaveLength(0);
      await a.req('POST', '/auth/logout'); expect((await a.req('GET', '/auth/me')).body.user).toBeNull();
    });
  });
}
describe('API без БД', () => {
  it('503 → фронтенд уходит в демо-режим', async () => {
    const app = createApp(async () => null);
    expect((await app.request('http://t/api/v1/health')).status).toBe(200);
    expect((await app.request('http://t/api/v1/auth/me')).status).toBe(503);
  });
  it('server/schema.ts совпадает с migrations/*.sql', () => {
    expect(SCHEMA_SQLITE).toBe(fs.readFileSync('migrations/001_init.sqlite.sql', 'utf8'));
    expect(SCHEMA_POSTGRES).toBe(fs.readFileSync('migrations/001_init.postgres.sql', 'utf8'));
  });
});
