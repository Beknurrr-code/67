// v5.5 «Участок / Земля»: инженерный расчёт наземной СЭС (солнечные столы 35°) и многотурбинного ветропарка
// для фермерских хозяйств (КХ), теплиц, логистических складов и степных наделов от 6 соток до десятков гектаров.
import { polygonAreaM2, toLocal, toLngLat, type LngLat } from '../layout.js';
import { CITIES, LEGAL_MAX_KW, type A, type CityId } from '../config.js';
import type { PvYield } from '../calc.js';
import { aep, arrayWakeFactor, findTurbine, prevailing, terrainHubFactor, type TerrainClass, type Turbine, type WindSummary } from '../wind/model.js';

export type LandRegime = 'net200' | 'industrial';

export interface GroundTable {
  ring: LngLat[]; // замкнутый прямоугольник 5 точек для 3D-экструзии на карте
  panels: number;
  kwp: number;
}

export interface LandPreset {
  id: string;
  title: string;
  sub: string;
  regime: LandRegime;
  terrain: TerrainClass;
  turbId: string;
  turbCount: number;
  hubM: number;
  monthlyLoadKwh: number;
  ringForCity: (city: CityId) => LngLat[];
}

/** Прямоугольный надел шириной wM × высотой hM метров со сдвигом (dxM, dyM) от центра города (в открытую зону) */
function makeParcel(center: LngLat, dxM: number, dyM: number, wM: number, hM: number): LngLat[] {
  const origin = toLngLat([dxM, dyM], center);
  const hw = wM / 2, hh = hM / 2;
  return [
    toLngLat([-hw, -hh], origin),
    toLngLat([hw, -hh], origin),
    toLngLat([hw, hh], origin),
    toLngLat([-hw, hh], origin),
  ];
}

// Смещения к открытым пригородам / промзонам каждого из 6 городов (м от центра частного сектора)
const OUTSKIRT_SHIFT: Record<CityId, [number, number]> = {
  astana: [-6400, -11200],          // южный пригород (сторона Косшы / открытая степь)
  almaty: [7800, 9200],             // северо-восточный выезд / Илийское направление
  karaganda: [6200, 6800],          // северный степной обход
  shymkent: [-7500, 7400],          // северо-западный агропояс
  kostanay: [6100, -6400],          // южный степной массив
  'ust-kamenogorsk': [-6500, 5600], // левобережная степная окраина
};

export const LAND_PRESETS: LandPreset[] = [
  {
    id: 'agro-farm',
    title: 'КХ / Теплица (2,4 га)',
    sub: 'Наземная СЭС + 3 фермерских ветряка 20 кВт для зимнего тепла и насосов',
    regime: 'industrial',
    terrain: 'steppe',
    turbId: 't20',
    turbCount: 3,
    hubM: 30,
    monthlyLoadKwh: 22_000,
    ringForCity: (c) => {
      const [dx, dy] = OUTSKIRT_SHIFT[c];
      return makeParcel(CITIES[c].center, dx, dy, 160, 150); // 24 000 м² = 2,4 га
    },
  },
  {
    id: 'smb-warehouse',
    title: 'Промбаза / Склад МСБ (0,75 га)',
    sub: 'Нетто-потребитель до 200 кВт по Закону РК о ВИЭ (без строительства КТП)',
    regime: 'net200',
    terrain: 'suburb',
    turbId: 't10',
    turbCount: 1,
    hubM: 24,
    monthlyLoadKwh: 26_000,
    ringForCity: (c) => {
      const [dx, dy] = OUTSKIRT_SHIFT[c];
      return makeParcel(CITIES[c].center, dx * 0.55, dy * 0.55, 100, 75); // 7 500 м² = 75 соток
    },
  },
  {
    id: 'steppe-park',
    title: 'Степной энергопарк (9,6 га)',
    sub: 'Мегаваттный гибрид: наземные ряды СЭС + 5 турбин по 100 кВт на мачтах 45 м',
    regime: 'industrial',
    terrain: 'steppe',
    turbId: 't100',
    turbCount: 5,
    hubM: 45,
    monthlyLoadKwh: 240_000,
    ringForCity: (c) => {
      const [dx, dy] = OUTSKIRT_SHIFT[c];
      return makeParcel(CITIES[c].center, dx * 1.25, dy * 1.2, 320, 300); // 96 000 м² = 9,6 га
    },
  },
];

