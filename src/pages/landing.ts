import { t, app } from '../app';
import { ic, fmt, esc } from '../ui';
import {
  AKIMAT_FACTS,
  CITIES,
  CITY_IDS,
  DISTRICTS,
  NET_METERING_FACT,
  TARIFF,
  TOUR_SECONDS,
  defaultAssumptions,
  toMap,
  type CityId,
} from '../config';
import { solar, fmtYears } from '../calc';
import { cachedYield } from '../pvgis';
import { lifetime25y, ecoEquivalents } from '../estimates';
import { cityPicker, pickerFoot } from './picker';
import idx from '../districts-index.json';
import { figure } from '../media';
import { shanyrak } from '../brand';

const L = (ru: string, kk: string) => (app.lang === 'kk' ? kk : ru);
type St = { n: number; mw: number; gwh: number; co2: number };
const S_IDX = idx as Record<string, St>;
const MONTHS_SHORT = ['Я', 'Ф', 'М', 'А', 'М', 'И', 'И', 'А', 'С', 'О', 'Н', 'Д'];

// Эталонный удельный выход для дома №582 (ул. Тараз / р-н Кенесары, 149 м²), чтобы при 9 панелях в Астане цифры совпадали 1 в 1 со слайдами.
const HOUSE582_EY = 200422 / (31.19 * 4.95);

const astana = () =>
  Object.entries(S_IDX)
    .filter(([k]) => k.startsWith('astana/'))
    .reduce(
      (a, [, v]) => ({ n: a.n + v.n, mw: a.mw + v.mw, gwh: a.gwh + v.gwh, co2: a.co2 + v.co2 }),
      { n: 0, mw: 0, gwh: 0, co2: 0 },
    );

const counter = (v: number, d = 0) => `<b data-count="${v}" data-d="${d}">${fmt(v, d)}</b>`;

function benchCalc(city: CityId, panels: number) {
  const a = toMap(defaultAssumptions(city));
  const baseY = cachedYield(city, 30, 0);
  const y =
    city === 'astana'
      ? { ...baseY, E_y: HOUSE582_EY, E_m: baseY.E_m.map((m) => m * (HOUSE582_EY / baseY.E_y)) }
      : baseY;
  const s = solar(panels, y, a);
  const l25 = lifetime25y(s, a);
  const eq = ecoEquivalents(s.co2Tons, 0);
  return { a, y, s, l25, eq };
}

