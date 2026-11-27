import { ic, esc, fmt } from '../ui';
import { fmtYears } from '../calc';
import { PITCH_DEG, slopeArea } from '../config';
import { monthlySvg } from '../chart';
import type { ReportData } from '../mapapp';
import { openAssistant } from '../assistant/chat';
import { shanyrak } from '../brand';
import { figure } from '../media';

/** Печатный отчёт по дому: «Скачать PDF» = печать браузера в PDF (без сервера). */
export function report(): string {
  let d: ReportData | null = null;
  try { d = JSON.parse(sessionStorage.getItem('ks-report') || 'null'); } catch { d = null; }
  if (!d) return `<section class="sec"><div class="wrap empty">${ic('file-text')}<h2>Отчёт ещё не создан</h2><p class="muted">Выберите дом на карте и нажмите «Отчёт / PDF».</p><a class="btn pri" href="#/map">${ic('map-pin')} Открыть карту</a></div></section>`;
  const s = d.s; const date = new Date(d.at).toLocaleString('ru-RU', { timeZone: 'Asia/Almaty' });
  return `
<section class="report"><div class="wrap">
  <div class="rp-actions noprint">
    <a class="btn" href="#/map">${ic('arrow-left')} К карте</a>
    <button class="btn pri" id="printBtn">${ic('printer')} Скачать PDF / распечатать</button>
    ${d.asst ? `<button class="btn" id="asstRp">${ic('message-circle')} Спросить ассистента</button>` : ''}
    ${d.share ? `<button class="btn" id="copyShare" data-url="${esc(d.share)}">${ic('link')} Скопировать ссылку</button>` : ''}
  </div>
  <header class="rp-head">
    <div><div class="logo-line">${shanyrak(26)} <b>Күн-шатыр</b><span>отчёт по дому</span></div>
    <h1>${esc(d.city)}, ${d.c[1].toFixed(5)}, ${d.c[0].toFixed(5)}</h1>
    <p class="muted small">Сформировано ${date} (UTC+5). Выработка: ${esc(d.source)}. Цифры с пометкой «оценка» — допущения.</p></div>
  </header>
  <div class="rp-grid">
    ${d.img ? `<img class="rp-img" src="${d.img}" alt="3D-вид крыши с панелями">` : ''}
    <div class="kpis rp-kpis">
      <div class="kpi hl"><small>Экономия в год</small><b>${fmt(s.savingsYear)} <i>₸</i></b></div>
      <div class="kpi"><small>Выработка</small><b>${fmt(s.kwhYear)} <i>кВт·ч/год</i></b></div>
      <div class="kpi"><small>Окупаемость</small><b>${fmtYears(s.paybackYears)}</b></div>
      <div class="kpi"><small>Минус CO₂</small><b>${fmt(s.co2Tons, 1)} <i>т/год</i></b></div>
    </div>
  </div>
  <div class="grid2 rp-two">
    <div class="card"><h3>Станция</h3>
      <div class="row"><span>Площадь дома в плане (контур)</span><b>${fmt(d.area)} м²</b></div>
      ${d.flat === false ? `<div class="row"><span>Площадь скатов <span class="badge warn">оценка, уклон ${PITCH_DEG}°</span></span><b>≈${fmt(slopeArea(d.area))} м²</b></div>` : '<div class="row"><span>Тип крыши</span><b>плоская (площадь = в плане), стойки 30°</b></div>'}
      <div class="row"><span>Панели</span><b>${s.panels} шт · ${fmt(s.kwp, 2)} кВт</b></div>
      <div class="row"><span>Раскладка</span><b>${d.layout === 'long-side' ? 'вдоль длинной стороны' : 'сетка на юг'}, азимут ${d.aspect}° от юга</b></div>
      <div class="row"><span>Стоимость <span class="badge warn">оценка</span></span><b>${fmt(s.cost)} ₸</b></div>
      <div class="row"><span>Своё / в сеть</span><b>${fmt(s.selfUsedKwh)} / ${fmt(s.surplusKwh)} кВт·ч</b></div>
      <div class="row"><span>Покрытие потребления</span><b>${fmt(s.coverage * 100)}%</b></div>
      <div class="row"><span>Тариф</span><b>${d.tariff} ₸/кВт·ч</b></div></div>
    <div class="card"><h3>По месяцам</h3>${monthlySvg(s.kwp, d.em, d.use, 360, 150)}<p class="xs muted">${esc(d.note)}</p></div>
  </div>
  <div class="grid2 rp-two">
    <div class="card"><h3>План для дома</h3><ol class="plan">${d.plan.map((x) => `<li>${x}</li>`).join('')}</ol></div>
    <div class="card"><h3>Другие меры <span class="badge warn">оценка</span></h3>
      ${d.hasCoal ? `<div class="row"><span>Утепление</span><b>${fmt(d.ins.saveTg)} ₸/год, −${fmt(d.ins.coalTonsAvoided, 1)} т угля</b></div>
      <div class="row"><span>Тепловой насос vs уголь</span><b>${d.hp.saveTg >= 0 ? 'экономия' : 'дороже на'} ${fmt(Math.abs(d.hp.saveTg))} ₸/год, без дыма</b></div>` : ''}
      <div class="row"><span>Дождевая вода</span><b>${fmt(d.rain, 1)} м³/год</b></div></div>
  </div>
  <div class="card"><h3>Допущения и источники</h3><table class="rp-tab"><tbody>${d.assumptions.map((a) => `<tr><td>${esc(a.label)}${a.est ? ' <span class="badge warn">оценка</span>' : ''}</td><td><b>${a.value}</b> ${esc(a.unit)}</td><td class="muted">${esc(a.src)}</td></tr>`).join('')}</tbody></table></div>
  <p class="xs muted" style="margin-top:12px">Данные: PVGIS © European Commission JRC; контуры — Microsoft Global ML Building Footprints (ODbL); карта © OpenStreetMap contributors, OpenFreeMap. Это предварительный расчёт, не коммерческое предложение.</p>
</div></section>`;
}

export function reportEvents(e: Event) {
  const b = (e.target as HTMLElement).closest('button'); if (!b) return;
  if (b.id === 'printBtn') window.print();
  if (b.id === 'asstRp') {
    const d: ReportData | null = JSON.parse(sessionStorage.getItem('ks-report') || 'null');
    if (d?.asst) openAssistant(document.body, { getCtx: () => d.asst! });
  }
  if (b.id === 'copyShare') navigator.clipboard?.writeText(b.dataset.url || '').catch(() => {});
}

export function notFound(): string {
  return `<section class="sec"><div class="wrap empty">${figure('empty-404', { ratio: '4/3', cls: 'empty-fig', sizes: '420px' })}<div class="big404">404</div><h2>Такой страницы нет</h2><p class="muted">Возможно, ссылка устарела. Начните с карты или главной.</p>
  <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap"><a class="btn pri" href="#/map">${ic('map-pin')} Карта</a><a class="btn" href="#/">${ic('house')} Главная</a></div></div></section>`;
}
