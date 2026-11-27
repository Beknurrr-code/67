// Точка сборки API: БД из env → миграция → демо-данные (локально или SEED_DEMO=1).
import { createApp } from './app.js';
import { dbFromEnv, migrate, type Db } from './db.js';
import { seedDemo } from './seed.js';
import { providerFromEnv } from './assistant.js';

export function buildApp(env: Record<string, string | undefined> = process.env) {
  return createApp(async () => {
    let db: Db | null = null;
    try { db = await dbFromEnv(env); } catch (e) { console.error('[api] БД недоступна:', e); return null; }
    if (!db) return null;
    await migrate(db);
    if (db.kind === 'sqlite-file' || env.SEED_DEMO === '1') await seedDemo(db);
    return db;
  }, { ai: () => providerFromEnv(env) });
}
