import { ic, esc, fmt } from '../ui';
import { fmtYears } from '../calc';
import { PITCH_DEG, slopeArea, type A } from '../config';
import { monthlySvg } from '../chart';
import type { ReportData } from '../mapapp';
import { openAssistant } from '../assistant/chat';
import { shanyrak } from '../brand';
import { figure } from '../media';
import { qrSvg } from '../qr';
import { batteryCalc, lifetime25y, ecoEquivalents } from '../estimates';

/** Печатный отчёт по дому: «Скачать PDF» = печать браузера в PDF (без сервера) + векторный QR-код ссылки. */
export function report(): string {
  let d: (ReportData & { kitNote?: string; windNote?: string }) | null = null;
  try { d = JSON.parse(sessionStorage.getItem('ks-report') || 'null'); } catch { d = null; }
  if (!d) return `<section class="sec"><div class="wrap empty">${ic('file-text')}<h2>Отчёт ещё не создан</h2><p class="muted">Выберите дом на карте и нажмите «Отчёт / PDF».</p><a class="btn pri" href="#/map">${ic('map-pin')} Открыть карту</a></div></section>`;
  const s = d.s; const date = new Date(d.at).toLocaleString('ru-RU', { timeZone: 'Asia/Almaty' });
  const aMap: A = d.asst?.a ?? { tariff: d.tariff, buyback: d.tariff, monthlyUse: Math.round(d.use / 12) || 300, gridCo2: 0.805, pricePerKw: 380000 };
  const l25 = lifetime25y(s, aMap);
  const bat = batteryCalc(s, aMap);
  const eq = ecoEquivalents(s.co2Tons, d.hasCoal ? d.ins.coalTonsAvoided : 0);
  const qr = d.share ? qrSvg(d.share, 96) : '';
  return `
<section class="report"><div class="wrap">
  <div class="rp-actions noprint">
    <a class="btn" href="#/map">${ic('arrow-left')} К карте</a>
    <button class="btn pri" id="printBtn">${ic('printer')} Скачать PDF / распечатать</button>
    ${d.asst ? `<button class="btn" id="asstRp">${ic('message-circle')} Спросить ассистента</button>` : ''}
    ${d.share ? `<button class="btn" id="copyShare" data-url="${esc(d.share)}">${ic('link')} Скопировать ссылку</button>` : ''}
    <a class="btn" href="#/shop">${ic('shopping-bag')} Каталог оборудования</a>
  </div>
  <header class="rp-head rp-head-qr">
    <div><div class="logo-line">${shanyrak(26)} <b>Күн-шатыр</b><span>отчёт по дому</span></div>
    <h1>${esc(d.city)}, ${d.c[1].toFixed(5)}, ${d.c[0].toFixed(5)}</h1>
    <p class="muted small">Сформировано ${date} (UTC+5). Выработка: ${esc(d.source)}. Цифры с пометкой «оценка» — допущения.</p></div>
    ${qr ? `<div class="rp-qr">${qr}<small>Наведите камеру:<br>откроется этот дом в 3D</small></div>` : ''}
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
    <div class="card"><h3>Экономика 25 лет и резерв <span class="badge warn">оценка</span></h3>
      <div class="row"><span>Себестоимость своего кВт·ч (LCOE)</span><b>${fmt(l25.lcoeTg, 1)} ₸/кВт·ч</b></div>
      <div class="row"><span>Выработка за 25 лет (−0,5%/год)</span><b>${fmt(l25.totalKwh25)} кВт·ч</b></div>
      <div class="row"><span>Чистая выгода (без роста тарифа)</span><b>+${fmt(l25.netProfitFlatTg)} ₸</b></div>
      <div class="row"><span>С ростом тарифа 6%/год</span><b>+${fmt(l25.netProfitIndexedTg)} ₸</b></div>
      <div class="row"><span>Опция АКБ LiFePO₄ (${bat.capKwh} кВт·ч)</span><b>≈${fmt(bat.backupHours, 1)} ч резерва · +${fmt(bat.costTg)} ₸</b></div>
      ${d.windNote ? `<div class="row"><span>Оценка ветряка (не CFD)</span><b>${esc(d.windNote)}</b></div>` : ''}
    </div>
    <div class="card"><h3>Экологический вклад <span class="badge warn">оценка</span></h3>
      <div class="row"><span>Эквивалент несожжённого угля</span><b>≈${fmt(eq.coalTonsEq, 1)} т (${eq.coalBags50kg} мешков)</b></div>
      <div class="row"><span>Поглощение взрослых деревьев</span><b>≈${fmt(eq.treesYear)} дер./год</b></div>
      <div class="row"><span>Пробег бензинового авто</span><b>≈${fmt(eq.carKm)} км/год</b></div>
      ${d.hasCoal ? `<div class="row"><span>Меньше зимней сажи PM2.5 (с утеплением)</span><b>−${fmt(eq.pm25KgAvoided, 1)} кг/зиму</b></div>` : ''}
      <div class="row"><span>Суммарно за 25 лет</span><b>−${fmt(l25.co2Total25Tons, 1)} т CO₂</b></div>
    </div>
  </div>
  <div class="grid2 rp-two">
    <div class="card"><h3>План для дома</h3><ol class="plan">${d.plan.map((x) => `<li>${x}</li>`).join('')}</ol>
      ${d.kitNote ? `<p class="xs muted" style="margin-top:8px;border-top:1px solid var(--line);padding-top:8px"><b>${esc(d.kitNote)}</b></p>` : ''}
    </div>
    <div class="card"><h3>Другие меры <span class="badge warn">оценка</span></h3>
      ${d.hasCoal ? `<div class="row"><span>Утепление</span><b>${fmt(d.ins.saveTg)} ₸/год, −${fmt(d.ins.coalTonsAvoided, 1)} т угля</b></div>
      <div class="row"><span>Тепловой насос vs уголь</span><b>${d.hp.saveTg >= 0 ? 'экономия' : 'дороже на'} ${fmt(Math.abs(d.hp.saveTg))} ₸/год, без дыма</b></div>` : ''}
      <div class="row"><span>Дождевая вода</span><b>${fmt(d.rain, 1)} м³/год</b></div></div>
  </div>
  <div class="card"><h3>Допущения и источники</h3><table class="rp-tab"><tbody>${d.assumptions.map((a) => `<tr><td>${esc(a.label)}${a.est ? ' <span class="badge warn">оценка</span>' : ''}</td><td><b>${a.value}</b> ${esc(a.unit)}</td><td class="muted">${esc(a.src)}</td></tr>`).join('')}</tbody></table></div>
  <p class="xs muted" style="margin-top:12px">Данные: PVGIS © European Commission JRC; контуры — Microsoft Global ML Building Footprints (ODbL); карта © OpenStreetMap contributors, OpenFreeMap; погода и ветер — Open-Meteo ERA5 (CC BY 4.0). Это предварительный инженерный расчёт, не публичная оферта.</p>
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
  <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap"><a class="btn pri" href="#/map">${ic('map-pin')} Карта</a><a class="btn" href="#/shop">${ic('shopping-bag')} Каталог</a><a class="btn" href="#/">${ic('house')} Главная</a></div></div></section>`;
}
