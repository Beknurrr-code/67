// Тестовые учётные записи трёх ролей для локальной проверки. Пароли указаны в README (раздел «Демо-аккаунты»), а не в интерфейсе.
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import type { Db } from './db.js';

export const DEMO_USERS = [
  { email: 'resident@demo.kz', password: 'demo-resident-2026', role: 'resident', name: 'Ерлан Садыков (тест)', city: 'astana' },
  { email: 'installer@demo.kz', password: 'demo-installer-2026', role: 'installer', name: 'ТОО «Сункар Солар» (тест)', city: 'astana' },
  { email: 'akimat@demo.kz', password: 'demo-akimat-2026', role: 'akimat', name: 'Управление энергетики (тест)', city: 'astana' },
] as const;

export async function seedDemo(db: Db, force = false) {
  const n = Number((await db.all<{ n: number }>('SELECT COUNT(*) AS n FROM users'))[0]?.n ?? 0);
  if (n > 0 && !force) return false;
  const t = new Date().toISOString();
  for (const u of DEMO_USERS) {
    if ((await db.all('SELECT id FROM users WHERE email = ?', [u.email])).length) continue;
    const id = randomUUID();
    await db.run('INSERT INTO users (id, email, pass_hash, role, name, city, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [id, u.email, await bcrypt.hash(u.password, 10), u.role, u.name, u.city, t]);
    if (u.role === 'installer') {
      await db.run(
        'INSERT INTO installers (user_id, company, cities, districts, phone, about) VALUES (?, ?, ?, ?, ?, ?)',
        [
          id,
          'ТОО «Сункар Солар» (ДЕМО)',
          JSON.stringify(['astana', 'karaganda']),
          JSON.stringify(['kenesary', 'prigorodny', 'sortirovka']),
          '+7 (7172) 00-00-00 (тест)',
          'Тестовый профиль бригады: сетевые и гибридные СЭС 3–30 кВт, крепёж на металлочерепицу и профлист.',
        ],
      );
    }
  }
  return true;
}
