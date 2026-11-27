// ИИ-объяснение: серверная функция /api/explain (ключ GEMINI_API_KEY или GROQ_API_KEY в env Vercel).
// Без ключа — шаблонный текст, явно помеченный «шаблон, без ИИ».
export interface ExplainFacts { city: string; roofM2: number; kwp: number; kwh: number; savings: number; payback: number; co2: number; hasCoal: boolean; plan: string[] }

export async function explain(f: ExplainFacts, lang: 'ru' | 'kk'): Promise<{ text: string; mode: 'ai' | 'template' }> {
  try {
    const r = await fetch('/api/explain', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ facts: f, lang }) });
    if (r.ok) { const j = await r.json(); if (j.text) return { text: j.text, mode: 'ai' }; }
  } catch { /* нет функции — шаблон */ }
  return { text: template(f), mode: 'template' };
}

export function template(f: ExplainFacts): string {
  const n = (x: number) => Math.round(x).toLocaleString('ru-RU');
  const lines = [
    `У вашей крыши около ${n(f.roofM2)} м². На неё помещается станция примерно ${f.kwp.toFixed(1)} кВт.`,
    `В ${f.city} она даст около ${n(f.kwh)} кВт·ч в год — это расчёт PVGIS (спутниковые данные о солнце для вашей точки).`,
    `По текущему тарифу это ≈ ${n(f.savings)} ₸ в год. Станция окупится примерно за ${isFinite(f.payback) ? f.payback.toFixed(1) : '—'} лет (цена станции — оценка, точная только по смете).`,
    `Для природы: минус ≈ ${f.co2.toFixed(1)} т CO₂ в год.`,
  ];
  if (f.hasCoal) lines.push('Но главное для дома на угле — тепло: сначала утепление, затем газ (если труба на улице) или тепловой насос. Так вы уберёте дым во дворе, от которого страдает весь район.');
  lines.push('Порядок действий:', ...f.plan.map((s, i) => `${i + 1}. ${s}`));
  return lines.join('\n');
}