/** Архитектурный чертёж дома №582 (149 м², скат 30° на юг) с живой раскладкой модулей 550 Вт и углом солнца. */
function blueprintSvg(panels: number, winter: boolean): string {
  const cols = 9;
  const rows = 3;
  const cells: string[] = [];
  let left = panels;
  for (let r = 0; r < rows && left > 0; r++) {
    const inRow = Math.min(cols, left);
    left -= inRow;
    for (let c = 0; c < inRow; c++) {
      // Изометрическая проекция южного ската: (x0,y0) вдоль конька и по скату
      const u = c / cols;
      const v = r / rows;
      const xA = 104 + u * 270 + v * 26;
      const yA = 114 + u * 16 + v * 36;
      const wU = 26.5;
      const hV = 31;
      const p1 = `${xA.toFixed(1)},${yA.toFixed(1)}`;
      const p2 = `${(xA + wU).toFixed(1)},${(yA + 1.6).toFixed(1)}`;
      const p3 = `${(xA + wU + 22).toFixed(1)},${(yA + hV + 1.6).toFixed(1)}`;
      const p4 = `${(xA + 22).toFixed(1)},${(yA + hV).toFixed(1)}`;
      const mid1 = `${(xA + wU * 0.5).toFixed(1)},${(yA + 0.8).toFixed(1)}`;
      const mid2 = `${(xA + wU * 0.5 + 22).toFixed(1)},${(yA + hV + 0.8).toFixed(1)}`;
      const row1a = `${(xA + 11).toFixed(1)},${(yA + hV * 0.5).toFixed(1)}`;
      const row1b = `${(xA + wU + 11).toFixed(1)},${(yA + hV * 0.5 + 1.6).toFixed(1)}`;
      const shaded = winter && r === 2 && c >= 5;
      cells.push(
        `<polygon points="${p1} ${p2} ${p3} ${p4}" fill="${shaded ? '#16253f' : '#1e3f78'}" stroke="#dbe7f8" stroke-width="0.9"/>`,
        `<line x1="${mid1.split(',')[0]}" y1="${mid1.split(',')[1]}" x2="${mid2.split(',')[0]}" y2="${mid2.split(',')[1]}" stroke="#8fb3e8" stroke-width="0.55" stroke-opacity="0.65"/>`,
        `<line x1="${row1a.split(',')[0]}" y1="${row1a.split(',')[1]}" x2="${row1b.split(',')[0]}" y2="${row1b.split(',')[1]}" stroke="#8fb3e8" stroke-width="0.55" stroke-opacity="0.65"/>`,
      );
    }
  }
  const sunY = winter ? 148 : 42;
  const sunX = winter ? 592 : 548;
  const rayLabel = winter ? '21 дек · 15° над горизонтом' : '21 июн · 62° над горизонтом';
  const shadowPoly = winter
    ? `<polygon points="438,236 626,258 648,292 382,258" fill="#1B2A4A" fill-opacity="0.16"/>
       <polygon points="318,214 452,222 436,196 346,192" fill="#0f172a" fill-opacity="0.24"/>`
    : `<polygon points="438,236 472,248 450,256 410,246" fill="#1B2A4A" fill-opacity="0.10"/>`;

  return `<svg viewBox="0 0 660 320" class="hb-svg" role="img" aria-label="Чертёж крыши дома №582 с солнечными модулями 550 Вт">
    <defs>
      <pattern id="hbGrid" width="24" height="24" patternUnits="userSpaceOnUse">
        <path d="M 24 0 L 0 0 0 24" fill="none" stroke="currentColor" stroke-opacity="0.07" stroke-width="1"/>
      </pattern>
    </defs>
    <rect width="660" height="320" fill="url(#hbGrid)"/>
    <!-- Горизонт и участок -->
    <line x1="24" y1="264" x2="636" y2="264" stroke="currentColor" stroke-opacity="0.22" stroke-width="1"/>
    ${shadowPoly}
    <!-- Соседний дом с юга-востока (показывает зимнюю тень) -->
    <g opacity="0.82">
      <polygon points="486,204 590,210 590,262 486,256" fill="#E3D8C6" stroke="#1B2A4A" stroke-width="1.1"/>
      <polygon points="478,204 536,174 600,180 590,210" fill="#D3C5AE" stroke="#1B2A4A" stroke-width="1.1"/>
      <text x="538" y="240" font-size="9.5" text-anchor="middle" fill="#1B2A4A" opacity="0.75">сосед · 5,5 м</text>
    </g>
    <!-- Основной дом №582: стены и фронтон -->
    <polygon points="78,214 96,102 174,198 174,274 78,262" fill="#EAE0CF" stroke="#1B2A4A" stroke-width="1.4"/>
    <polygon points="174,226 456,242 456,286 174,274" fill="#FFFDF8" stroke="#1B2A4A" stroke-width="1.4"/>
    <!-- Окна -->
    <rect x="214" y="242" width="34" height="24" fill="#D9E2EC" stroke="#1B2A4A" stroke-width="1.1"/>
    <rect x="296" y="247" width="34" height="24" fill="#D9E2EC" stroke="#1B2A4A" stroke-width="1.1"/>
    <rect x="380" y="252" width="24" height="31" fill="#1B2A4A" fill-opacity="0.85"/>
    <!-- Северный скат (невидимая кромка) и южный рабочий скат 30° -->
    <polygon points="96,102 384,118 466,228 174,212" fill="#C97A4B" fill-opacity="0.32" stroke="#1B2A4A" stroke-width="1.5"/>
    <!-- Отступ 0,6 м пунктиром -->
    <polygon points="103,110 378,125 453,221 180,206" fill="none" stroke="#1B2A4A" stroke-opacity="0.4" stroke-dasharray="4 3" stroke-width="0.9"/>
    <!-- Модули 550 Вт -->
    <g>${cells.join('')}</g>
    <!-- Размерные выноски как на чертеже -->
    <g stroke="#1B2A4A" stroke-opacity="0.55" stroke-width="1" fill="#1B2A4A" font-size="10.5">
      <line x1="174" y1="296" x2="456" y2="308"/>
      <line x1="174" y1="291" x2="174" y2="301"/>
      <line x1="456" y1="303" x2="456" y2="313"/>
      <text x="315" y="315" text-anchor="middle" stroke="none" font-weight="600">14,2 м · южный фасад (контур 149 м², уклон 30°)</text>
      <text x="34" y="28" stroke="none" font-weight="600" opacity="0.75">ЧЕРТЁЖ-СХЕМА · ДОМ №582 (Р-Н КЕНЕСАРЫ, АСТАНА)</text>
    </g>
    <!-- Луч солнца -->
    <g>
      <line x1="${sunX}" y1="${sunY}" x2="292" y2="164" stroke="#E8912A" stroke-width="1.8" stroke-dasharray="6 4"/>
      <circle cx="${sunX}" cy="${sunY}" r="13" fill="#E8912A"/>
      <circle cx="${sunX}" cy="${sunY}" r="19" fill="none" stroke="#E8912A" stroke-opacity="0.45" stroke-width="1.2"/>
      <rect x="${sunX - 174}" y="${sunY - 12}" width="156" height="24" rx="3" fill="#1B2A4A"/>
      <text x="${sunX - 96}" y="${sunY + 4}" font-size="9.8" text-anchor="middle" fill="#FAF6EE" font-weight="600">${rayLabel}</text>
    </g>
  </svg>`;
}

