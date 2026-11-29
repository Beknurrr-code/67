// v5.5 UI-панель режима «Участок / Земля: Наземная СЭС + Ветропарк» (КХ, теплицы, склады, степные энергопарки).
import { FARM_TURBINES, TURBINES, TERRAIN_META, SECTORS, type TerrainClass } from '../wind/model';
import { hybridSvg } from '../wind/ui';
import { LAND_PRESETS, type LandParkResult, type LandRegime } from './model';
import { fmt, esc, ic } from '../ui';

export interface LandUiState {
  presetId: string;
  regime: LandRegime;
  terrain: TerrainClass;
  tablesUsed: number | undefined;
  turbId: string;
  turbCount: number;
  hubM: number;
  monthlyLoadKwh: number;
}

export const defaultLandState = (): LandUiState => ({
  presetId: 'agro-farm',
  regime: 'industrial',
  terrain: 'steppe',
  tablesUsed: undefined,
  turbId: 't20',
  turbCount: 3,
  hubM: 30,
  monthlyLoadKwh: 22_000,
});

const fmtE = (kwh: number) => (kwh >= 100_000 ? `${fmt(kwh / 1000, 1)} МВт·ч` : `${fmt(kwh)} кВт·ч`);
const fmtP = (kw: number) => (kw >= 1000 ? `${fmt(kw / 1000, 2)} МВт` : `${fmt(kw, 1)} кВт`);
const fmtM = (tg: number) => (tg >= 1_000_000 ? `${fmt(tg / 1_000_000, 2)} млн ₸` : `${fmt(tg)} ₸`);

