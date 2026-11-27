// Общая логика ИИ-объяснения (используется Vercel-функцией и dev-сервером Vite).
export async function explainHandler(body: any, env: Record<string, string | undefined>): Promise<{ status: number; json: any }> {
  const f = body?.facts; const lang = body?.lang === 'kk' ? 'казахском' : 'русском';
  if (!f) return { status: 400, json: { error: 'no facts' } };
  const prompt = body?.kind === 'layout'
    ? `Ты — инженер по солнечным станциям. На ${lang} языке, до 90 слов, объясни хозяину частного дома, почему оптимизатор поставил панели именно так. Используй ТОЛЬКО эти цифры, новых не придумывай, не обещай больше. Если тень съедает заметную долю — скажи, что это приближённая оценка. Данные оптимизатора: ${JSON.stringify(f)}`
    : `Ты — советник по энергосбережению частного дома в Казахстане. Объясни хозяину на ${lang} языке простыми словами (до 120 слов), без новых цифр — только эти факты: ${JSON.stringify(f)}. Отметь, что цена станции — оценка. В конце дай план по шагам из поля plan.`;
  try {
    if (env.OLLAMA_API_KEY) {
      const host = (env.OLLAMA_HOST || 'https://ollama.com').replace(/\/$/, '');
      const r = await fetch(`${host}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${env.OLLAMA_API_KEY}` }, body: JSON.stringify({ model: env.OLLAMA_MODEL || 'gpt-oss:120b', stream: false, messages: [{ role: 'user', content: prompt }] }) });
      const j: any = await r.json().catch(() => ({})); const text = String(j?.message?.content ?? '').trim();
      return { status: text ? 200 : 502, json: { text, provider: 'ollama' } };
    }
    if (env.GEMINI_API_KEY) {
      const model = env.GEMINI_MODEL || 'gemini-2.5-flash';
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }) });
      const j: any = await r.json();
      const text = j?.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join('') || '';
      return { status: text ? 200 : 502, json: { text, provider: 'gemini' } };
    }
    if (env.GROQ_API_KEY) {
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${env.GROQ_API_KEY}` }, body: JSON.stringify({ model: env.GROQ_MODEL || 'llama-3.3-70b-versatile', messages: [{ role: 'user', content: prompt }] }) });
      const j: any = await r.json();
      const text = j?.choices?.[0]?.message?.content || '';
      return { status: text ? 200 : 502, json: { text, provider: 'groq' } };
    }
  } catch (e) { return { status: 502, json: { error: String(e) } }; }
  return { status: 501, json: { error: 'no key configured' } };
}