function monthBarsHtml(kwp: number, em: number[], monthlyUse: number): string {
  const vals = em.map((m) => Math.round(m * kwp));
  const max = Math.max(monthlyUse, ...vals, 1);
  return `<div class="hb-months" title="Помесячная выработка PVGIS (кВт·ч) против потребления ${monthlyUse} кВт·ч/мес">
    ${vals
      .map((v, i) => {
        const h = Math.max(4, Math.round((v / max) * 44));
        const ok = v >= monthlyUse;
        return `<div class="hb-m"><i style="height:${h}px" class="${ok ? 'ok' : ''}" title="${v} кВт·ч"></i><small>${MONTHS_SHORT[i]}</small></div>`;
      })
      .join('')}
  </div>`;
}

function districtTableHtml(): string {
  const rows: { city: CityId; id: string; label: string }[] = [
    { city: 'astana', id: 'kenesary', label: 'Астана · Старый город (ул. Кенесары)' },
    { city: 'astana', id: 'michurino', label: 'Астана · жилой массив Мичурино' },
    { city: 'astana', id: 'prigorodny', label: 'Астана · жилой массив Пригородный' },
    { city: 'astana', id: 'telmana', label: 'Астана · жилой массив Тельмана' },
    { city: 'almaty', id: 'north', label: 'Алматы · северный частный сектор' },
    { city: 'almaty', id: 'shanyrak', label: 'Алматы · мкр. Шанырак-1' },
    { city: 'karaganda', id: 'sortirovka', label: 'Караганда · Сортировка' },
    { city: 'shymkent', id: 'kaitpas', label: 'Шымкент · мкр. Кайтпас' },
    { city: 'kostanay', id: 'narimanovka', label: 'Костанай · Наримановка' },
    { city: 'ust-kamenogorsk', id: 'akhmirovo', label: 'Усть-Каменогорск · Ахмирово' },
  ];
  return `<div class="card lp-dtable">
    <div class="lp-dt-head">
      <div>
        <span class="badge ok">расчёт по контурам Microsoft × PVGIS</span>
        <h3 style="margin-top:6px">${L('Сводная ведомость 10 жилых массивов', '10 тұрғын алабының жиынтық кестесі')}</h3>
      </div>
      <a class="btn sm" href="#/map?tab=akimat">${ic('landmark')} ${L('Режим акимата', 'Әкімдік режимі')}</a>
    </div>
    <div class="tbl-scroll"><table class="tbl">
      <thead><tr><th>${L('Массив', 'Аудан')}</th><th>${L('Домов', 'Үй')}</th><th>МВт</th><th>${L('ГВт·ч/год', 'ГВт·сағ')}</th><th>${L('−CO₂, т', '−CO₂, т')}</th></tr></thead>
      <tbody>
        ${rows
          .map((r) => {
            const st = S_IDX[`${r.city}/${r.id}`];
            if (!st) return '';
            return `<tr>
              <td><a href="#/map?city=${r.city}&district=${r.id}" class="lp-dt-link">${esc(r.label)}</a></td>
              <td><b>${fmt(st.n)}</b></td>
              <td>${fmt(st.mw, 1)}</td>
              <td>${fmt(st.gwh, 1)}</td>
              <td>${fmt(st.co2)}</td>
            </tr>`;
          })
          .join('')}
      </tbody>
    </table></div>
    <p class="xs muted" style="margin-top:8px">${L('Отбор: здания 40–300 м² в плане, 50% площади под модули 550 Вт, юг 30°. На самой 3D-карте расчёт работает для любого квартала города по контурам OpenStreetMap.', 'Іріктеу: жоспарда 40–300 м² үйлер, 50% аудан панельдерге.')}</p>
  </div>`;
}

