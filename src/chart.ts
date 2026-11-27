import { fmt } from './ui';
export const MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
/** SVG-гистограмма выработки по месяцам (PVGIS E_m × кВт) и линия потребления. */
export function monthlySvg(kwp: number, em: number[], use: number, w = 320, h = 130): string {
  const vals = em.map((m) => m * kwp); const mx = Math.max(use * 1.15, ...vals) || 1;
  const bw = (w - 30) / 12; const y = (v: number) => h - 18 - (v / mx) * (h - 30);
  const bars = vals.map((v, i) => `<rect x="${24 + i * bw + 2}" y="${y(v).toFixed(1)}" width="${(bw - 4).toFixed(1)}" height="${(h - 18 - y(v)).toFixed(1)}" rx="3" class="bar ${v >= use ? 'ok' : ''}"><title>${MONTHS[i]}: ${fmt(v)} кВт·ч</title></rect><text x="${24 + i * bw + bw / 2}" y="${h - 4}" class="lbl">${MONTHS[i][0].toUpperCase()}</text>`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" class="chart" role="img" aria-label="Выработка по месяцам"><line x1="24" x2="${w - 4}" y1="${y(use)}" y2="${y(use)}" class="use"/><text x="2" y="${y(use) + 4}" class="lbl">${fmt(use)}</text>${bars}</svg>`;
}
