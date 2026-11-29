import { describe, expect, it } from 'vitest';
import fs from 'node:fs';

describe('готовность v5.5 к финалу', () => {
  it('использует исправленный MapLibre 6.20+ и локальный worker', () => {
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    const [major, minor] = String(pkg.dependencies['maplibre-gl']).replace(/^\D*/, '').split('.').map(Number);
    expect(major > 6 || (major === 6 && minor >= 20)).toBe(true);
    expect(fs.existsSync('public/vendor/maplibre-gl-worker.mjs')).toBe(true);
  });

  it('не создаёт бесполезный QR для loopback и поддерживает публичный адрес', async () => {
    const mod = await import('../src/share-target').catch(() => null);
    expect(mod).not.toBeNull();
    expect(mod!.shareTarget('https://kun-shatyr.kz/#/map')).toBe('https://kun-shatyr.kz/#/map');
    expect(mod!.shareTarget('http://127.0.0.1:4173/#/map')).toBeNull();
    expect(mod!.shareTarget('http://127.0.0.1:4173/#/map?tab=land', 'https://demo.kz')).toBe('https://demo.kz/#/map?tab=land');
  });

  it('офлайн-навигация возвращает сохранённый index.html', () => {
    const sw = fs.readFileSync('public/sw.js', 'utf8');
    expect(sw).toContain("req.mode === 'navigate'");
    expect(sw).toContain("caches.match('/index.html')");
  });

  it('QR использует нативный доступный dialog с клавиатурным закрытием', () => {
    const main = fs.readFileSync('src/main.ts', 'utf8');
    expect(main).toContain('<dialog');
    expect(main).toContain('.showModal()');
    expect(main).not.toContain('role="dialog"');
  });

  it('не гарантирует бизнесу подключение без КТП', () => {
    const model = fs.readFileSync('src/land/model.ts', 'utf8');
    const ui = fs.readFileSync('src/land/ui.ts', 'utf8');
    const tools = fs.readFileSync('src/assistant/tools.ts', 'utf8');
    expect(model + ui + tools).not.toMatch(/без строительства КТП|без КТП/i);
    expect(ui).toContain('ТУ РЭК');
  });
});
