import { ic, esc, fmt } from '../ui';
import { fmtYears } from '../calc';
import { PITCH_DEG, slopeArea, type A } from '../config';
import { monthlySvg } from '../chart';
import type { ReportData } from '../mapapp';
import { openAssistant } from '../assistant/chat';
import { shanyrak } from '../brand';
import { qrSvg } from '../qr';
import { batteryCalc, lifetime25y, ecoEquivalents } from '../estimates';

/** Печатный паспорт расчёта по дому: «Скачать PDF» = системная печать в PDF + векторный QR-код со ссылкой на 3D-вид. */
export function report(): string {
  let d: (ReportData & { kitNote?: string; windNote?: string }) | null = null;
  try { d = JSON.parse(sessionStorage.getItem('ks-report') || 'null'); } catch { d = null; }
  if (!d) return `<section class="sec"><div class="wrap empty">${ic('file-text')}<h2>Паспорт расчёта ещё не сформирован</h2><p class="muted">Выберите крышу на 3D-карте и нажмите «Отчёт / PDF» в карточке дома.</p><a class="btn pri" href="#/map">${ic('map-pin')} Перейти на карту</a></div></section>`;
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
    <button class="btn pri" id="printBtn">${ic('printer')} Сохранить в PDF / печать</button>
    ${d.asst ? `<button class="btn" id="asstRp">${ic('message-circle')} Задать вопрос по расчёту</button>` : ''}
    ${d.share ? `<button class="btn" id="copyShare" data-url="${esc(d.share)}">${ic('link')} Скопировать ссылку</button>` : ''}
    <a class="btn" href="#/shop">${ic('list-checks')} Ведомость СЭС</a>
  </div>
  <header class="rp-head rp-head-qr">
    <div><div class="logo-line">${shanyrak(26)} <b>Күн-шатыр</b><span>технический паспорт крыши</span></div>
    <h1>${esc(d.city)}, ${d.c[1].toFixed(5)}, ${d.c[0].toFixed(5)}</h1>
    <p class="muted small">Дата расчёта: ${date} (UTC+5). Инсоляция: ${esc(d.source)}. Параметры со значком «оценка» подлежат уточнению при выездном замере.</p></div>
    ${qr ? `<div class="rp-qr">${qr}<small>QR-ссылка:<br>этот дом на 3D-карте</small></div>` : ''}
  </header>
  <div class="rp-grid">
    ${d.img ? `<img class="rp-img" src="${d.img}" alt="3D-схема размещения модулей на крыше">` : ''}
    <div class="kpis rp-kpis">
      <div class="kpi hl"><small>Экономия в 1-й год</small><b>${fmt(s.savingsYear)} <i>₸</i></b></div>
      <div class="kpi"><small>Годовая выработка</small><b>${fmt(s.kwhYear)} <i>кВт·ч/год</i></b></div>
      <div class="kpi"><small>Окупаемость</small><b>${fmtYears(s.paybackYears)}</b></div>
      <div class="kpi"><small>Снижение выбросов</small><b>${fmt(s.co2Tons, 1)} <i>т CO₂/год</i></b></div>
    </div>
  </div>
  <div class="grid2 rp-two">
    <div class="card"><h3>Параметры солнечной станции</h3>
      <div class="row"><span>Площадь дома в плане (контур)</span><b>${fmt(d.area)} м²</b></div>
      ${d.flat === false ? `<div class="row"><span>Площадь скатов <span class="badge warn">оценка, уклон ${PITCH_DEG}°</span></span><b>≈${fmt(slopeArea(d.area))} м²</b></div>` : '<div class="row"><span>Конструкция крыши</span><b>плоская (опорные стойки 30°)</b></div>'}
      <div class="row"><span>Фотомодули</span><b>${s.panels} шт. · ${fmt(s.kwp, 2)} кВт</b></div>
      <div class="row"><span>Ориентация рядов</span><b>${d.layout === 'long-side' ? 'вдоль длинного карниза' : 'на юг'}, азимут ${d.aspect}° от юга</b></div>
      <div class="row"><span>Ориентир стоимости <span class="badge warn">оценка</span></span><b>${fmt(s.cost)} ₸</b></div>
      <div class="row"><span>Собственное потребление / в сеть</span><b>${fmt(s.selfUsedKwh)} / ${fmt(s.surplusKwh)} кВт·ч</b></div>
      <div class="row"><span>Годовое замещение потребления</span><b>${fmt(s.coverage * 100)}%</b></div>
      <div class="row"><span>Расчётный тариф</span><b>${d.tariff} ₸/кВт·ч</b></div></div>
    <div class="card"><h3>Помесячный график PVGIS</h3>${monthlySvg(s.kwp, d.em, d.use, 360, 150)}<p class="xs muted">${esc(d.note)}</p></div>
  </div>
  <div class="grid2 rp-two">
    <div class="card"><h3>Горизонт 25 лет и резерв питания <span class="badge warn">оценка</span></h3>
      <div class="row"><span>Себестоимость 1 кВт·ч за 25 лет (LCOE)</span><b>${fmt(l25.lcoeTg, 1)} ₸/кВт·ч</b></div>
      <div class="row"><span>Суммарная выработка (−0,5%/год)</span><b>${fmt(l25.totalKwh25)} кВт·ч</b></div>
      <div class="row"><span>Чистый денежный поток (при неизменном тарифе)</span><b>+${fmt(l25.netProfitFlatTg)} ₸</b></div>
      <div class="row"><span>При индексации тарифа 6%/год</span><b>+${fmt(l25.netProfitIndexedTg)} ₸</b></div>
      <div class="row"><span>Резервный блок LiFePO₄ (${bat.capKwh} кВт·ч)</span><b>≈${fmt(bat.backupHours, 1)} ч при 0,6 кВт · +${fmt(bat.costTg)} ₸</b></div>
      ${d.windNote ? `<div class="row"><span>Дворовой ветряк (ERA5, не CFD)</span><b>${esc(d.windNote)}</b></div>` : ''}
    </div>
    <div class="card"><h3>Натуральные эквиваленты <span class="badge warn">оценка</span></h3>
      <div class="row"><span>Несожжённый каменный уголь</span><b>≈${fmt(eq.coalTonsEq, 1)} т (${eq.coalBags50kg} мешков по 50 кг)</b></div>
      <div class="row"><span>Годовое поглощение взрослых деревьев</span><b>≈${fmt(eq.treesYear)} дер./год</b></div>
      <div class="row"><span>Пробег легкового автомобиля (ДВС)</span><b>≈${fmt(eq.carKm)} км/год</b></div>
      ${d.hasCoal ? `<div class="row"><span>Снижение выброса сажи PM2.5 (за счёт утепления)</span><b>−${fmt(eq.pm25KgAvoided, 1)} кг/зиму</b></div>` : ''}
      <div class="row"><span>Накопленное снижение за 25 лет</span><b>−${fmt(l25.co2Total25Tons, 1)} т CO₂</b></div>
    </div>
  </div>
  <div class="grid2 rp-two">
    <div class="card"><h3>Рекомендуемый порядок работ</h3><ol class="plan">${d.plan.map((x) => `<li>${x}</li>`).join('')}</ol>
      ${d.kitNote ? `<p class="xs muted" style="margin-top:8px;border-top:1px solid var(--line);padding-top:8px"><b>${esc(d.kitNote)}</b></p>` : ''}
    </div>
    <div class="card"><h3>Тепловой контур и осадки <span class="badge warn">оценка</span></h3>
      ${d.hasCoal ? `<div class="row"><span>Утепление кровли и стен</span><b>${fmt(d.ins.saveTg)} ₸/год, −${fmt(d.ins.coalTonsAvoided, 1)} т угля</b></div>
      <div class="row"><span>Тепловой насос против угля</span><b>${d.hp.saveTg >= 0 ? 'экономия' : 'дороже по чеку на'} ${fmt(Math.abs(d.hp.saveTg))} ₸/год, 0 дыма</b></div>` : ''}
      <div class="row"><span>Сбор дождевой и талой воды с кровли</span><b>${fmt(d.rain, 1)} м³/год</b></div></div>
  </div>
  <div class="card"><h3>Таблица исходных допущений и источников</h3><table class="rp-tab"><tbody>${d.assumptions.map((a) => `<tr><td>${esc(a.label)}${a.est ? ' <span class="badge warn">оценка</span>' : ''}</td><td><b>${a.value}</b> ${esc(a.unit)}</td><td class="muted">${esc(a.src)}</td></tr>`).join('')}</tbody></table></div>
  <p class="xs muted" style="margin-top:12px">Источники: PVGIS v5.2 © European Commission JRC; контуры зданий — Microsoft Global ML Building Footprints (ODbL) и © OpenStreetMap contributors; климат — Open-Meteo ERA5 (CC BY 4.0). Расчёт носит справочно-инженерный характер и не является публичной офертой.</p>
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
  return `<section class="sec"><div class="wrap empty">${shanyrak(56)}<div class="big404">404</div><h2>Адрес страницы не найден</h2><p class="muted">Проверьте ссылку или вернитесь к 3D-карте города.</p>
  <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap"><a class="btn pri" href="#/map">${ic('map-pin')} 3D-карта</a><a class="btn" href="#/shop">${ic('list-checks')} Ведомость СЭС</a><a class="btn" href="#/">${ic('house')} Главная</a></div></div></section>`;
}
