import { describe, it, expect, vi } from 'vitest';
import { batteryCalc, lifetime25y, ecoEquivalents, akimatPilotSim } from '../src/estimates';
import { qrMatrix, qrSvg } from '../src/qr';
import { instantSolarKw, summarizeClimate, loadWeatherNow, loadClimatePoint } from '../src/weather';
import { CATALOG, recommendForHouse, cartSummary } from '../src/shop/catalog';
import { solar } from '../src/calc';
import { defaultAssumptions, toMap } from '../src/config';
import { cachedYield } from '../src/pvgis';

const a = toMap(defaultAssumptions('astana'));
const y0 = cachedYield('astana', 30, 0);
const s582 = solar(9, y0, a);

describe('v5.3: расширенные инженерные и эко-оценки (estimates.ts)', () => {
  it('batteryCalc: считает ёмкость, резерв в часах и помечает оценкой', () => {
    const b = batteryCalc(s582, a, 10);
    expect(b.capKwh).toBe(10);
    expect(b.usableKwh).toBe(9);
    expect(b.backupHours).toBe(15);
    expect(b.costTg).toBeGreaterThan(1_000_000);
    expect(b.combinedPaybackYears).toBeGreaterThan(s582.paybackYears);
    expect(b.estimate).toBe(true);
  });

  it('lifetime25y: считает деградацию, LCOE ниже сетевого тарифа и 25-летний баланс', () => {
    const l = lifetime25y(s582, a);
    expect(l.years).toBe(25);
    expect(l.cashflowFlatByYear).toHaveLength(25);
    expect(l.totalKwh25).toBeGreaterThan(s582.kwhYear * 20);
    expect(l.totalKwh25).toBeLessThan(s582.kwhYear * 25);
    expect(l.lcoeTg).toBeGreaterThan(8);
    expect(l.lcoeTg).toBeLessThan(a.tariff);
    expect(l.netProfitFlatTg).toBeGreaterThan(0);
    expect(l.netProfitIndexedTg).toBeGreaterThan(l.netProfitFlatTg);
    expect(l.estimate).toBe(true);
  });

  it('ecoEquivalents: мешки угля, деревья, авто и сажа PM2.5', () => {
    const eq = ecoEquivalents(5.2, 1.75);
    expect(eq.coalTonsEq).toBeCloseTo(3.0, 1);
    expect(eq.coalBags50kg).toBeGreaterThan(55);
    expect(eq.treesYear).toBeGreaterThan(200);
    expect(eq.carKm).toBeGreaterThan(25000);
    expect(eq.pm25KgAvoided).toBeCloseTo(14.9, 1);
  });

  it('akimatPilotSim: выбирает топ домов по выработке и делит бюджет по доле субсидии', () => {
    const houses = [
      { kwp: 5, kwh: 6500, coal: true },
      { kwp: 10, kwh: 13000, coal: true },
      { kwp: 3, kwh: 3900, coal: false },
    ];
    const sim = akimatPilotSim(houses, 2, a, 30);
    expect(sim.n).toBe(2);
    expect(sim.kwp).toBe(15);
    expect(sim.mwhYear).toBe(19.5);
    expect(sim.coalHouses).toBe(2);
    expect(sim.akimatSubsidyMlnTg + sim.residentShareMlnTg).toBeCloseTo(sim.totalCapexMlnTg, 0);
  });
});

describe('v5.3: автономный QR-код (qr.ts)', () => {
  it('строит матрицу ISO 18004 с поисковыми квадратами 7×7 и валидный SVG', () => {
    const url = 'https://kun-shatyr.kz/#/map?s=eyJjIjoiYXN0YW5hIiwicCI6OX0';
    const m = qrMatrix(url);
    expect(m.length).toBeGreaterThanOrEqual(29);
    // верхний левый угол поискового узора 7×7: рамка тёмная, центр [3][3] тёмный, [1][1] светлый
    expect(m[0][0]).toBe(true);
    expect(m[0][6]).toBe(true);
    expect(m[1][1]).toBe(false);
    expect(m[3][3]).toBe(true);
    const svg = qrSvg(url, 120);
    expect(svg).toContain('<svg');
    expect(svg).toContain('viewBox=');
  });
});

describe('v5.3: метеомодуль Open-Meteo (weather.ts)', () => {
  it('instantSolarKw учитывает радиацию, мороз и потери системы', () => {
    expect(instantSolarKw(5, 0, -10)).toBe(0);
    const sunnyCold = instantSolarKw(5, 800, -10, 14);
    const sunnyHot = instantSolarKw(5, 800, 35, 14);
    expect(sunnyCold).toBeGreaterThan(sunnyHot); // на морозе КПД кремниевых панелей выше
    expect(sunnyCold).toBeLessThanOrEqual(5);
  });

  it('summarizeClimate считает ГСОП (+18 °C), осадки и морозные дни', () => {
    const c = summarizeClimate([-20, -10, 0, 10, 22], [1.5, 0, 3.5, 10, 0]);
    expect(c.hdd18).toBe(38 + 28 + 18 + 8);
    expect(c.precipMm).toBe(15);
    expect(c.frostDays).toBe(2);
    expect(c.minWinterC).toBe(-20);
  });

  it('loadWeatherNow и loadClimatePoint работают через мок fetch и уходят в фолбэк при сбое', async () => {
    const mockOk = vi.fn(async () => new Response(JSON.stringify({ current: { temperature_2m: -11.4, wind_speed_10m: 5.3, wind_gusts_10m: 9.1, wind_direction_10m: 240, cloud_cover: 20, shortwave_radiation: 420, is_day: 1, time: '2026-11-27T12:00' } }), { status: 200 }));
    const wx = await loadWeatherNow(51.176, 71.439, mockOk as any);
    expect(wx.source).toBe('open-meteo-live');
    expect(wx.radiationWm2).toBe(420);
    const fail = vi.fn(async () => new Response('err', { status: 500 }));
    const fbClim = await loadClimatePoint(51.176, 71.439, 'astana', fail as any);
    expect(fbClim.source).toBe('era5-city-baseline');
    expect(fbClim.hdd18).toBeGreaterThan(5000);
  });
});

describe('v5.3: встроенный магазин и каталог (shop/catalog.ts)', () => {
  it('все позиции помечены оценкой, автоподбор учитывает крышу и уголь', () => {
    expect(CATALOG.length).toBeGreaterThanOrEqual(12);
    expect(CATALOG.every((c) => c.estimate === true && c.priceTg > 0)).toBe(true);
    const rec = recommendForHouse({ maxPanels: 27, panels: 9, hasCoal: true, wantBattery: true });
    expect(rec.kit.id).toBe('kit-hybrid-6k');
    expect(rec.extras.some((e) => e.cat === 'heating')).toBe(true);
    const sum = cartSummary([{ id: 'kit-opt-5k', qty: 1 }, { id: 'bat-deye-5', qty: 1 }]);
    expect(sum.totalTg).toBe(1_881_000 + 740_000);
    expect(sum.totalSolarKw).toBe(4.95);
    expect(sum.totalBatteryKwh).toBe(5.12);
  });
});
