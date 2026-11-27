// v4: визуальный выбор города и района — карточки с потенциалом (src/districts-index.json, тот же расчёт, что у экрана акимата).
import idx from '../districts-index.json';
import { CITIES, CITY_IDS, DISTRICTS, type CityId } from '../config';
import { ic, fmt, esc } from '../ui';
import { app } from '../app';

type Stat = { total: number; n: number; mw: number; gwh: number; co2: number; kb: number };
const S = idx as Record<string, Stat>;
const maxMw = Math.max(...Object.values(S).map((x) => x.mw));
export const districtStat = (c: CityId, id: string): Stat | undefined => S[`${c}/${id}`];

/** Карточка района: на лендинге — ссылка на карту, на карте — кнопка (data-pick). */
export function districtCard(c: CityId, id: string, link: boolean, current = false): string {
  const d = DISTRICTS[c].find((x) => x.id === id)!; const s = S[`${c}/${id}`];
  const body = `<div class="dc-top"><span>${ic('map-pin')} ${app.lang === 'kk' ? CITIES[c].nameKk : CITIES[c].name}</span>${d.note ? `<span class="badge">${esc(d.note)}</span>` : ''}${current ? `<span class="badge ok">${app.lang === 'kk' ? 'осында' : 'вы здесь'}</span>` : ''}</div>
    <b class="dc-name">${esc(d.name)}</b>
    ${s ? `<div class="dc-nums"><div><b>${fmt(s.n)}</b><small>${app.lang === 'kk' ? 'үй' : 'домов'}</small></div><div><b>${fmt(s.mw, 1)}</b><small>МВт</small></div><div><b>${fmt(s.gwh, 1)}</b><small>ГВт·ч/${app.lang === 'kk' ? 'жыл' : 'год'}</small></div></div>
    <div class="dc-bar" title="Потенциал относительно самого большого района"><i style="width:${Math.max(4, (s.mw / maxMw) * 100).toFixed(0)}%"></i></div>` : ''}`;
  return link ? `<a class="dcard" href="#/map?city=${c}&district=${id}">${body}</a>` : `<button class="dcard${current ? ' cur' : ''}" data-pick="${c}/${id}">${body}</button>`;
}
export function pickerFoot(): string {
  return `<p class="xs muted">Контуры Microsoft 40–300 м² в районе × 50% площади под панели × PVGIS (30°, юг) — <b>оценка потенциала</b>, не обследование крыш. Районы частного сектора выбраны по карте и медианной площади контуров (60–135 м²).</p>`;
}
/** Все города и районы (для лендинга). */
export function cityPicker(): string {
  const kk = app.lang === 'kk', nm = (c: CityId) => (kk ? CITIES[c].nameKk : CITIES[c].name);
  const multi = CITY_IDS.filter((c) => DISTRICTS[c].length > 1), single = CITY_IDS.filter((c) => DISTRICTS[c].length === 1);
  const block = (title: string, cards: string) => `<div class="pk-city"><h3>${title}</h3><div class="pk-grid">${cards}</div></div>`;
  return `<div class="picker">${multi.map((c) => block(`${nm(c)} <small class="muted">${DISTRICTS[c].length} ${kk ? 'аудан' : 'района'}</small>`, DISTRICTS[c].map((d) => districtCard(c, d.id, true)).join(''))).join('')}${
    single.length ? block(`${kk ? 'Жаңа қалалар' : 'Новые города'} <small class="muted">${kk ? 'әрқайсысында бір аудан' : 'по одному району'}</small>`, single.map((c) => districtCard(c, DISTRICTS[c][0].id, true)).join('')) : ''}</div>`;
}
/** Компактный список для панели карты: районы текущего города + чипы других городов. */
export function mapPicker(city: CityId, currentId: string): string {
  return `<div class="pk-grid one">${DISTRICTS[city].map((d) => districtCard(city, d.id, false, d.id === currentId)).join('')}</div>
    <div class="hd xs muted" style="margin:10px 0 6px">${app.lang === 'kk' ? 'Басқа қалалар' : 'Другие города'}</div>
    <div class="chips">${CITY_IDS.filter((c) => c !== city).map((c) => `<button class="chip" data-pick="${c}/${DISTRICTS[c][0].id}">${ic('map-pin')} ${CITIES[c].name}</button>`).join('')}</div>`;
}