export function fmtLandArea(m2: number): string {
  if (m2 >= 10_000) return `${(m2 / 10_000).toFixed(2).replace('.', ',')} га (${Math.round(m2).toLocaleString('ru-RU')} м²)`;
  if (m2 >= 600) return `${(m2 / 100).toFixed(1).replace('.', ',')} сот. (${Math.round(m2).toLocaleString('ru-RU')} м²)`;
  return `${Math.round(m2).toLocaleString('ru-RU')} м²`;
}

function insidePoly(pt: [number, number], poly: [number, number][]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Быстрая раскладка наземных солнечных столов (2 ряда портретно под углом 35° на юг, с противотеневым шагом и проездами). */
export function layoutGroundTables(ring: LngLat[], panelW = 550, maxTablesCap = 1200): {
  tables: GroundTable[];
  panelsPerTable: number;
  maxPanels: number;
  maxKwp: number;
} {
  if (ring.length < 3) return { tables: [], panelsPerTable: 20, maxPanels: 0, maxKwp: 0 };
  const area = polygonAreaM2(ring);
  const origin = ring[0];
  const poly = toLocal(ring, origin);
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);

  // Для малых участков (< 25 соток) берём компактные столы 2×4 = 8 панелей, для больших — промышленные 2×10 = 20 панелей
  const compact = area < 2500;
  const cols = compact ? 4 : 10;
  const panelsPerTable = cols * 2;
  const tableW = cols * 1.135;          // 4,54 м или 11,35 м по оси В-З
  const tableD = 2 * 2.28 * Math.cos((35 * Math.PI) / 180); // ≈ 3,74 м проекция в плане
  const pitchY = compact ? 7.4 : 8.8;   // шаг между рядами Ю-С без зимнего самозатенения
  const gapX = compact ? 0.8 : 1.4;
  const roadEvery = 4;                  // технологический проезд 4,2 м каждые 4 ряда
  const setback = compact ? 2.0 : 4.0;  // охранный отступ от забора участка

  const tables: GroundTable[] = [];
  let rowIdx = 0;
  for (let y = minY + setback; y + tableD <= maxY - setback; y += pitchY + (rowIdx % roadEvery === roadEvery - 1 ? 4.2 : 0), rowIdx++) {
    for (let x = minX + setback; x + tableW <= maxX - setback; x += tableW + gapX) {
      const corners: [number, number][] = [
        [x, y],
        [x + tableW, y],
        [x + tableW, y + tableD],
        [x, y + tableD],
      ];
      if (corners.every((pt) => insidePoly(pt, poly))) {
        tables.push({
          ring: [...corners, corners[0]].map((p) => toLngLat(p, origin)),
          panels: panelsPerTable,
          kwp: (panelsPerTable * panelW) / 1000,
        });
        if (tables.length >= maxTablesCap) break;
      }
    }
    if (tables.length >= maxTablesCap) break;
  }
  const maxPanels = tables.length * panelsPerTable;
  return { tables, panelsPerTable, maxPanels, maxKwp: (maxPanels * panelW) / 1000 };
}

/** Размещение группы ветрогенераторов внутри контура участка вдоль наветренной кромки с шагом 5D */
export function layoutLandTurbines(ring: LngLat[], count: number, rotorM: number, prevDeg: number): {
  masts: LngLat[];
  spacingD: number;
} {
  if (count <= 0 || ring.length < 3) return { masts: [], spacingD: 5 };
  const origin = ring[0];
  const poly = toLocal(ring, origin);
  const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
  const cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
  if (count === 1) return { masts: [toLngLat([cx, cy], origin)], spacingD: 5 };

  const rad = (prevDeg * Math.PI) / 180;
  const ux = Math.sin(rad), uy = Math.cos(rad); // вектор НА ветер (наветренная кромка)
  const rx = Math.cos(rad), ry = -Math.sin(rad); // поперёк преобладающего ветра

  // Оцениваем поперечник участка
  const projsR = poly.map((p) => (p[0] - cx) * rx + (p[1] - cy) * ry);
  const projsU = poly.map((p) => (p[0] - cx) * ux + (p[1] - cy) * uy);
  const spanR = Math.max(20, (Math.max(...projsR) - Math.min(...projsR)) * 0.78);
  const spanU = Math.max(16, (Math.max(...projsU) - Math.min(...projsU)) * 0.65);

  const idealStep = Math.max(18, rotorM * 5);
  const perRow = Math.max(1, Math.min(count, Math.floor(spanR / idealStep) + 1));
  const rows = Math.ceil(count / perRow);
  const actualStepR = perRow > 1 ? Math.min(idealStep, spanR / (perRow - 1)) : idealStep;
  const actualStepU = rows > 1 ? Math.min(rotorM * 7, spanU / (rows - 1)) : 0;

  const masts: LngLat[] = [];
  for (let i = 0; i < count; i++) {
    const r = Math.floor(i / perRow);
    const nInRow = Math.min(perRow, count - r * perRow);
    const c = (i % perRow) - (nInRow - 1) / 2;
    const uShift = rows > 1 ? (0.5 - r / (rows - 1)) * spanU * 0.75 : spanU * 0.28;
    let px = cx + rx * (c * actualStepR) + ux * uShift;
    let py = cy + ry * (c * actualStepR) + uy * uShift;
    if (!insidePoly([px, py], poly)) {
      px = cx + (px - cx) * 0.55;
      py = cy + (py - cy) * 0.55;
    }
    masts.push(toLngLat([px, py], origin));
    void actualStepU;
  }
  const spacingD = Number((actualStepR / Math.max(1, rotorM)).toFixed(1));
  return { masts, spacingD };
}

