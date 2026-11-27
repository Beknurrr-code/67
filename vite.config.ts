import { defineConfig, loadEnv } from 'vite';
import { explainHandler } from './api/_explain.js';
import { getRequestListener } from '@hono/node-server';

const pvgisProxy = { '/api/pvgis': { target: 'https://re.jrc.ec.europa.eu', changeOrigin: true, rewrite: (p: string) => p.replace(/^\/api\/pvgis/, '/api/v5_2/PVcalc') } };

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  for (const [k, v] of Object.entries(env)) if (process.env[k] == null) process.env[k] = v; // ключи и DATABASE_URL — только серверу
  // REST API (/api/v1/*) и ИИ-помощник работают прямо внутри `npm run dev` / `npm run preview` — без отдельного сервера и аккаунтов
  let listener: any = null;
  const apiMw = async (req: any, res: any, next: any) => {
    if (!req.url?.startsWith('/api/v1/')) return next();
    if (!listener) { const { buildApp } = await import('./server/index.js'); listener = getRequestListener(buildApp(process.env).fetch); }
    return listener(req, res);
  };
  const api = { name: 'api-v1', configureServer(s: any) { s.middlewares.use(apiMw); }, configurePreviewServer(s: any) { s.middlewares.use(apiMw); } };
  const explainMw = {
    name: 'explain-dev',
    configureServer(s: any) { s.middlewares.use('/api/explain', mw); },
    configurePreviewServer(s: any) { s.middlewares.use('/api/explain', mw); },
  };
  async function mw(req: any, res: any) {
    let b = ''; req.on('data', (c: any) => (b += c)); await new Promise((r) => req.on('end', r));
    const out = await explainHandler(JSON.parse(b || '{}'), env);
    res.statusCode = out.status; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(out.json));
  }
  return {
    plugins: [api, explainMw],
    server: { host: true, port: 5173, proxy: pvgisProxy },
    preview: { host: true, port: 4173, proxy: pvgisProxy },
    test: { include: ['tests/**/*.test.ts'] },
  } as any;
});
