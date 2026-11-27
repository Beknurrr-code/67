// Общая логика ИИ-разбора цифр (используется Vercel-функцией и dev-сервером Vite).
export async function explainHandler(body: any, env: Record<string, string | undefined>): Promise<{ status: number; json: any }> {
  const f = body?.facts; const lang = body?.lang === 'kk' ? 'казахском' : 'русском';
  if (!f) return { status: 400, json: { error: 'no facts' } };
  const antiSlop = 'Пиши живо и конкретно, как практикующий инженер из Казахстана: без канцелярита и штампов («важно отметить», «безусловно», «в современном мире», «таким образом», «отличный выбор»), без пустого вступления и без дежурного вывода в конце.';
  const prompt = body?.kind === 'layout'
    ? `Ты — инженер-проектировщик СЭС. На ${lang} языке, до 85 слов, объясни хозяину дома, почему алгоритмом выбраны именно эти места на скате. ${antiSlop} Опирайся ТОЛЬКО на числа из JSON, новых не выдумывай. Если затенение заметное — предупреди, что расчёт геометрический и приближённый. Данные: ${JSON.stringify(f)}`
    : `Ты — инженер по энергоэффективности частных домов в Казахстане. Разбери расчёт для хозяина на ${lang} языке (до 115 слов), используя ТОЛЬКО числа из JSON: ${JSON.stringify(f)}. ${antiSlop} Уточни, что стоимость станции — рыночная оценка до замера щитка и стропил, и перечисли шаги из поля plan.`;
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
