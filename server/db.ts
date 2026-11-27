// Слой БД: один интерфейс, три драйвера.
//  • libSQL: локальный файл SQLite (по умолчанию для `npm run dev`) или облачный Turso (libsql://…)
//  • postgres: Supabase / любой Postgres (postgres://…)
//  • pglite: Postgres в памяти — только для тестов (проверяем, что SQL совместим с Postgres)
import { SCHEMA_SQLITE, SCHEMA_POSTGRES } from './schema.js';

export interface Db {
  kind: 'sqlite-file' | 'turso' | 'postgres' | 'pglite' | 'sqlite-memory';
  all<T = any>(sql: string, args?: unknown[]): Promise<T[]>;
  run(sql: string, args?: unknown[]): Promise<void>;
  exec(sql: string): Promise<void>;
  close?(): Promise<void>;
}

const toPg = (sql: string) => { let i = 0; return sql.replace(/\?/g, () => `$${++i}`); };

export async function libsqlDb(url: string, authToken?: string): Promise<Db> {
  const { createClient } = await import('@libsql/client');
  const c = createClient({ url, authToken });
  const kind: Db['kind'] = url === ':memory:' ? 'sqlite-memory' : url.startsWith('file:') ? 'sqlite-file' : 'turso';
  return {
    kind,
    all: async (sql, args = []) => (await c.execute({ sql, args: args as any })).rows.map((r) => ({ ...r })) as any,
    run: async (sql, args = []) => { await c.execute({ sql, args: args as any }); },
    exec: async (sql) => { await c.executeMultiple(sql); },
    close: async () => c.close(),
  };
}

export async function postgresDb(url: string): Promise<Db> {
  const { default: postgres } = await import('postgres');
  const sql = postgres(url, { max: 3, idle_timeout: 20, prepare: false }); // prepare:false — совместимо с пулером Supabase
  return {
    kind: 'postgres',
    all: async (q, args = []) => [...(await sql.unsafe(toPg(q), args as any[]))] as any,
    run: async (q, args = []) => { await sql.unsafe(toPg(q), args as any[]); },
    exec: async (q) => { await sql.unsafe(q); },
    close: async () => sql.end(),
  };
}

export async function pgliteDb(): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  const pg = new PGlite();
  return {
    kind: 'pglite',
    all: async (q, args = []) => (await pg.query(toPg(q), args as any[])).rows as any,
    run: async (q, args = []) => { await pg.query(toPg(q), args as any[]); },
    exec: async (q) => { await pg.exec(q); },
    close: async () => pg.close(),
  };
}

export async function migrate(db: Db) {
  await db.exec(db.kind === 'postgres' || db.kind === 'pglite' ? SCHEMA_POSTGRES : SCHEMA_SQLITE);
}

/** БД из переменных окружения. null — БД нет (статический деплой): API отвечает 503, фронтенд уходит в демо-режим. */
export async function dbFromEnv(env: Record<string, string | undefined> = process.env): Promise<Db | null> {
  const url = env.DATABASE_URL || env.TURSO_DATABASE_URL;
  const token = env.DATABASE_AUTH_TOKEN || env.TURSO_AUTH_TOKEN;
  if (url?.startsWith('postgres://') || url?.startsWith('postgresql://')) return postgresDb(url);
  if (url) return libsqlDb(url, token);
  if (env.VERCEL) return null; // на Vercel нет постоянного диска — без облачной БД работаем в демо-режиме
  const fs = await import('node:fs');
  fs.mkdirSync('data', { recursive: true });
  return libsqlDb('file:data/kun-shatyr.db');
}