export function landView(st: LandUiState, r: LandParkResult | null): string {
  const presetsHtml = `<div class="land-presets">
    ${LAND_PRESETS.map((p) => `<button type="button" class="dcard land-p ${st.presetId === p.id ? 'cur' : ''}" data-lpreset="${p.id}">
      <div class="dc-top">${ic(p.id === 'steppe-park' ? 'zap' : p.id === 'smb-warehouse' ? 'building-2' : 'sprout')} <span>${p.regime === 'net200' ? 'До 200 кВт' : 'Без лимита 200 кВт'}</span></div>
      <b class="dc-name">${esc(p.title)}</b>
      <small class="muted">${esc(p.sub)}</small>
    </button>`).join('')}
  </div>`;

  if (!r) {
    return `<div class="w-head"><span class="eyebrow">Большие земли · КХ · промбазы · ветропарки</span></div>
      <p class="small muted" style="margin-bottom:8px">Выберите типовой участок в 1 клик или обведите любое поле на карте — посчитаем наземные столы СЭС 35° и группу 3D-ветряков.</p>
      ${presetsHtml}
      <button class="btn pri block" id="landDrawBtn" style="margin-top:8px">${ic('pen-line')} Обвести свой участок на карте</button>`;
  }

  const allTurbs = [...FARM_TURBINES, ...TURBINES];
  const prevDir = SECTORS[Math.round(r.prevDeg / 22.5) % 16];

  return `
  <div class="house-h">
    <div>
      <b>Участок ${esc(r.areaLabel)}</b>
      <small>Наземная СЭС ${fmtP(r.solarKwp)} + ВЭС ${fmtP(r.windKw)} · в 3D на карте</small>
    </div>
    <span class="badge warn">оценка · не CFD</span>
  </div>

  <div class="land-top-bar">
    ${LAND_PRESETS.map((p) => `<button type="button" class="chip ${st.presetId === p.id ? 'on' : ''}" data-lpreset="${p.id}">${esc(p.title.split('(')[0].trim())}</button>`).join('')}
    <button type="button" class="chip" id="landDrawBtn">${ic('pen-line')} Обвести поле</button>
  </div>

  <div class="kpis big">
    <div class="kpi hl"><small>${ic('wallet')} Выгода в год</small><b>${fmtM(r.savingsYearTg)}</b></div>
    <div class="kpi"><small>${ic('timer')} Окупаемость</small><b>${isFinite(r.paybackYears) && r.paybackYears < 60 ? `${fmt(r.paybackYears, 1)} <i>лет</i>` : '—'}</b></div>
    <div class="kpi"><small>${ic('zap')} Мощность парка</small><b>${fmtP(r.totalKw)}</b></div>
    <div class="kpi"><small>${ic('snowflake')} Зимнее покрытие</small><b>${r.winterCoveragePct}<i>%</i></b></div>
  </div>
  <p class="kwh-line">${ic('sun')}<span><b>${fmtE(r.totalKwhYear)}/год</b> (солнце ${fmtE(r.solarKwhYear)} + ветер ${fmtE(r.windKwhYear)}) · LCOE <b>${fmt(r.lcoe25yTg, 1)} ₸/кВт·ч</b> vs тариф ${fmt(r.tariffApplied, 2)} ₸</span></p>

  <div class="eco-chips">
    <div class="eco-chip"><b>${r.tablesUsed} ст.</b><small>${fmt(r.panels)} модулей 550 Вт</small></div>
    <div class="eco-chip"><b>${r.turbCount} × ${fmt(r.windTurbine.rated / 1000, 0)} кВт</b><small>ветряки · шаг ${r.spacingD}D</small></div>
    <div class="eco-chip"><b>−${fmt(r.co2TonsYear, 0)} т</b><small>выбросов CO₂/год</small></div>
  </div>

  <div class="card w-ctl">
    <div class="row"><span>Правовой режим РК</span>
      <div class="seg sm" id="landRegSeg">
        <button type="button" data-lreg="net200" class="${r.regime === 'net200' ? 'on' : ''}">До 200 кВт</button>
        <button type="button" data-lreg="industrial" class="${r.regime === 'industrial' ? 'on' : ''}">КХ / Промпарк (МВт)</button>
      </div>
    </div>
    ${r.cappedByNet200 ? `<p class="xs bad">Мощность ограничена порогом 200 кВт нетто-потребителя. Переключите «КХ / Промпарк» для мегаваттного масштаба.</p>` : ''}
    <label class="row"><span>Солнечные столы (по ${r.panels > 0 ? Math.round(r.panels / Math.max(1, r.tablesUsed)) : 20} пан.)</span><b>${r.tablesUsed} из ${r.maxTables} · ${fmtP(r.solarKwp)}</b></label>
    <input type="range" id="landTables" min="0" max="${Math.max(1, r.maxTables)}" step="1" value="${r.tablesUsed}" aria-label="Число наземных столов СЭС">

    <label class="row"><span>Модель ВЭУ</span>
      <select id="landTurb">${allTurbs.map((t) => `<option value="${t.id}" ${t.id === r.windTurbine.id ? 'selected' : ''}>${t.name}</option>`).join('')}</select>
    </label>
    <label class="row"><span>Ветрогенераторов на участке: <b>${r.turbCount} шт.</b></span><b>${fmtP(r.windKw)}</b></label>
    <input type="range" id="landTurbCnt" min="0" max="12" step="1" value="${r.turbCount}" aria-label="Количество ветрогенераторов">

    <label class="row"><span>Высота мачт: <b>${r.hubM} м</b></span><span class="xs muted">${TERRAIN_META[r.terrain].short} · ${fmt(r.vHubMs, 1)} м/с (${prevDir})</span></label>
    <input type="range" id="landHub" min="12" max="60" step="2" value="${r.hubM}" aria-label="Высота мачты">

    <div class="row"><span>Нагрузка объекта, кВт·ч/мес</span>
      <input id="landLoad" type="number" min="500" step="1000" value="${Math.round(st.monthlyLoadKwh)}" style="width:112px">
    </div>
  </div>

  <div class="card">
    <h4>Сезонный баланс «Наземная СЭС + Ветропарк»</h4>
    ${hybridSvg(r.solarMonthly, r.windMonthly, st.monthlyLoadKwh)}
    <p class="xs muted"><span class="sw" style="background:var(--saffron)"></span>наземная СЭС 35° <span class="sw" style="background:var(--fg)"></span>ветропарк (${r.turbCount} ВЭУ, КПД ряда ${fmt(r.wakeLossK * 100, 1)}%) <span class="sw" style="background:var(--ember)"></span>нагрузка объекта. Годовое покрытие — <b>${r.annualCoveragePct}%</b>, зимой (ноя–фев) — <b>${r.winterCoveragePct}%</b>.</p>
  </div>

  <div class="card">
    <h4 style="margin-bottom:6px">Сводная смета парка <span class="badge warn">оценка рынка РК 2026</span></h4>
    <div class="row"><span>Наземная СЭС (сваи, столы 35°, инверторы)</span><b>${fmtM(r.solarCapexTg)}</b></div>
    <div class="row"><span>Ветропарк (${r.turbCount} × ${fmt(r.windTurbine.rated / 1000, 0)} кВт, мачты ${r.hubM} м)</span><b>${fmtM(r.windCapexTg)}</b></div>
    ${r.substationTg > 0 ? `<div class="row"><span>КТП 0,4/10 кВ и техприсоединение (>200 кВт)</span><b>${fmtM(r.substationTg)}</b></div>` : `<div class="row"><span>Подключение 0,4 кВ (нетто-потребитель ≤200 кВт)</span><b class="good">без КТП</b></div>`}
    <div class="row" style="border-top:1px solid var(--line);padding-top:6px;margin-top:4px"><span><b>Итого CAPEX</b></span><b>${fmtM(r.totalCapexTg)}</b></div>
  </div>

  <div class="main-actions">
    <button class="btn pri" id="landAskAi">${ic('message-circle')} Оптимизировать через ИИ</button>
    <button class="btn" id="landToHome">${ic('house')} К частным домам</button>
  </div>
  <p class="xs muted">Наземные ряды расставлены с противотеневым шагом 8,8 м и проездами 4,2 м; мачты ВЭУ — поперёк преобладающего ${prevDir} ветра ERA5 (не CFD). Для проектов >200 кВт требуются ТУ РЭК и ветромониторинг на площадке.</p>`;
}