export function landing(): string {
  const f = AKIMAT_FACTS.astana;
  const a = astana();
  const init = benchCalc('astana', 9);
  return `
<section class="lp-hero"><div class="wrap lp-hero-g">
  <div class="lp-hero-t">
    <span class="eyebrow">67hack · Астана · Órleu Hack 2026</span>
    <h1 class="lp-h1">${L('Сколько света даст ваша крыша — и&nbsp;чем заменить <em>угольную печь</em>', 'Шатырыңыз қанша жарық береді — және <em>көмір пешін</em> немен ауыстыруға болады')}</h1>
  </div>
  <div class="lp-hero-r">
    <p class="lp-lead">${t('heroSub')}</p>
    <div class="ctas">
      <a class="btn pri lg" href="#/map" id="ctaMain">${t('cta')} ${ic('arrow-right')}</a>
      <a class="btn lg" href="#/map?demo=1" id="ctaTour">${ic('play')} ${L(`Обзор карты за ${TOUR_SECONDS} с`, `Картаға шолу, ${TOUR_SECONDS} с`)}</a>
    </div>
    <div class="lp-sublinks">
      <a class="lp-link" href="#/map?tab=land">${L('Большие участки и ветропарки (га)', 'Үлкен учаскелер мен жел паркі')} →</a>
      <a class="lp-link" href="#/cabinet?role=akimat">${t('ctaAkimat')} →</a>
      <a class="lp-link" href="#/shop">${L('Ведомость СЭС и насосов', 'Жабдықтар тізімі')} →</a>
      <a class="lp-link" href="#/help">${L('Формулы и ручная проверка', 'Формулалар')} →</a>
    </div>
  </div>
</div>

<div class="wrap lp-hero-m">
  <div class="hb-wrap card" id="heroBench">
    <div class="hb-vis">
      <div id="hbCanvas">${blueprintSvg(9, false)}</div>
      <div class="hb-vis-foot">
        <span>${L('Реальный контур №582 из выборки Microsoft · ул. Тараз (р-н Кенесары), 149 м² в плане, вмещает до 27 модулей 550 Вт', 'Microsoft контуры №582 · Тараз к-сі (Кенесары), 149 м², 27 панельге дейін')}</span>
        <div class="seg sm" id="hbSeason">
          <button type="button" data-hbs="jun" class="on">${L('21 июня · 62°', '21 мау · 62°')}</button>
          <button type="button" data-hbs="dec">${L('21 дек · 15°', '21 жел · 15°')}</button>
        </div>
      </div>
    </div>
    <div class="hb-ctrl">
      <div class="hb-top">
        <span class="badge ok">${ic('zap')} PVGIS JRC + РЭК 2026</span>
        <select id="hbCity" aria-label="${L('Город для тарифа и инсоляции', 'Қала')}">
          ${CITY_IDS.map((c) => `<option value="${c}" ${c === 'astana' ? 'selected' : ''}>${CITIES[c].name} · ${TARIFF[c]} ₸/кВт·ч</option>`).join('')}
        </select>
      </div>
      <div class="hb-kpis" id="hbKpis">
        <div class="hb-main">
          <small>${L('Годовая экономия по тарифу города', 'Жылдық үнем')}</small>
          <b id="hbSav">${fmt(init.s.savingsYear)} ₸</b>
          <span id="hbSub">${fmt(init.s.kwhYear)} кВт·ч/год · окупаемость ${fmtYears(init.s.paybackYears)} · −${fmt(init.s.co2Tons, 1)} т CO₂</span>
        </div>
      </div>
      <label class="hb-slider">
        <div class="row" style="border:0;padding:0">
          <span>${L('Модулей 550 Вт на южном скате:', '550 Вт панель саны:')} <b id="hbPanN">9</b> шт.</span>
          <b id="hbKwp">4,95 кВт</b>
        </div>
        <input type="range" id="hbPanels" min="2" max="27" value="9" step="1">
      </label>
      <div id="hbMonthsWrap">${monthBarsHtml(init.s.kwp, init.y.E_m, init.a.monthlyUse)}</div>
      <div class="hb-meta" id="hbMeta">
        <span>${L('Свой кВт·ч за 25 лет (LCOE):', '25 жылдағы өз кВт·сағ:')} <b>${fmt(init.l25.lcoeTg, 1)} ₸</b></span>
        <span>${L('Эквивалент угля:', 'Көмір баламасы:')} <b>≈${init.eq.coalBags50kg} мешков</b> <span class="badge warn">${L('оценка', 'бағалау')}</span></span>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px">
        <a class="btn pri sm" id="hbOpenMap" href="#/map?city=astana&district=kenesary">${ic('map-pin')} ${L('Открыть этот район в 3D', 'Осы ауданды 3D-де ашу')}</a>
        <a class="btn sm" href="#/shop">${ic('shopping-bag')} ${L('Подобрать инвертор и АКБ', 'Инвертор мен АКБ таңдау')}</a>
      </div>
    </div>
  </div>
</div>

<div class="wrap"><div class="lp-count reveal">
  <div class="lp-count-h">${shanyrak(38)}<p>${L('Суммарный потенциал 4 обследованных жилых массивов частного сектора Астаны', 'Астананың 4 жеке сектор алабының жиынтық әлеуеті')}<br><small>${L('Кенесары, Пригородный, Тельмана, Мичурино · контуры Microsoft × PVGIS', 'Кенесары, Пригородный, Тельман, Мичурино · Microsoft × PVGIS')}</small></p></div>
  <div>${counter(a.n)}<small>${L('частных домов', 'жеке үй')}</small></div>
  <div>${counter(a.mw, 1)}<small>${L('МВт на крышах', 'МВт қуат')}</small></div>
  <div>${counter(a.gwh, 1)}<small>${L('ГВт·ч в год', 'ГВт·сағ жылына')}</small></div>
  <div>${counter(a.co2)}<small>${L('т CO₂ меньше в год', 'т CO₂ аз жылына')}</small></div>
</div></div></section>

<section class="lp-dark" id="problem"><div class="wrap lp-split">
  <div class="lp-split-m">${figure('photo-smog-almaty-jefimovs', { ratio: '4/5', sizes: '(max-width: 900px) 100vw, 460px' })}</div>
  <div class="lp-split-t reveal">
    <span class="eyebrow">${L('Контекст задачи', 'Мәселенің мәні')}</span>
    <h2>${L('В январский штиль частный сектор топит углём — потому что решения считают поодиночке', 'Қаңтардағы тымықта жеке сектор көмір жағады — өйткені есеп біріктірілмеген')}</h2>
    <p class="lp-lead">${L('Продавцы солнечных панелей обещают быструю окупаемость, но умалчивают, что в декабре в Астане крыша даёт в 3,7 раза меньше энергии, чем в мае — и одну печь панелями зимой не заменишь. Продавцы бытовых ветряков не предупреждают про ветровую тень заборов. А житель не видит честную картину по своему дому на одной странице.', 'Күн панелін сатушылар қыста өндіріс 3,7 есе төмендейтінін айта бермейді, ал жел генераторын сатушылар көрші үйлердің жел көлеңкесін ескертпейді. Тұрғынға өз үйі бойынша нақты есеп керек.')}</p>
    <dl class="lp-facts">
      <div class="stat"><dt>≈73%</dt><dd>${L('частных домов Астаны отапливались печами на твёрдом топливе к началу 2026 года', '2026 басында Астананың жеке үйлерінің қатты отынмен жылытылған үлесі')} <a href="${f[2].url}" target="_blank" rel="noopener">ДЧС, qazaq24 ↗</a></dd></div>
      <div class="stat"><dt>≈5,5 ${L('тыс.', 'мың')}</dt><dd>${L('домов в Астане: газовая труба подведена к улице, но дом к ней ещё не подключён', 'үй: газ құбыры көшеге тартылған, бірақ үй қосылмаған')} <a href="${f[0].url}" target="_blank" rel="noopener">${L('Акимат, 23.11.2026', 'Әкімдік, 23.11.2026')} ↗</a></dd></div>
      <div class="stat"><dt>16%</dt><dd>${L('зимнего смога Алматы даёт отопление частных домов (весь уголь и биомасса — 34%)', 'Алматы түтініндегі жеке сектор жылытуының үлесі')} <span class="muted">${L('данные кейса', 'кейс дерегі')}</span></dd></div>
      <div class="stat"><dt>172</dt><dd>${L('договора нетто-потребителей ВИЭ было на весь Казахстан в 2025 году (12,66 МВт, до 200 кВт на физлицо)', '2025 жылы Қазақстан бойынша нетто-тұтынушы шарттарының саны')} <a href="${NET_METERING_FACT.url}" target="_blank" rel="noopener">Kazinform ↗</a></dd></div>
    </dl>
    <p class="lp-note">${L('Основные очаги жалоб на запах гари в Астане', 'Астанадағы түтін шағымдары')}: ул. Кенесары, район ЖК «Кыпшак», «Астаналық базар» (<a href="${f[1].url}" target="_blank" rel="noopener">Kazinform</a>).</p>
  </div>
</div></section>

<section class="lp-sec" id="how"><div class="wrap lp-how">
  <div class="lp-how-h">
    <span class="eyebrow">${L('Устройство расчёта', 'Есеп қалай құрылған')}</span>
    <h2>${L('Четыре инженерных проверки на&nbsp;каждый дом', 'Әр үйге арналған төрт инженерлік тексеру')}</h2>
    <p class="muted" style="margin-top:14px;line-height:1.55">${L('Ни одна цифра на карте не генерируется языковой моделью: геометрия скатов, спутниковая инсоляция, часовой ветер и тарифы считаются детерминированным кодом и проверяются 151 автотестом.', 'Картадағы ешбір санды тілдік модель ойдан шығармайды: барлығы ашық формуламен есептеледі.')}</p>
    <div style="margin-top:24px;display:grid;gap:16px">
      ${figure('photo-panels-private-roof-pujanak', { ratio: '16/9', sizes: '(max-width: 900px) 100vw, 440px' })}
      ${figure('photo-install-rooftop-devries', { ratio: '16/10', sizes: '(max-width: 900px) 100vw, 440px' })}
    </div>
  </div>
  <ol class="lp-steps">
    <li class="reveal"><span class="lp-n">01</span><div><h3>${L('Геометрия крыши по двум слоям карт без дублей', 'Екі карта қабаты бойынша шатыр геометриясы')}</h3><p>${L('По всему городу работают векторные здания OpenStreetMap (разрезанные тайлами полигоны склеиваются алгоритмом healRing). В 11 массивах частного сектора, где в OSM пусто, добавлены 20 385 спутниковых контуров Microsoft. Новую пристройку можно обвести вручную по спутнику.', 'Бүкіл қала бойынша OpenStreetMap және 11 жеке сектор алабында 20 385 Microsoft контуры біріктірілген.')}</p></div></li>
    <li class="reveal"><span class="lp-n">02</span><div><h3>${L('Помесячная выработка PVGIS и тени соседей в 3D', 'PVGIS айлық өндірісі және көршілердің көлеңкесі')}</h3><p>${L('Для координат дома запрашивается база Еврокомиссии PVGIS v5.2 с учётом наклона 30° и азимута ската. В 3D-редакторе «Моя крыша» строится тепловая карта годового солнца на скатах с учётом соседних зданий и дымоходов, а модули 2,28 × 1,13 м раскладываются с отступом 0,6 м от карниза.', 'PVGIS v5.2 дерекқоры арқылы нақты координат пен беткей бұрышы есептеледі, ал 3D редакторда көлеңке картасы құрылады.')}</p></div></li>
    <li class="reveal"><span class="lp-n">03</span><div><h3>${L('Проверка дворового ветряка (ERA5, не CFD) и тепла', 'Ауладағы жел генераторын (ERA5, CFD емес) және жылуды тексеру')}</h3><p>${L('Экран «А ветряк?» загружает 8 760 реальных часов ветра за 2025 год из реанализа ERA5, пересчитывает скорость на высоту мачты 6–30 м с учётом шероховатости застройки и правила 20·H. В плотном дворе сервис прямо скажет «не окупится», уберегая хозяина от лишней траты 1,6–3,2 млн ₸.', '2025 жылғы 8 760 сағаттық ERA5 жел дерегі арқылы мачта биіктігі мен көрші үйлердің кедергісі есептеледі.')}</p></div></li>
    <li class="reveal"><span class="lp-n">04</span><div><h3>${L('Смета на 25 лет, ведомость СЭС и заявка подрядчику', '25 жылдық экономика, смета және монтажшыға өтінім')}</h3><p>${L('Считаем деградацию кремния 0,5%/год, замену инвертора на 13-м году, себестоимость кВт·ч (LCOE) и ёмкость резерва LiFePO₄ для циркуляционного насоса котла. Готовую спецификацию можно распечатать в PDF с векторным QR-кодом или передать монтажнику без раскрытия телефона до взятия заказа.', '25 жылдық тозу, инвертор ауыстыру және LiFePO₄ резерві есептеліп, QR-коды бар PDF-есепке шығарылады.')}</p></div></li>
  </ol>
</div></section>

<section class="lp-sec lp-alt" id="cities"><div class="wrap">
  <div class="lp-head2"><span class="eyebrow">${L('География расчёта', 'Есеп географиясы')}</span><h2>${L('Шесть городов Казахстана: предрасчитанные массивы и любая улица на карте', 'Қазақстанның алты қаласы: дайын аудандар және картадағы кез келген көше')}</h2>
  <p class="lp-lead">${L('Нажмите на карточку массива, чтобы сразу приземлиться в частный сектор нужного города. Внутри карты можно сдвинуться в любой другой квартал или найти свой дом через поиск и GPS.', 'Керекті қаланың жеке секторына бірден өту үшін аудан карточкасын басыңыз.')}</p></div>
  <div style="margin-top:28px">${cityPicker()}</div>${pickerFoot()}
</div></section>

<section class="lp-sec" id="who"><div class="wrap">
  <div class="lp-head2"><span class="eyebrow">${L('Модель работы B2B2G2C', 'B2B2G2C жұмыс моделі')}</span><h2>${L('Зачем это дому, монтажной бригаде и городу', 'Үй иесіне, монтажшыға және қалаға нақты пайдасы')}</h2></div>
  <div class="lp-who">
    <article class="reveal">
      <header><span>01</span><h3>${L('Хозяину дома и ОСИ', 'Үй иесі мен МИБ-ке')}</h3><em>${L('бесплатно, без регистрации', 'тегін, тіркелусіз')}</em></header>
      <ul>
        <li>${L('точный контур крыши, годовая выработка PVGIS в тенге и помесячный баланс зима / лето', 'шатыр контуры, теңгедегі PVGIS өндірісі және қыс/жаз теңгерімі')}</li>
        <li>${L('честное сравнение: сколько стоит сезон на угле Каражыра (24 000 ₸/т), на сетевом газе и на тепловом насосе', 'көмір, газ және жылу сорғысы шығындарын ашық салыстыру')}</li>
        <li>${L('PDF-паспорт дома с QR-кодом и ведомостью оборудования для разговора с подрядчиками на равных', 'QR-коды бар PDF-төлқұжат және жабдықтар тізімі')}</li>
      </ul>
    </article>
    <article class="reveal">
      <header><span>02</span><h3>${L('Монтажной компании', 'Монтаждау компаниясына')}</h3><em>${L('оплата за целевую заявку', 'нақты өтінім үшін төлем')}</em></header>
      <ul>
        <li>${L('входящая карточка уже содержит координаты, площадь в плане, тип кровли, число панелей и выбранный инвертор', 'дайын өтінімде координаттар, шатыр ауданы және таңдалған жабдық бар')}</li>
        <li>${L('раскладка модулей из 3D-редактора экономит холостой первичный выезд замерщика', '3D редактордағы панель сызбасы алғашқы өлшеу уақытын үнемдейді')}</li>
        <li>${L('телефон клиента открывается только той бригаде, которая взяла заявку в работу в кабинете', 'клиент телефоны тек өтінімді жұмысқа алған бригадаға ашылады')}</li>
      </ul>
    </article>
    <article class="reveal">
      <header><span>03</span><h3>${L('Акимату и экологам', 'Әкімдік пен экологтарға')}</h3><em>${L('аналитика района и пилотов', 'аудан аналитикасы')}</em></header>
      <ul>
        <li>${L('хороплет солнечного потенциала всех зданий города, рейтинг улиц и фильтр по площади домов', 'қаладағы барлық ғимараттардың әлеует картасы және көшелер рейтингі')}</li>
        <li>${L('симулятор муниципальной программы «Чистая улица»: сколько бюджетных средств, угля и сажи PM2.5 даст софинансирование N домов', '«Таза көше» пилоттық субсидия калькуляторы')}</li>
        <li>${L('выгрузка сводного CSV по районам без единого имени, телефона или персональных данных жителей', 'жеке деректерсіз CSV есебін жүктеу')}</li>
      </ul>
    </article>
  </div>
</div></section>

<section class="lp-sec lp-alt" id="about"><div class="wrap lp-about">
  <div>
    <span class="eyebrow">${L('Команда и открытые данные', 'Команда және ашық деректер')}</span>
    <h2>${L('Сделано школьной командой 67hack в&nbsp;Астане', 'Астанадағы 67hack мектеп командасы әзірлеген')}</h2>
    <p class="lp-lead">${L('«Күн-шатыр» в переводе с казахского — «солнечная крыша», а знак в шапке повторяет геометрию шанырака, через который в юрту входит дневной свет. Мы собирали проект в ноябре в Астане для экологического трека Órleu Hack 2026: когда вечером идёшь мимо частного сектора на Кенесары или в Пригородном, вопрос зимнего угля не нужно объяснять по учебнику.', '«Күн-шатыр» жобасын Астанадағы 67hack командасы Órleu Hack 2026 экологиялық трегіне арнап жасады.')}</p>
    <ul class="facts">
      <li><b>${L('Участники команды', 'Команда мүшелері')}:</b> Beknur Baurzhanuly, Akanov Aldiyar, Laura Tazhibaeva</li>
      <li><b>${L('Разделение математики и ИИ', 'Математика мен ЖИ бөлінісі')}:</b> ${L('формулы инсоляции, ветрового сдвига, затенения и окупаемости написаны на TypeScript и покрыты 151 тестом. Языковая модель (Ollama Cloud / Gemini / Groq) лишь вызывает эти функции и переводит сухие таблицы на человеческий язык.', 'барлық есеп 151 автотестпен тексерілген формулалар арқылы жүреді.')}</li>
      <li><b>${L('Проверяемые источники', 'Тексерілетін дереккөздер')}:</b> PVGIS v5.2 (European Commission JRC), Microsoft Global ML Building Footprints, OpenStreetMap, Open-Meteo ERA5, ${L('действующие тарифы Астана-РЭК, АлматыЭнергоСбыт и региональных РЭК на 2026 год', '2026 жылғы электр тарифтері')}.</li>
      <li><b>${L('Честные границы модели', 'Модель шекарасы')}:</b> ${L('рыночные цены помечены значком «оценка» и открыты для правки во вкладке «Допущения», а расчёт ветряка явно подписан как логарифмическая оценка, а не CFD-моделирование.', 'бағалар «бағалау» деп белгіленген және өзгертуге ашық.')}</li>
    </ul>
    <div style="margin-top:18px;max-width:460px">${figure('photo-astana-steppe-ken-nyetta', { ratio: '21/7', sizes: '460px' })}</div>
  </div>
  <div>
    ${districtTableHtml()}
  </div>
</div></section>

<section class="lp-cta"><div class="wrap lp-cta-g">
  <div class="lp-cta-mark">${shanyrak(150)}</div>
  <div><h2>${L('Найдите свою улицу на 3D-карте', 'Өз көшеңізді 3D-картадан табыңыз')}</h2><p>${L('Работает без регистрации: Астана, Алматы, Шымкент, Караганда, Костанай и Усть-Каменогорск.', 'Тіркелусіз жұмыс істейді: Астана, Алматы, Шымкент, Қарағанды, Қостанай және Өскемен.')}</p></div>
  <div style="display:flex;gap:10px;flex-wrap:wrap">
    <a class="btn sun lg" href="#/map">${t('cta')} ${ic('arrow-right')}</a>
    <a class="btn lg" href="#/help">${ic('book-open')} ${L('Проверить формулы', 'Формулалар')}</a>
  </div>
</div></section>
<footer><div class="wrap lp-foot"><span class="lp-foot-logo">${shanyrak(22)} Күн-шатыр</span><span>67hack · Астана · Órleu Hack 2026</span><span>${L('Источники', 'Дереккөздер')}: © OpenStreetMap contributors, OpenFreeMap, Microsoft Building Footprints (ODbL), PVGIS © European Commission JRC, Open-Meteo ERA5 (CC BY 4.0). <a href="#/help">${L('Методика и формулы', 'Әдістеме')}</a> · <a href="/CREDITS.md" target="_blank">${L('Лицензии и авторы фото', 'Фото авторлары мен лицензиялар')}</a>.</span></div></footer>`;
}

