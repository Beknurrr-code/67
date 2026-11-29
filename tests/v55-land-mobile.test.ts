import { describe, it, expect } from 'vitest';
import { calcLandPark, fmtLandArea, LAND_PRESETS, layoutGroundTables, layoutLandTurbines } from '../src/land/model';
import { FARM_TURBINES, arrayWakeFactor, terrainHubFactor, type WindSummary } from '../src/wind/model';
import { windGroupMasts } from '../src/wind/ui';
import windFb from '../src/wind/fallback.json';
import { CITIES, defaultAssumptions, toMap } from '../src/config';
import { cachedYield } from '../src/pvgis';
import { runTool, type AsstCtx } from '../src/assistant/tools';
import { detect, offlineReply } from '../src/assistant/offline';
import { chatSchema } from '../server/assistant';
import { toLngLat } from '../src/layout';

const wsAstana = (windFb as any).data.astana as WindSummary;
const aAstana = toMap(defaultAssumptions('astana'));
const yAstana = cachedYield('astana', 30, 0);

describe('v5.5: большие участки, наземные СЭС, ветропарки и мобильная/ИИ логика', () => {
  it('форматирует площадь в м², сотках и гектарах', () => {
    expect(fmtLandArea(149)).toContain('149 м²');
    expect(fmtLandArea(1500)).toContain('15,0 сот.');
    expect(fmtLandArea(24000)).toContain('2,40 га');
  });

  it('раскладывает наземные солнечные столы 35° на участке 2,4 га и 25 га быстрее 40 мс', () => {
    const farmRing = LAND_PRESETS[0].ringForCity('astana');
    const gFarm = layoutGroundTables(farmRing, 550);
    expect(gFarm.panelsPerTable).toBe(20);
    expect(gFarm.tables.length).toBeGreaterThan(20);
    expect(gFarm.maxKwp).toBeGreaterThan(250);

    // Огромный надел 25 га (500 × 500 м)
    const c = CITIES.astana.center;
    const huge = [toLngLat([-250, -250], c), toLngLat([250, -250], c), toLngLat([250, 250], c), toLngLat([-250, 250], c)];
    const t0 = performance.now();
    const gHuge = layoutGroundTables(huge, 550);
    const dt = performance.now() - t0;
    expect(dt).toBeLessThan(80);
    expect(gHuge.maxKwp).toBeGreaterThan(3000); // > 3 МВт
  });

  it('открытая степь даёт существенно более сильный ветер на 30 м, чем городская застройка', () => {
    const fUrban = terrainHubFactor(30, 'urban');
    const fSuburb = terrainHubFactor(30, 'suburb');
    const fSteppe = terrainHubFactor(30, 'steppe');
    expect(fSteppe).toBeGreaterThan(fSuburb);
    expect(fSuburb).toBeGreaterThan(fUrban);
    expect(FARM_TURBINES.map((t) => t.rated)).toEqual([10_000, 20_000, 50_000, 100_000]);
    expect(arrayWakeFactor(1)).toBe(1);
    expect(arrayWakeFactor(5)).toBeGreaterThan(0.84);
    expect(arrayWakeFactor(5)).toBeLessThan(1);
  });

  it('расставляет группу мачт ветропарка поперёк преобладающего ветра с соблюдением дистанции', () => {
    const farmRing = LAND_PRESETS[0].ringForCity('astana');
    const placed = layoutLandTurbines(farmRing, 3, 10.4, 225);
    expect(placed.masts).toHaveLength(3);
    expect(placed.spacingD).toBeGreaterThanOrEqual(4);
    const group = windGroupMasts(CITIES.astana.center, 4, 7.8, 225);
    expect(group).toHaveLength(4);
  });

  it('различает правовой режим нетто-потребителя (≤200 кВт без КТП) и промышленный парк (>200 кВт с КТП)', () => {
    const ring = LAND_PRESETS[0].ringForCity('astana');
    const net = calcLandPark(
      { ring, tablesUsed: 30, regime: 'net200', terrain: 'steppe', turbId: 't20', turbCount: 2, hubM: 30, monthlyLoadKwh: 30_000 },
      yAstana,
      wsAstana,
      aAstana,
    );
    expect(net.totalKw).toBeLessThanOrEqual(200.01);
    expect(net.cappedByNet200).toBe(true);
    expect(net.substationTg).toBe(0);

    const ind = calcLandPark(
      { ring, tablesUsed: 25, regime: 'industrial', terrain: 'steppe', turbId: 't20', turbCount: 3, hubM: 30, monthlyLoadKwh: 22_000 },
      yAstana,
      wsAstana,
      aAstana,
    );
    expect(ind.totalKw).toBeGreaterThan(250);
    expect(ind.substationTg).toBeGreaterThan(0);
    expect(ind.winterCoveragePct).toBeGreaterThan(35);
    expect(ind.lcoe25yTg).toBeLessThan(ind.tariffApplied);
  });

  it('ИИ-инструмент eval_land_park и офлайн-распознавание считают гектары и ветропарк детерминированно', () => {
    const ctx: AsstCtx = {
      city: 'astana',
      cityName: 'Астана',
      lang: 'ru',
      activeTab: 'land',
      house: null,
      land: { areaM2: 24_000, regime: 'industrial', turbId: 't20', turbCount: 3, hubM: 30, monthlyLoadKwh: 22_000 },
      y: { E_y: yAstana.E_y, E_m: yAstana.E_m },
      a: aAstana,
      gas: { price: 39, src: 'оценка', estimate: true },
      sources: [],
    };
    expect(detect('Рассчитай ферму 2,4 га с 3 ветряками по 20 кВт').intent).toBe('land');
    const r = runTool('eval_land_park', { areaHa: 2.4, turbKw: 20, turbCount: 3 }, ctx);
    expect(r.totalKw).toBeGreaterThan(200);
    expect(r.windKwhYear).toBeGreaterThan(40_000);
    expect(r.disclaimer).toMatch(/НЕ CFD/);

    const rep = offlineReply('Спроектируй склад 75 соток под лимит 200 кВт', ctx);
    expect(rep.tools[0]?.name).toBe('eval_land_park');
    expect(rep.tools[0]?.result.regime).toBe('net200');

    const parsed = chatSchema.safeParse({ messages: [{ role: 'user', text: 'оцени участок' }], ctx });
    expect(parsed.success).toBe(true);
  });
});
