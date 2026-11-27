// Vercel Function: POST /api/explain. Ключи берутся из env проекта Vercel (GEMINI_API_KEY или GROQ_API_KEY).
import { explainHandler } from './_explain.js';
export async function POST(request: Request): Promise<Response> {
  const body = await request.json().catch(() => null);
  const r = await explainHandler(body, process.env as any);
  return Response.json(r.json, { status: r.status });
}
