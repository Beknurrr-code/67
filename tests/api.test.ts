import { describe, it, expect, vi, afterEach } from 'vitest';
import { GET } from '../api/pvgis';
import { POST } from '../api/explain';

afterEach(() => vi.unstubAllGlobals());
describe('Vercel-функции (формат GET/POST(Request) → Response)', () => {
  it('pvgis: пропускает только разрешённые параметры и отдаёт JSON', async () => {
    const f = vi.fn(async (_u: string) => new Response('{"ok":1}', { status: 200 }));
    vi.stubGlobal('fetch', f);
    const r = await GET(new Request('http://x/api/pvgis?lat=51.1&lon=71.4&angle=30&aspect=0&peakpower=1&loss=14&evil=1'));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: 1 });
    const url = String(f.mock.calls[0][0]);
    expect(url).toContain('re.jrc.ec.europa.eu/api/v5_2/PVcalc');
    expect(url).toContain('aspect=0'); expect(url).not.toContain('evil');
  });
  it('explain: без ключей — 501, клиент показывает шаблон «без ИИ»', async () => {
    const old = { o: process.env.OLLAMA_API_KEY, g: process.env.GEMINI_API_KEY, q: process.env.GROQ_API_KEY };
    delete process.env.OLLAMA_API_KEY; delete process.env.GEMINI_API_KEY; delete process.env.GROQ_API_KEY;
    try {
      const r = await POST(new Request('http://x/api/explain', { method: 'POST', body: JSON.stringify({ facts: { city: 'Астана', roofM2: 150, kwp: 5, kwh: 6400, savings: 200000, payback: 9.4, co2: 5.2, hasCoal: true, plan: ['a'] }, lang: 'ru' }) }));
      const j: any = await r.json();
      expect(r.status).toBe(501);
      expect(j).toBeTruthy();
    } finally {
      if (old.o) process.env.OLLAMA_API_KEY = old.o;
      if (old.g) process.env.GEMINI_API_KEY = old.g;
      if (old.q) process.env.GROQ_API_KEY = old.q;
    }
  });
});