export interface LandParkInput {
  ring: LngLat[];
  tablesUsed?: number; // сколько столов задействовано (по умолчанию — под нагрузку или 70% участка)
  regime: LandRegime;
  terrain: TerrainClass;
  turbId: string;
  turbCount: number;
  hubM: number;
  monthlyLoadKwh: number;
}

export interface LandParkResult {
  areaM2: number;
  areaLabel: string;
  regime: LandRegime;
  terrain: TerrainClass;
  maxTables: number;
  tablesUsed: number;
  activeTables: GroundTable[];
  panels: number;
  solarKwp: number;
  windTurbine: Turbine;
  turbCount: number;
  hubM: number;
  windKw: number;
  totalKw: number;
  cappedByNet200: boolean;
  masts: LngLat[];
  spacingD: number;
  wakeLossK: number;
  vHubMs: number;
  prevDeg: number;
  solarMonthly: number[];
  windMonthly: number[];
  solarKwhYear: number;
  windKwhYear: number;
  totalKwhYear: number;
  winterCoveragePct: number; // ноя–фев доля покрытия нагрузки гибридом
  annualCoveragePct: number;
  tariffApplied: number;
  savingsYearTg: number;
  solarCapexTg: number;
  windCapexTg: number;
  substationTg: number; // КТП 0,4/10 кВ + присоединение для > 200 кВт [оценка]
  totalCapexTg: number;
  paybackYears: number;
  lcoe25yTg: number;
  co2TonsYear: number;
}