/** Оживление интерактивного чертежа дома №582 и счётчиков при прокрутке. */
export function landingMount(): void {
  let city: CityId = 'astana';
  let panels = 9;
  let winter = false;

  const bench = document.querySelector('#heroBench');
  const syncBench = () => {
    if (!bench) return;
    const { a, y, s, l25, eq } = benchCalc(city, panels);
    const cv = bench.querySelector('#hbCanvas');
    if (cv) cv.innerHTML = blueprintSvg(panels, winter);
    const sav = bench.querySelector('#hbSav');
    if (sav) sav.textContent = `${fmt(s.savingsYear)} ₸`;
    const sub = bench.querySelector('#hbSub');
    if (sub) sub.textContent = `${fmt(s.kwhYear)} кВт·ч/год · окупаемость ${fmtYears(s.paybackYears)} · −${fmt(s.co2Tons, 1)} т CO₂`;
    const pn = bench.querySelector('#hbPanN');
    if (pn) pn.textContent = String(panels);
    const kwp = bench.querySelector('#hbKwp');
    if (kwp) kwp.textContent = `${fmt(s.kwp, 2)} кВт`;
    const mw = bench.querySelector('#hbMonthsWrap');
    if (mw) mw.innerHTML = monthBarsHtml(s.kwp, y.E_m, a.monthlyUse);
    const meta = bench.querySelector('#hbMeta');
    if (meta) {
      meta.innerHTML = `<span>${L('Свой кВт·ч за 25 лет (LCOE):', '25 жылдағы өз кВт·сағ:')} <b>${fmt(l25.lcoeTg, 1)} ₸</b></span>
        <span>${L('Эквивалент угля:', 'Көмір баламасы:')} <b>≈${eq.coalBags50kg} мешков</b> <span class="badge warn">${L('оценка', 'бағалау')}</span></span>`;
    }
    const openMap = bench.querySelector('#hbOpenMap') as HTMLAnchorElement | null;
    if (openMap) openMap.href = `#/map?city=${city}&district=${DISTRICTS[city][0].id}&setPanels=${panels}`;
  };

  bench?.querySelector('#hbPanels')?.addEventListener('input', (e) => {
    panels = Number((e.target as HTMLInputElement).value) || 9;
    syncBench();
  });
  bench?.querySelector('#hbCity')?.addEventListener('change', (e) => {
    city = ((e.target as HTMLSelectElement).value as CityId) || 'astana';
    syncBench();
  });
  bench?.querySelector('#hbSeason')?.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button[data-hbs]') as HTMLButtonElement | null;
    if (!b) return;
    winter = b.dataset.hbs === 'dec';
    bench.querySelectorAll('#hbSeason button').forEach((x) => x.classList.toggle('on', x === b));
    syncBench();
  });

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const io = new IntersectionObserver(
    (es) => {
      for (const e of es) {
        if (!e.isIntersecting) continue;
        const el = e.target as HTMLElement;
        el.classList.add('in');
        io.unobserve(el);
        el.querySelectorAll<HTMLElement>('[data-count]').forEach((b) => {
          const v = +b.dataset.count!,
            d = +(b.dataset.d || 0);
          if (reduce) return;
          const t0 = performance.now(),
            dur = 1100;
          const step = (now: number) => {
            const k = Math.min(1, (now - t0) / dur),
              e3 = 1 - (1 - k) ** 3;
            b.textContent = fmt(v * e3, d);
            if (k < 1) requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        });
      }
    },
    { threshold: 0.2 },
  );
  document.querySelectorAll('#page .reveal').forEach((el) => io.observe(el));
}
