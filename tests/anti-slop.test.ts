import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import media from '../src/media.json';
import { DISTRICTS } from '../src/config';
import { DEMO_USERS } from '../server/seed';

describe('v5.4: отсутствие ИИ-слопа, нейросетевых иллюстраций и нестыковок', () => {
  it('в манифесте media.json нет ни одной сгенерированной ИИ-иллюстрации или старого скриншота', () => {
    const entries = Object.entries(media as Record<string, any>);
    expect(entries.length).toBeGreaterThanOrEqual(8);
    for (const [key, item] of entries) {
      expect(item.kind, `ключ ${key}`).toBe('photo');
      expect(String(item.credit || '')).not.toMatch(/сгенерирована ИИ/i);
      expect(String(item.alt || '')).not.toMatch(/Копия `/i);
      expect(key).not.toMatch(/^(hero-winter|step-|role-|empty-|app-)/);
    }
  });

  it('в UI-компонентах нет шаблонной иконки sparkles и штампованных слоганов', () => {
    const uiFiles = [
      'src/pages/landing.ts',
      'src/pages/shop.ts',
      'src/pages/help.ts',
      'src/pages/cabinet.ts',
      'src/pages/report.ts',
      'src/mapapp.ts',
      'src/assistant/chat.ts',
    ];
    for (const rel of uiFiles) {
      const txt = fs.readFileSync(path.resolve(rel), 'utf-8');
      expect(txt, rel).not.toContain("ic('sparkles')");
      expect(txt, rel).not.toMatch(/Один клик хозяина — польза для троих/i);
      expect(txt, rel).not.toMatch(/за 30 секунд/i);
      expect(txt, rel).not.toMatch(/чёрном ящике/i);
      expect(txt, rel).not.toMatch(/hero-3d\.webp|akimat\.webp/);
    }
  });

  it('справка (#/help) содержит ручную арифметическую проверку эталонного дома №582', () => {
    const helpTxt = fs.readFileSync(path.resolve('src/pages/help.ts'), 'utf-8');
    expect(helpTxt).toContain('200 422');
    expect(helpTxt).toContain('6 426');
    expect(helpTxt).toContain('9,4');
    expect(helpTxt).toContain('НЕ CFD');
    expect(helpTxt).toContain('LCOE');
  });

  it('тестовый сид монтажника ссылается только на реально существующие ID районов из DISTRICTS', () => {
    expect(DEMO_USERS.map((u) => u.role)).toEqual(['resident', 'installer', 'akimat']);
    const seedTxt = fs.readFileSync(path.resolve('server/seed.ts'), 'utf-8');
    expect(seedTxt).not.toContain('oktyabrsky');
    const allIds = new Set(Object.values(DISTRICTS).flat().map((d) => d.id));
    for (const id of ['kenesary', 'prigorodny', 'sortirovka']) {
      expect(allIds.has(id)).toBe(true);
    }
  });
});