/** Полный инженерно-экономический расчёт гибридного парка «Наземная СЭС + Ветропарк» на участке */
export function calcLandPark(inp: LandParkInput, y: PvYield, ws: WindSummary, a: A): LandParkResult {
  const areaM2 = polygonAreaM2(inp.ring);
  const grid = layoutGroundTables(inp.ring, a.panelW);
  const turb = findTurbine(inp.turbId);
  let turbCount = Math.max(0, Math.min(16, Math.round(inp.turbCount)));
  let windKw = (turb.rated / 1000) * turbCount;
  let cappedByNet200 = false;

  // Наземный стол под 35° на юг даёт ≈ +3% к кровельному 30° за счёт лучшего охлаждения ветром сзади [оценка]
  const groundBoost = 1.03;
  const tableKwp = (grid.panelsPerTable * a.panelW) / 1000;

  let tablesUsed = inp.tablesUsed != null && inp.tablesUsed >= 0
    ? Math.min(grid.tables.length, Math.round(inp.tablesUsed))
    : Math.min(grid.tables.length, Math.max(1, Math.round((inp.monthlyLoadKwh * 12) / Math.max(1, y.E_y * groundBoost * tableKwp))));

  if (inp.regime === 'net200') {
    if (windKw > LEGAL_MAX_KW) {
      turbCount = Math.floor(LEGAL_MAX_KW / (turb.rated / 1000));
      windKw = (turb.rated / 1000) * turbCount;
      cappedByNet200 = true;
    }
    const maxSolarKwAllowed = Math.max(0, LEGAL_MAX_KW - windKw);
    const maxTablesNet = Math.floor(maxSolarKwAllowed / Math.max(0.1, tableKwp));
    if (tablesUsed > maxTablesNet) {
      tablesUsed = maxTablesNet;
      cappedByNet200 = true;
    }
  }

  const activeTables = grid.tables.slice(0, tablesUsed);
  const panels = tablesUsed * grid.panelsPerTable;
  const solarKwp = (panels * a.panelW) / 1000;
  const totalKw = solarKwp + windKw;

  const prevDeg = prevailing(ws);
  const placed = layoutLandTurbines(inp.ring, turbCount, turb.rotor, prevDeg);
  const wakeLossK = arrayWakeFactor(turbCount);
  const hubM = Math.max(10, Math.min(60, Math.round(inp.hubM)));
  const singleWind = turbCount > 0 ? aep(turb, ws, hubM, wakeLossK, inp.terrain) : { kwh: 0, byMonth: new Array(12).fill(0), cf: 0 };

  const solarMonthly = y.E_m.map((m) => m * groundBoost * solarKwp);
  const windMonthly = singleWind.byMonth.map((m) => m * turbCount);
  const solarKwhYear = solarMonthly.reduce((s, x) => s + x, 0);
  const windKwhYear = singleWind.kwh * turbCount;
  const totalKwhYear = solarKwhYear + windKwhYear;

  const loadM = Math.max(100, inp.monthlyLoadKwh);
  let selfUsed = 0;
  for (let i = 0; i < 12; i++) selfUsed += Math.min(loadM, solarMonthly[i] + windMonthly[i]);
  const surplus = Math.max(0, totalKwhYear - selfUsed);

  // Для юрлиц / КХ / промбаз коммерческий тариф выше бытового (≈ ×1,36, оценка по 2-й группе потребителей РЭК РК 2026)
  const tariffApplied = inp.regime === 'industrial' ? Number((a.tariff * 1.36).toFixed(2)) : a.tariff;
  const buybackApplied = inp.regime === 'industrial' ? Number((tariffApplied * 0.72).toFixed(2)) : a.buyback;
  const savingsYearTg = selfUsed * tariffApplied + surplus * buybackApplied;

  // Удельный CAPEX наземной СЭС на сваях ниже кровельной за счёт объёма: 310 тыс. ₸/кВт (до 200 кВт — 335 тыс. ₸/кВт) [оценка]
  const solarUnitTg = solarKwp >= 500 ? 295_000 : solarKwp >= 150 ? 315_000 : 340_000;
  const solarCapexTg = solarKwp * solarUnitTg;
  const windCapexTg = turb.priceTg * turbCount * (turbCount >= 3 ? 0.92 : 1);
  const substationTg = inp.regime === 'industrial' && totalKw > LEGAL_MAX_KW ? (totalKw > 1000 ? 18_500_000 : 8_500_000) : 0;
  const totalCapexTg = solarCapexTg + windCapexTg + substationTg;
  const paybackYears = savingsYearTg > 0 ? totalCapexTg / savingsYearTg : Infinity;

  // LCOE за 25 лет (деградация СЭС 0,5%/год, ТО и замена силовой электроники ≈ 18% от CAPEX за 25 лет) [оценка]
  const total25Kwh = solarKwhYear * 23.55 + windKwhYear * 22.5;
  const lcoe25yTg = total25Kwh > 0 ? Number(((totalCapexTg * 1.18) / total25Kwh).toFixed(1)) : 0;

  // Покрытие в 4 зимних месяца (ноя, дек, янв, фев — индексы 10, 11, 0, 1)
  const winterGen = [10, 11, 0, 1].reduce((s, idx) => s + solarMonthly[idx] + windMonthly[idx], 0);
  const winterCoveragePct = Math.min(100, Math.round((winterGen / (loadM * 4)) * 100));
  const annualCoveragePct = Math.min(100, Math.round((selfUsed / (loadM * 12)) * 100));

  return {
    areaM2,
    areaLabel: fmtLandArea(areaM2),
    regime: inp.regime,
    terrain: inp.terrain,
    maxTables: grid.tables.length,
    tablesUsed,
    activeTables,
    panels,
    solarKwp,
    windTurbine: turb,
    turbCount,
    hubM,
    windKw,
    totalKw,
    cappedByNet200,
    masts: placed.masts,
    spacingD: placed.spacingD,
    wakeLossK,
    vHubMs: ws.mean10 * terrainHubFactor(hubM, inp.terrain),
    prevDeg,
    solarMonthly,
    windMonthly,
    solarKwhYear,
    windKwhYear,
    totalKwhYear,
    winterCoveragePct,
    annualCoveragePct,
    tariffApplied,
    savingsYearTg,
    solarCapexTg,
    windCapexTg,
    substationTg,
    totalCapexTg,
    paybackYears,
    lcoe25yTg,
    co2TonsYear: (totalKwhYear * a.gridCo2) / 1000,
  };
}
