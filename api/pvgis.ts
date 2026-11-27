// Vercel Function: GET /api/pvgis?... — прокси к PVGIS (у PVGIS нет CORS). Пропускает только безопасные параметры.
const ALLOWED = ['lat', 'lon', 'peakpower', 'loss', 'angle', 'aspect', 'outputformat'];
export async function GET(request: Request): Promise<Response> {
  const u = new URL(request.url);
  const q = new URLSearchParams();
  for (const k of ALLOWED) { const v = u.searchParams.get(k); if (v != null) q.set(k, v); }
  q.set('outputformat', 'json');
  const r = await fetch(`https://re.jrc.ec.europa.eu/api/v5_2/PVcalc?${q}`);
  return new Response(await r.text(), { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 's-maxage=86400' } });
}
