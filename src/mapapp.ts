import maplibregl, { type Map as MLMap, type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { CITY_IDS, TOUR_SECONDS, EXAMPLE_HOUSE, PITCH_DEG, slopeArea, CITIES, DISTRICTS, FOOTPRINTS, defaultAssumptions, toMap, AKIMAT_FACTS, NET_METERING_FACT, PRECIP_SOURCE, type CityId, type Assumption } from './config';
import { type PvYield as PvYieldT } from './calc';
import { solar, insulation, heatPump, rainwater, buildingPotential, plan, fmtYears, type SolarResult } from './calc';
import { layoutBest, polygonAreaM2, type LngLat } from './layout';
import { measureStats } from './geo';
import { rayPick, ringsOf, healRing, areaCentroid, pip, type Cand } from './pick';
import { sunAt, lightFromSun, shadowPolygon, shadowOnPlane, nightShade } from './sun';
import { roofModel, type RoofModel } from './roof';
import { roofMeshLayer } from './roofmesh';
import { buildRoof, rectOf, fromFrame, DEF_SPEC, type Panel as EdPanel } from './editor/model';
import { orientationFactor } from './layout';
import { intersection } from 'polyclip-ts';
import { encodeShare, decodeShare } from './share';
import { variants } from './calc';
import { liveYield, cachedYield, type YieldResult } from './pvgis';
import { explain, type ExplainFacts } from './ai';
import { api, errText, ApiError, STATUS, type Lead } from './api';
import { app, t, setCity } from './app';
import { openAssistant, assistantOpen, closeAssistant } from './assistant/chat';
import { mapPicker, pickerFoot } from './pages/picker';
import type { AsstCtx } from './assistant/tools';
import { gasPrice } from './config';
import { ic, hydrateIcons, esc, fmt, toast } from './ui';
import { windState, loadWind, windCalc, windView, wakeGeo, windParticles, turbineEl, toM, windGroupMasts, type WindCalc } from './wind/ui';
import { calcLandPark, fmtLandArea, LAND_PRESETS, type LandParkResult } from './land/model';
import { defaultLandState, landView } from './land/ui';
import { turbineMeshLayer } from './wind/turbinemesh';
import type { Obst } from './wind/model';
import { batteryCalc, lifetime25y, ecoEquivalents, akimatPilotSim } from './estimates';
import { loadWeatherNow, loadClimatePoint, instantSolarKw, type LiveWeatherNow, type ClimatePoint } from './weather';
import { readCart, cartSummary } from './shop/catalog';

// ---------- состояние карты ----------
const S = {
  tab: 'home',
  roof: null as LngLat[] | null, roofH: 4, roofSource: '',
  flat: true, panels: -1, maxPanels: 0, hasCoal: true,
  yield: null as YieldResult | null,
  drawing: false, drawPts: [] as LngLat[], drawTarget: 'auto' as 'auto' | 'roof' | 'land',
  sheetSnap: 'half' as 'peek' | 'half' | 'full',
  landRing: null as LngLat[] | null, landWind: null as any, land: defaultLandState(),
  mode3d: true, sat: false, person: false, showCoal: false,
  assumptions: [] as Assumption[],
  aspect: 0, layoutMode: '' as string, loading: false, anim: -1,
  sunOn: true, month: new Date().getMonth() + 1, hour: 13,
  akMin: 40, akMax: 300, showLeads: false, savedHouseId: '' as string,
  // v4: слои и инструменты карты
  pickId: '' as string, levels: 1, edit: null as null | { key: string; panels: EdPanel[]; rings: LngLat[][]; meanK: number; loss: number; kind: 'flat' | 'gable' | 'hip'; angle: number }, details: localStorage.getItem('ks-details') === '1', day: 21,
  district: '' as string, terrain: false, choro: false, osm: true, measuring: false, measPts: [] as LngLat[], layersOpen: false, fresh: false,
  // v5.3: масштаб акимата (district | city | view), симулятор пилота, АКБ и живая погода точки
  akScope: 'district' as 'district' | 'city' | 'view', pilotN: 100, pilotSub: 30, batKwh: 5,
  wxNow: null as LiveWeatherNow | null, clim: null as ClimatePoint | null,
};
const TERRAIN_DEFAULT: Record<string, boolean> = { almaty: true, 'ust-kamenogorsk': true }; // горные города — рельеф по умолчанию
S.terrain = !!TERRAIN_DEFAULT[app.city];
S.district = DISTRICTS[app.city][0].id;
const districtOf = (city: CityId, id: string) => DISTRICTS[city].find((d) => d.id === id) ?? DISTRICTS[city][0];
function loadAssumptions(city: CityId): Assumption[] {
  const saved = JSON.parse(localStorage.getItem('ks-assump-' + city) || '{}');
  return defaultAssumptions(city).map((a) => (saved[a.key] != null ? { ...a, value: saved[a.key] } : a));
}
S.assumptions = loadAssumptions(app.city);
const A = () => toMap(S.assumptions);
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const STYLE = { light: 'https://tiles.openfreemap.org/styles/liberty', dark: 'https://tiles.openfreemap.org/styles/dark' };
const empty = { type: 'FeatureCollection', features: [] } as any;

let map: MLMap | null = null;
let footprints: any = empty;
let fpKey = '';
let root: HTMLElement;

export function centroid(r: LngLat[]): LngLat { return [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length]; }

// ---------- монтирование ----------
export function showMap(q: URLSearchParams) {
  root = $('#mapwrap');
  root.hidden = false;
  root.classList.toggle('with-warn', app.lang === 'kk');
  if (!map) mount();
  else map.resize();
  const hid = q.get('house');
  if (q.get('tab')) S.tab = q.get('tab')!;
  if (S.tab === 'land' && !S.landRing) setTimeout(() => openLand(q.get('preset') || S.land.presetId), 120);
  if (q.get('city') && q.get('city') !== app.city && CITY_IDS.includes(q.get('city') as CityId)) switchCity(q.get('city') as CityId);
  const qd = q.get('district'); if (qd && DISTRICTS[app.city].some((d) => d.id === qd)) { const d = districtOf(app.city, qd); if (map) { loadFootprints(app.city, d.id); map.jumpTo({ center: d.center, zoom: 16.4, pitch: S.mode3d ? 55 : 0, bearing: -20 }); } else S.district = d.id; }
  if (hid) openSaved(hid);
  const sh = q.get('s'); if (sh) { const st = decodeShare(sh); if (st) applyShare(st); else toast('Ссылка повреждена'); }
  const setP = Number(q.get('setPanels') || 0);
  if (setP > 0 && S.roof) { S.panels = Math.min(S.maxPanels || setP, setP); }
  S.showLeads = q.get('leads') === '1';
  if (S.showLeads) S.tab = 'leads'; else if (S.tab === 'leads') S.tab = 'home';
  renderAll();
  if (q.get('openLead') === '1') {
    setTimeout(() => {
      if (!S.roof) selectExample({ zoom: 19.6, pitch: 60, bearing: -25 });
      setTimeout(() => { const lf = $('#leadForm'); if (lf) { lf.innerHTML = leadFormHtml(); hydrateIcons(); lf.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }, 450);
    }, 350);
  }
  if (S.showLeads) loadLeads().then((ls) => {
    if (!ls.length) toast('Заявок пока нет или нужно войти как монтажник');
    else if (map) { const lo = ls.map((l) => l.lon), la = ls.map((l) => l.lat); map.fitBounds([[Math.min(...lo) - 0.002, Math.min(...la) - 0.002], [Math.max(...lo) + 0.002, Math.max(...la) + 0.002]], { padding: 80, pitch: 45, duration: 0 } as any); }
  });
  if (q.get('demo') === '1') setTimeout(() => runTour(), 600);
}
function applyShare(st: ReturnType<typeof decodeShare> & {}) {
  if (st.c !== app.city) switchCity(st.c);
  S.flat = st.f; S.hasCoal = st.k; S.panels = st.p;
  if (st.u) { const a = S.assumptions.find((x) => x.key === 'monthlyUse'); if (a) a.value = st.u; }
  const c = centroid(st.r); map?.jumpTo({ center: c as any, zoom: 19.3, pitch: S.mode3d ? 60 : 0 });
  if (st.e) { const e = st.e; const roof = buildRoof(st.r, st.h, e.t, e.a); const panels: EdPanel[] = e.p.map(([face, u, v, rot], i) => ({ id: i + 1, face, u, v, rot }));
    S.edit = { key: `${st.r[0][0].toFixed(7)},${st.r[0][1].toFixed(7)}|${st.r.length}`, panels, rings: edRings(roof, panels), meanK: e.k, loss: e.l, kind: e.t, angle: e.a }; }
  selectRoof(st.r, st.h, 'из ссылки «Поделиться»', true);
}
function edRings(roof: ReturnType<typeof buildRoof>, panels: EdPanel[]): LngLat[][] { const sp = { ...DEF_SPEC, len: A().panelLen, wid: A().panelWid }; return panels.map((p) => { const f = roof.faces.find((x) => x.id === p.face); if (!f) return []; const r = rectOf(p, f, sp).map((q) => fromFrame(roof.frame, q)); return [...r, r[0]]; }).filter((r) => r.length); }
export function hideMap() { const r = $('#mapwrap'); if (r) r.hidden = true; }

function mount() {
  root.innerHTML = `
  <div id="map"></div>
  <div class="m-top">
    <div class="glass searchbox">${ic('search')}
      <input id="q" autocomplete="off" aria-label="Поиск адреса">
      <button class="btn ghost icon" id="gpsBtn" title="Где я (геолокация)" aria-label="Моё местоположение">${ic('locate')}</button>
      <select id="city" aria-label="Город">${CITY_IDS.map((c) => `<option value="${c}">${CITIES[c].name}</option>`).join('')}</select>
      <div class="glass sugg" id="sugg"></div>
    </div>
    <nav class="glass crumbs" id="crumbs" aria-label="Где я"></nav>
  </div>
  <div class="m-ctrls">
    <div class="glass grp seg2" role="group" aria-label="Вид карты">
      <button class="btn" id="m2d" title="Вид сверху (2D)">2D</button>
      <button class="btn" id="m3d" title="Объёмный вид (3D)">3D</button>
    </div>
    <div class="glass grp"><button class="btn more" id="layersBtn" title="Слои, инструменты, режимы" aria-label="Ещё: слои и инструменты" aria-expanded="false">${ic('layers')}<span>Ещё</span></button></div>
  </div>
  <div class="glass caption" id="caption" hidden role="status" aria-live="polite"></div>
  <div class="glass loading" id="loading" hidden>${ic('loader')}<span>Загрузка…</span></div>
  <div class="glass onb" id="onb" hidden></div>
  <div class="glass sunbar" id="sunbar">
    <button class="btn icon" id="sunPlay" title="Проиграть день" aria-label="Проиграть день">${ic('play')}</button>
    <div class="sb-main">
      <div class="sb-top">${ic('sun')}<b id="sunHourL">13:00</b><select id="sunMonth" aria-label="Месяц">${MONTHS_FULL.map((m, i) => `<option value="${i + 1}">21 ${m}</option>`).join('')}</select><span id="sunPosL" class="muted"></span></div>
      <input type="range" id="sunHour" min="4" max="22" step="0.25" value="13" aria-label="Время суток (UTC+5)">
    </div>
    <div class="sb-presets"><button data-sunp="now">Сейчас</button><button data-sunp="jun">21 июня</button><button data-sunp="dec">21 дек</button></div>
  </div>
  <div class="m-tools">
    <div class="glass" id="drawGrp"></div>
    <div class="glass legend" id="legend"></div>
  </div>
  <div id="night" aria-hidden="true"></div>
  <div id="person" hidden>${ic('person-standing')}</div>
  <div id="drawCrosshair" hidden aria-hidden="true"><span></span></div>
  <div class="glass pop" id="layersPop" hidden></div>
  <div class="glass measure" id="measureOut" hidden></div>
  <div class="hovtip" id="hovtip" hidden></div>
  <div class="glass sheet" id="sheet"><div class="grab" id="sheetGrab" role="button" tabindex="0" aria-label="Свернуть или развернуть панель"><span></span><small id="sheetHint">Свайп</small></div><div class="tabs" id="tabs"></div><div class="body" id="sbody"></div></div>`;

  map = new maplibregl.Map({
    container: 'map', style: STYLE[app.theme],
    center: CITIES[app.city].center, zoom: CITIES[app.city].zoom,
    pitch: 60, bearing: -20, maxPitch: 85,
    attributionControl: { compact: true },
    canvasContextAttributes: { preserveDrawingBuffer: true },
  } as any);
  (window as any).__map = map;
  map.on('style.load', addLayers);
  map.once('load', () => { if (innerWidth < 900) document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'); });
  map.on('rotate', () => { const c = $('#compassIc'); if (c) c.style.transform = `rotate(${-map!.getBearing()}deg)`; });
  map.on('pitchend', () => { S.mode3d = map!.getPitch() > 5; renderCtrls(); });
  map.on('click', onClick);
  map.on('mousemove', onHover);
  map.on('mouseout', () => clearHover());
  map.on('moveend', () => { autoDistrict(); renderCrumbs(); });
  map.on('dblclick', (e) => { if (S.drawing) { e.preventDefault(); finishDraw(); } });
  map.on('idle', () => { dedupe(); if (S.choro) refreshOsmChoro(); });
  map.on('moveend', () => { if (S.tab === 'akimat') { buildHeat(); refreshAkimatPanel(); } if (S.choro) refreshOsmChoro(); if (S.sunOn) scheduleShadows(); });
  root.addEventListener('click', onUiClick);
  root.addEventListener('input', onUiInput);
  root.addEventListener('change', onUiChange);
  root.addEventListener('toggle', (e) => { const d = e.target as HTMLDetailsElement; if (d.id === 'moreFold') { S.details = d.open; localStorage.setItem('ks-details', d.open ? '1' : '0'); } }, true);
  root.addEventListener('focusin', (e) => { if ((e.target as HTMLElement).id === 'q') showDistricts(); });
  document.addEventListener('click', (e) => { if (!(e.target as HTMLElement).closest('.searchbox')) $('#sugg')?.classList.remove('show'); });
  bindMobileSheet();
}

export function applyTheme() {
  if (!map) return;
  map.setStyle(STYLE[app.theme]);
}

const distCache = new Map<string, any>();
let cityFootprints: any = empty;
let cityFpLoaded = '';

function enrichFc(fc: any, city: CityId, distId: string) {
  const y1 = cachedYield(city, 30, 0).E_y; const a = A();
  (fc.features || []).forEach((f: any, idx: number) => {
    f.properties = f.properties || {};
    f.properties.h = f.properties.h ?? 4;
    f.properties.dist = distId;
    f.properties.gid = `${distId}:${f.properties.id ?? idx}`;
    const m2 = polygonAreaM2(f.geometry.coordinates[0].slice(0, -1));
    f.properties.m2 = Math.round(m2);
    f.properties.pot = Math.round(buildingPotential(m2, y1, a).kwh);
  });
  return fc;
}

async function fetchDistrictFc(city: CityId, d: typeof DISTRICTS[CityId][number]): Promise<any> {
  const ck = `${city}/${d.id}`;
  if (distCache.has(ck)) return distCache.get(ck);
  try {
    const fc = enrichFc(await (await fetch(d.file)).json(), city, d.id);
    distCache.set(ck, fc);
    return fc;
  } catch {
    return empty;
  }
}

/** Фоновая подгрузка всех спутниковых районов текущего города, чтобы потенциал крыш работал сразу во всех районах города. */
async function ensureCityFootprints(city: CityId) {
  if (cityFpLoaded === city && cityFootprints.features?.length) return;
  const all = await Promise.all(DISTRICTS[city].map((d) => fetchDistrictFc(city, d)));
  if (app.city !== city) return;
  const feats: any[] = [];
  for (const fc of all) if (fc?.features) feats.push(...fc.features);
  cityFootprints = { type: 'FeatureCollection', features: feats };
  cityFpLoaded = city;
  (map?.getSource('ms') as GeoJSONSource | undefined)?.setData(cityFootprints);
  if (S.tab === 'akimat' && S.akScope !== 'district') { buildHeat(); refreshAkimatPanel(); }
}

/** Ленивая загрузка вырезки Microsoft по районам (v4) + фоновое объединение всех районов города (v5.3). */
async function loadFootprints(city: CityId, districtId = S.district) {
  const d = districtOf(city, districtId); const key = `${city}/${d.id}`;
  if (fpKey === key) return;
  fpKey = key; S.district = d.id;
  const fc = await fetchDistrictFc(city, d);
  if (fpKey !== key) return; // пока грузили, пользователь ушёл в другой район
  footprints = fc;
  precomputed = !!footprints.kun_shatyr_dedup; // дубли OSM и улицы посчитаны заранее (scripts/precompute-dedup.mjs) — цифры не зависят от тайлов
  (map?.getSource('ms') as GeoJSONSource | undefined)?.setData(cityFpLoaded === city && cityFootprints.features?.length ? cityFootprints : footprints);
  setOsmFilter();
  dedupDone = false; clearHover();
  if (S.tab === 'akimat') { buildHeat(); refreshAkimatPanel(); }
  renderCrumbs();
  void ensureCityFootprints(city);
}
/** Район под центром карты (bbox с запасом ≈300 м) — для ленивой подгрузки и хлебных крошек. */
function districtAtCenter(): typeof DISTRICTS[CityId][number] | null {
  if (!map) return null; const c = map.getCenter(); const pad = 0.004;
  return DISTRICTS[app.city].find((d) => c.lng >= d.bbox[0] - pad && c.lng <= d.bbox[2] + pad && c.lat >= d.bbox[1] - pad && c.lat <= d.bbox[3] + pad) ?? null;
}
function autoDistrict() {
  if (!map || tourOn || map.getZoom() < 14) return;
  const d = districtAtCenter(); if (d && d.id !== S.district) { setLoading(true, `Загружаем район «${d.name}»…`); loadFootprints(app.city, d.id).finally(() => setLoading(false)); }
}

function themeColors() {
  return app.theme === 'dark'
    ? { ms: '#3b4a66', osm: '#2a3448', sel: '#EE9B0F', panel: '#60a5fa' }
    : { ms: '#ead9bd', osm: '#d9dde3', sel: '#EE9B0F', panel: '#1d3b8b' };
}

async function addLayers() {
  const m = map!;
  const c = themeColors();
  try { (m as any).setSky(app.theme === 'dark' ? { 'sky-color': '#0b1630', 'horizon-color': '#1e293b', 'fog-color': '#0a0f1c', 'sky-horizon-blend': 0.5, 'horizon-fog-blend': 0.5, 'fog-ground-blend': 0.8 } : { 'sky-color': '#9cc7f0', 'horizon-color': '#e8f1fb', 'fog-color': '#e8f1fb', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.8 }); } catch { /* */ }
  if (m.getLayer('building-3d')) m.setLayoutProperty('building-3d', 'visibility', 'none');
  const firstSymbol = m.getStyle().layers.find((l) => l.type === 'symbol')?.id;
  m.addSource('sat', { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 19, attribution: 'Спутник: Esri, Maxar, Earthstar Geographics (только демо)' });
  m.addLayer({ id: 'sat', type: 'raster', source: 'sat', layout: { visibility: S.sat ? 'visible' : 'none' } }, firstSymbol);
  // v4: рельеф — открытые тайлы высот Terrarium (Mapzen/AWS Open Data), без ключа
  m.addSource('dem', { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 256, maxzoom: 15, attribution: 'Рельеф: Mapzen Terrain Tiles (AWS Open Data)' } as any);
  // отдельный источник для 3D-рельефа (MapLibre советует не делить источник с hillshade)
  m.addSource('dem3d', { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 256, maxzoom: 14, attribution: 'Рельеф: Mapzen Terrain Tiles (AWS Open Data)' } as any);
  m.addLayer({ id: 'hills', type: 'hillshade', source: 'dem', layout: { visibility: S.terrain ? 'visible' : 'none' }, paint: { 'hillshade-exaggeration': app.theme === 'dark' ? 0.2 : 0.35, 'hillshade-shadow-color': app.theme === 'dark' ? '#000000' : '#5b6475', 'hillshade-highlight-color': app.theme === 'dark' ? '#334155' : '#ffffff' } } as any, firstSymbol);
  applyTerrain();
  // свой слой OSM-объёмов (одинаковый для светлой и тёмной темы); внутри вырезки Microsoft — скрыт, чтобы не было дублей
  m.addLayer({ id: 'osm-3d', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', minzoom: 13,
    paint: { 'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 5], 6, c.osm, 20, app.theme === 'dark' ? '#3b4a61' : '#cfd6e0', 60, app.theme === 'dark' ? '#475a78' : '#b8c3d3'], 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 5], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': 0.9 } } as any);
  m.addSource('shadows', { type: 'geojson', data: empty });
  m.addLayer({ id: 'shadows', type: 'fill', source: 'shadows', paint: { 'fill-color': app.theme === 'dark' ? '#000' : '#1e293b', 'fill-opacity': app.theme === 'dark' ? 0.45 : 0.38 } }, 'osm-3d');
  // v5.3: хороплет солнечного потенциала для ВСЕХ зданий города (OpenStreetMap вне/рядом с районами Microsoft)
  m.addSource('osm-choro', { type: 'geojson', data: empty });
  m.addLayer({
    id: 'osm-choro', type: 'fill-extrusion', source: 'osm-choro', layout: { visibility: S.choro ? 'visible' : 'none' },
    paint: {
      'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'pot'], 0], 6000, '#fef9c3', 14000, '#fde047', 22000, '#EE9B0F', 32000, '#ea580c'] as any,
      'fill-extrusion-height': ['coalesce', ['get', 'h'], 5],
      'fill-extrusion-base': ['coalesce', ['get', 'b'], 0],
      'fill-extrusion-opacity': 0.94,
    } as any,
  });
  m.addSource('ms', { type: 'geojson', data: cityFpLoaded === app.city && cityFootprints.features?.length ? cityFootprints : footprints, promoteId: 'gid', attribution: 'Контуры: Microsoft Global ML Building Footprints (ODbL)' } as any);
  m.addLayer({ id: 'ms-3d', type: 'fill-extrusion', source: 'ms', filter: ['!=', ['get', 'dup'], 1], paint: { 'fill-extrusion-color': msColor() as any, 'fill-extrusion-height': ['coalesce', ['get', 'h'], 4], 'fill-extrusion-opacity': 0.96, 'fill-extrusion-color-transition': { duration: 300 } } as any });
  m.addLayer({ id: 'ms-line', type: 'line', source: 'ms', minzoom: 16, filter: ['!=', ['get', 'dup'], 1], paint: { 'line-color': app.theme === 'dark' ? '#64748b' : '#b7a58c', 'line-width': 0.8, 'line-opacity': 0.42 } } as any);
  m.setLayoutProperty('osm-3d', 'visibility', S.osm ? 'visible' : 'none');
  m.addSource('hov', { type: 'geojson', data: empty });
  m.addLayer({ id: 'hov-3d', type: 'fill-extrusion', source: 'hov', paint: { 'fill-extrusion-color': app.theme === 'dark' ? '#fcd34d' : '#fbbf24', 'fill-extrusion-height': ['coalesce', ['get', 'h'], 4], 'fill-extrusion-base': ['coalesce', ['get', 'b'], 0], 'fill-extrusion-opacity': 0.85 } } as any);
  m.addSource('sel', { type: 'geojson', data: empty });
  m.addLayer({ id: 'sel-halo', type: 'line', source: 'sel', paint: { 'line-color': '#EE9B0F', 'line-width': 10, 'line-blur': 8, 'line-opacity': 0.75 } });
  m.addLayer({ id: 'sel-3d', type: 'fill-extrusion', source: 'sel', paint: { 'fill-extrusion-color': ['case', ['==', ['get', 'pitched'], 1], app.theme === 'dark' ? '#9c7e5e' : '#e8d9bd', c.sel] as any, 'fill-extrusion-height': ['coalesce', ['get', 'h'], 4], 'fill-extrusion-opacity': 0.96 } });
  m.addSource('roof3d', { type: 'geojson', data: empty });
  m.addLayer({ id: 'roof3d', type: 'fill-extrusion', source: 'roof3d', paint: { 'fill-extrusion-color': ['case', ['==', ['get', 'sh'], 1], app.theme === 'dark' ? '#5b2a12' : '#8a3d14', app.theme === 'dark' ? '#9a4a1c' : '#c2602a'], 'fill-extrusion-base': ['coalesce', ['get', 'b'], 0], 'fill-extrusion-height': ['coalesce', ['get', 'h'], 4], 'fill-extrusion-opacity': 1 } } as any);
  m.addSource('roofshade', { type: 'geojson', data: empty });
  m.addLayer({ id: 'roofshade', type: 'fill-extrusion', source: 'roofshade', paint: { 'fill-extrusion-color': '#0f172a', 'fill-extrusion-base': ['coalesce', ['get', 'b'], 0], 'fill-extrusion-height': ['coalesce', ['get', 'h'], 4], 'fill-extrusion-opacity': 0.45 } } as any);
  m.addSource('panels', { type: 'geojson', data: empty });
  m.addLayer({ id: 'panels-3d', type: 'fill-extrusion', source: 'panels', paint: { 'fill-extrusion-color': ['case', ['==', ['get', 'sh'], 1], app.theme === 'dark' ? '#1e3a8a' : '#0b1a42', c.panel], 'fill-extrusion-base': ['coalesce', ['get', 'b'], 0], 'fill-extrusion-height': ['coalesce', ['get', 'h'], 4], 'fill-extrusion-opacity': 1 } });
  m.addSource('landlot', { type: 'geojson', data: empty });
  m.addLayer({ id: 'landlot-fill', type: 'fill', source: 'landlot', paint: { 'fill-color': '#E8912A', 'fill-opacity': app.theme === 'dark' ? 0.12 : 0.10 } });
  m.addLayer({ id: 'landlot-line', type: 'line', source: 'landlot', paint: { 'line-color': '#E8912A', 'line-width': 2.6, 'line-dasharray': [3, 1.5] } });
  m.addSource('landtables', { type: 'geojson', data: empty });
  m.addLayer({ id: 'landtables-3d', type: 'fill-extrusion', source: 'landtables', paint: { 'fill-extrusion-color': app.theme === 'dark' ? '#2563eb' : '#18367a', 'fill-extrusion-base': 0.7, 'fill-extrusion-height': 2.8, 'fill-extrusion-opacity': 0.96 } });
  mesh = roofMeshLayer(m); m.addLayer(mesh); (window as any).__mesh = mesh;
  turbMesh = turbineMeshLayer(m); m.addLayer(turbMesh); (window as any).__turbMesh = turbMesh;
  m.addSource('draw', { type: 'geojson', data: empty });
  m.addLayer({ id: 'draw-line', type: 'line', source: 'draw', paint: { 'line-color': '#EE9B0F', 'line-width': 3, 'line-dasharray': [2, 1] } });
  m.addLayer({ id: 'draw-pt', type: 'circle', source: 'draw', filter: ['==', '$type', 'Point'], paint: { 'circle-radius': 6, 'circle-color': '#fff', 'circle-stroke-color': '#EE9B0F', 'circle-stroke-width': 3 } });
  m.addSource('measure', { type: 'geojson', data: empty });
  m.addLayer({ id: 'measure-fill', type: 'fill', source: 'measure', filter: ['==', '$type', 'Polygon'], paint: { 'fill-color': '#13202F', 'fill-opacity': 0.15 } });
  m.addLayer({ id: 'measure-line', type: 'line', source: 'measure', filter: ['==', '$type', 'LineString'], paint: { 'line-color': '#13202F', 'line-width': 3 } });
  m.addLayer({ id: 'measure-pt', type: 'circle', source: 'measure', filter: ['==', '$type', 'Point'], paint: { 'circle-radius': 5, 'circle-color': '#fff', 'circle-stroke-color': '#13202F', 'circle-stroke-width': 3 } });
  m.addSource('heat', { type: 'geojson', data: empty });
  m.addLayer({ id: 'heat', type: 'heatmap', source: 'heat', layout: { visibility: 'none' }, paint: {
    'heatmap-weight': ['interpolate', ['linear'], ['coalesce', ['get', 'w'], 0], 0, 0, 1, 1], 'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 13, 12, 17, 40], 'heatmap-opacity': 0.75,
    'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(0,0,0,0)', 0.2, '#fde68a', 0.5, '#EE9B0F', 0.8, '#dc2626', 1, '#7f1d1d'] } });
  m.addSource('coal', { type: 'geojson', data: empty });
  m.addLayer({ id: 'coal', type: 'circle', source: 'coal', layout: { visibility: 'none' }, paint: { 'circle-radius': 3, 'circle-color': app.theme === 'dark' ? '#e2e8f0' : '#111827', 'circle-opacity': 0.75 } });
  m.addSource('leads', { type: 'geojson', data: empty });
  m.addSource('wake', { type: 'geojson', data: empty });
  m.addLayer({ id: 'wake-fill', type: 'fill', source: 'wake', filter: ['==', '$type', 'Polygon'], layout: { visibility: 'none' }, paint: { 'fill-color': app.theme === 'dark' ? '#9AA3AE' : '#1B2A4A', 'fill-opacity': 0.09 } });
  m.addLayer({ id: 'wake-line', type: 'line', source: 'wake', layout: { visibility: 'none' }, paint: { 'line-color': app.theme === 'dark' ? '#F2ECE1' : '#1B2A4A', 'line-width': ['case', ['has', 'ring150'], 1.5, 0.8], 'line-dasharray': [3, 2], 'line-opacity': 0.6 } });
  m.addLayer({ id: 'leads', type: 'circle', source: 'leads', layout: { visibility: 'none' }, paint: { 'circle-radius': 9, 'circle-color': '#D9820A', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } });
  fpKey = ''; setLoading(true, 'Загружаем контуры домов…'); await loadFootprints(app.city, S.district); setLoading(false);
  applySun();
  (window as any).__ready = true;
  renderAll();
  onboarding();
}

// ---------- v3: солнце, освещение и тени ----------
function sunDate(): Date { const h = Math.floor(S.hour), mi = Math.round((S.hour - h) * 60); return new Date(Date.UTC(2026, S.month - 1, S.day, h - 5, mi)); } // местное время Казахстана (UTC+5)
function applySun() {
  if (!map) return;
  // точка расчёта — выбранный дом (если есть), иначе центр карты
  const c = S.roof ? centroid(S.roof) : (map.getCenter().toArray() as LngLat);
  const sp = sunAt(sunDate(), c[1], c[0]);
  const l = lightFromSun(sp);
  try { map.setLight(S.sunOn ? { anchor: 'map', position: l.position, intensity: l.intensity, color: sp.altitude < 10 ? '#ffc58a' : '#ffffff' } : { anchor: 'viewport', position: [1.15, 210, 30], intensity: 0.5, color: '#ffffff' }); } catch { /* */ }
  (window as any).__sun = sp;
  // ночью сцена темнее, на закате — теплее (только когда включено «Солнце и тени»)
  const n = S.sunOn ? nightShade(sp.altitude) : { dark: 0, warm: 0 };
  const ov = $('#night'); if (ov) { ov.style.background = n.dark > 0.01 ? `rgba(8,14,32,${n.dark})` : n.warm > 0.01 ? `rgba(255,140,40,${n.warm})` : 'transparent'; }
  buildShadows(sp);
}
let shTimer: any;
function scheduleShadows() { clearTimeout(shTimer); shTimer = setTimeout(applySun, 250); }
let roofShade: LngLat[][] = [];
function buildShadows(sp: { azimuth: number; altitude: number }) {
  if (!map?.getSource('shadows')) return;
  roofShade = [];
  if (!S.sunOn || sp.altitude <= 1 || map.getZoom() < 15.5) { setData('shadows', empty); setData('roofshade', empty); if (S.roof) updateRoofLayers(compute().rings); return; }
  const c = map.getCenter(); const rad = 0.004; const out: any[] = [];
  const near = (r: LngLat[]) => Math.abs(r[0][0] - c.lng) < rad * 1.6 && Math.abs(r[0][1] - c.lat) < rad;
  const roofC = S.roof ? centroid(S.roof) : null;
  const nearRoof = (r: LngLat[]) => !!roofC && Math.abs(r[0][0] - roofC[0]) < 0.0025 && Math.abs(r[0][1] - roofC[1]) < 0.0016;
  const same = (r: LngLat[]) => !!S.roof && Math.abs(centroid(r)[0] - roofC![0]) < 2e-6 && Math.abs(centroid(r)[1] - roofC![1]) < 2e-6;
  const onRoof: LngLat[][] = [];
  const addRoof = (r: LngLat[], h: number) => { if (!S.roof || same(r) || !nearRoof(r)) return; const sh = shadowOnPlane(r, h, roofMidH(), sp); if (sh) onRoof.push(sh); };
  for (const f of footprints.features) {
    if (f.properties.dup) continue; const r = f.geometry.coordinates[0].slice(0, -1); if (!near(r)) continue;
    const h = f.properties.h || 4;
    const sh = shadowPolygon(r, h, sp); if (sh) out.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [sh] } });
    addRoof(r, h);
    if (out.length > 2500) break;
  }
  for (const f of map.queryRenderedFeatures({ layers: ['osm-3d'] } as any)) {
    const h = Number((f.properties as any).render_height ?? 5);
    for (const r of ringsOf(f.geometry)) { if (!near(r)) continue; const sh = shadowPolygon(r, h, sp); if (sh) out.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [sh] } }); addRoof(r, h); }
    if (out.length > 4000) break;
  }
  if (S.roof) { const sh = shadowPolygon(S.roof, lastModel?.ridgeH ?? S.roofH, sp); if (sh) out.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [sh] } }); }
  setData('shadows', { type: 'FeatureCollection', features: out });
  // тень соседей на крыше выбранного дома (пересечение с контуром крыши)
  if (S.roof && onRoof.length) {
    const roof = [[...S.roof, S.roof[0]].map(([x, y]) => [x, y] as [number, number])];
    for (const sh of onRoof) { try { for (const poly of intersection(roof as any, [sh.map(([x, y]) => [x, y] as [number, number])] as any) as any) roofShade.push(poly[0].slice(0, -1)); } catch { /* */ } }
  }
  setData('roofshade', { type: 'FeatureCollection', features: (S.flat ? roofShade : []).map((r) => ({ type: 'Feature', properties: { b: S.roofH + 0.02, h: S.roofH + 0.06 }, geometry: { type: 'Polygon', coordinates: [[...r, r[0]]] } })) });
  if (S.roof) updateRoofLayers(compute().rings);
  syncSunUi();
}
/** Доля панелей в тени соседей в выбранный момент (центр панели в тени). */
function shadedShare(rings: LngLat[][]): number { if (!rings.length || !roofShade.length) return 0; let n = 0; for (const r of rings) { const c = centroid(r.slice(0, -1)); if (roofShade.some((sh) => pip(c, sh))) n++; } return n / rings.length; }
function setLoading(on: boolean, text = 'Загрузка…') { const el = $('#loading'); if (!el) return; el.hidden = !on; el.querySelector('span')!.textContent = text; hydrateIcons(); }

function onboarding() {
  if (innerWidth <= 960 || localStorage.getItem('ks-onb') || new URLSearchParams(location.hash.split('?')[1] || '').get('demo') === '1') return;
  const el = $('#onb');
  el.innerHTML = `<button class="btn ghost icon onb-x" id="onbOk" aria-label="Закрыть">${ic('x')}</button><b>${ic('compass')} Как работать с картой</b>
    <ol class="steps"><li><span>1</span><div><b>Найдите дом</b><small>адрес в поиске или просто приблизьте карту</small></div></li>
    <li><span>2</span><div><b>Нажмите на крышу</b><small>подойдёт любое здание — выбирается именно то, что под курсором</small></div></li>
    <li><span>3</span><div><b>Смотрите цифры</b><small>экономия, окупаемость, панели, CO₂ — и заявка монтажнику</small></div></li></ol>
    <div style="display:flex;gap:8px"><button class="btn sm pri" id="onbOk2">Понятно</button><button class="btn sm" id="onbTour">${ic('play')} Демо-тур</button></div>`;
  el.hidden = false; hydrateIcons();
}
function setOsmFilter() {
  if (!map?.getLayer('osm-3d')) return;
  map.setFilter('osm-3d', ['!', ['has', 'hide_3d']] as any);
  if (map.getLayer('ms-3d')) map.setFilter('ms-3d', ['!=', ['get', 'dup'], 1] as any);
}

// Дедупликация: если центр контура Microsoft лежит внутри здания OSM — контур MS скрываем (OSM даёт высоту),
// Microsoft «дорисовывает» только те дома, которых нет в OSM.
let dedupDone = false;
let precomputed = false;
function dedupe() {
  if (precomputed) { dedupDone = true; (window as any).__dedup = footprints.kun_shatyr_dedup.dup; return; }
  if (!map || dedupDone || !footprints.features.length || map.getZoom() < 14) return;
  const osm = map.querySourceFeatures('openmaptiles', { sourceLayer: 'building' });
  if (!osm.length) return;
  const cell = 0.002; const grid = new Map<string, any[]>();
  for (const f of osm) {
    const g: any = f.geometry; const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    const h = Number((f.properties as any).render_height ?? 4);
    for (const poly of polys) { // OpenMapTiles на z14 склеивает дома в MultiPolygon — разбираем каждый
      const ring = poly[0]; const c = centroid(ring); const k = `${Math.floor(c[0] / cell)},${Math.floor(c[1] / cell)}`;
      (grid.get(k) || grid.set(k, []).get(k)!).push({ ring, h });
    }
  }
  let n = 0;
  for (const f of footprints.features) {
    const c = centroid(f.geometry.coordinates[0].slice(0, -1));
    const kx = Math.floor(c[0] / cell), ky = Math.floor(c[1] / cell);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const o of grid.get(`${kx + dx},${ky + dy}`) || []) {
      if (!f.properties.dup && pip(c, o.ring)) { f.properties.dup = 1; f.properties.h = o.h; n++; }
    }
  }
  dedupDone = true;
  if (n) (map.getSource('ms') as GeoJSONSource).setData(footprints);
  (window as any).__dedup = n;
}

function setData(id: string, d: any) { (map?.getSource(id) as GeoJSONSource | undefined)?.setData(d); }

// ---------- выбор крыши ----------
/** v4.1: здание под курсором — то, которое видно (луч из камеры через призмы), а не ближайшее/первое. */
export function pickBuilding(pt: { x: number; y: number }, heal = true, at?: LngLat): (Cand & { levels?: number; kind?: string }) | null {
  const m = map!; const layers = ['ms-3d', 'osm-3d'].filter((l) => m.getLayer(l) && m.getLayoutProperty(l, 'visibility') !== 'none');
  const q: any = at ? [[pt.x - 40, pt.y - 40], [pt.x + 40, pt.y + 40]] : [pt.x, pt.y];
  const feats = m.queryRenderedFeatures(q, { layers });
  if (!feats.length) return null;
  const cands: Cand[] = [];
  for (const f of feats) {
    const isMs = f.layer.id === 'ms-3d'; const pr: any = f.properties || {};
    const h = isMs ? Number(pr.h) || 4 : Number(pr.render_height ?? 5) || 5; const base = isMs ? 0 : Number(pr.render_min_height ?? 0) || 0;
    for (const r of ringsOf(f.geometry)) cands.push({ ring: r, h, base, src: isMs ? 'ms' : 'osm', id: isMs ? pr.id : (f.id as any), props: pr });
  }
  const tr: any = (m as any).transform;
  const g = m.unproject([pt.x, pt.y] as any); const ground: LngLat = [g.lng, g.lat];
  let i = -1;
  if (at) { i = cands.findIndex((c) => pip(at, c.ring)); if (i < 0) return null; } // поиск по адресу: здание, в котором лежит точка адреса
  else try {
    const cam = tr.getCameraLngLat(); const elev = (m as any).queryTerrainElevation?.(g) ?? 0;
    i = rayPick(cands, ground, [cam.lng, cam.lat], tr.getCameraAltitude() - (elev || 0));
  } catch { /* */ }
  if (i < 0) i = cands.findIndex((c) => pip(ground, c.ring));
  if (i < 0) i = 0; // MapLibre уже отсортировал по глубине — первое видимое здание
  const c = cands[i];
  if (heal && c.src === 'osm' && c.id != null) { // куски одного здания на границе тайлов → одно кольцо
    const parts: LngLat[][] = [];
    for (const f of m.querySourceFeatures('openmaptiles', { sourceLayer: 'building' })) if (f.id === c.id) parts.push(...ringsOf(f.geometry));
    const inner = areaCentroid(c.ring); const touching = parts.filter((r) => r.some((p) => c.ring.some((q) => Math.abs(p[0] - q[0]) < 2e-6 && Math.abs(p[1] - q[1]) < 2e-6)) || pip(inner, r));
    const healed = touching.length > 1 ? healRing(touching, pip(inner, c.ring) ? inner : c.ring[0]) : null;
    if (healed && healed.length >= 3) c.ring = healed;
  }
  const levels = Number(c.props?.levels ?? c.props?.['building:levels']) || Math.round(c.h / 3) || 1;
  return { ...c, levels };
}
(window as any).__pick = (x: number, y: number) => { const r = pickBuilding({ x, y }); return r && { id: r.id, src: r.src, h: r.h, ring: r.ring }; };

/** Выбрать здание в точке (результат поиска по адресу); если контура нет — подсказать «обвести вручную». */
function selectAt(ll: LngLat) {
  if (!map) return; const pt = map.project(ll as any); const hit = pickBuilding(pt, true, ll);
  if (!hit) { toast('По этому адресу нет контура здания в данных. Нажмите на дом на карте или обведите крышу: «Ещё» → «Обвести крышу».'); return; }
  selectRoof(hit.ring, hit.h || 4, hit.src === 'ms' ? 'контур Microsoft ML Footprints (нейросеть по спутнику)' : 'контур OpenStreetMap', false, true, hit);
}
(window as any).__selectAt = selectAt;
// ---------- v5: «Моя крыша» — 3D-редактор (three.js грузится только по кнопке) ----------
let edOpen = false;
async function openRoofEditor() {
  if (!S.roof || !map || edOpen) return; edOpen = true;
  const ring = S.roof; const c = centroid(ring); const lay = getLayout();
  const kind: 'flat' | 'gable' | 'hip' = S.flat ? 'flat' : (lastModel?.kind === 'hip' ? 'hip' : 'gable');
  // соседи в радиусе ≈90 м: контуры Microsoft + объёмы OSM из тайлов
  const nb: { ring: LngLat[]; h: number }[] = []; const near = (r: LngLat[]) => Math.abs(r[0][0] - c[0]) < 0.0013 && Math.abs(r[0][1] - c[1]) < 0.0008;
  const same = (r: LngLat[]) => { const q = centroid(r); return Math.abs(q[0] - c[0]) < 3e-6 && Math.abs(q[1] - c[1]) < 3e-6; };
  for (const f of footprints.features) { if (f.properties.dup) continue; const r = f.geometry.coordinates[0].slice(0, -1); if (near(r) && !same(r)) nb.push({ ring: r, h: f.properties.h || 4 }); }
  for (const f of map.querySourceFeatures('openmaptiles', { sourceLayer: 'building' })) { const h = Number((f.properties as any).render_height ?? 5); for (const r of ringsOf(f.geometry)) if (near(r) && !same(r) && !pip(c, r)) nb.push({ ring: r, h }); if (nb.length > 400) break; }
  // кинематографичный подлёт: облёт и наклон, затем 3D-сцена дома
  document.body.classList.add('ed-fly');
  await new Promise<void>((res) => { map!.easeTo({ center: c as any, zoom: 20.2, pitch: 68, bearing: map!.getBearing() + 70, duration: 1500, easing: (t) => t * t * (3 - 2 * t) }); setTimeout(res, 1450); });
  const { openEditor } = await import('./editor/scene');
  const host = $('#mapwrap') ?? root!;
  const street = nearestStreet(c);
  openEditor({ host, ring, eave: S.roofH, kind, angleDeg: kind === 'flat' ? 0 : lay.angleDeg, neighbors: nb, lat: c[1], lon: c[0], base: southYield(), a: A(), month: S.month, hour: S.hour,
    title: `${street || 'Мой дом'} · ${fmt(polygonAreaM2(ring))} м²`, initial: editActive() ? S.edit!.panels : undefined,
    explain: async (facts) => { try { const hj = await fetch('/api/v1/health').then((r) => r.json()).catch(() => ({})); if (!hj.ai) return null; const r = await fetch('/api/explain', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'layout', facts, lang: app.lang }) }); if (!r.ok) return null; const j = await r.json(); return j.text || null; } catch { return null; } },
    onSave: (r) => { S.edit = { key: roofKey(), panels: r.panels, rings: r.rings, meanK: r.meanK, loss: r.shadeLoss, kind, angle: kind === 'flat' ? 0 : lay.angleDeg }; S.panels = r.panels.length; renderAll(); },
    onClose: () => { edOpen = false; document.body.classList.remove('ed-fly'); renderAll(); } });
}
(window as any).__openEditor = openRoofEditor;
function onClick(e: maplibregl.MapMouseEvent) {
  if (S.tab === 'wind') { W.mast = [e.lngLat.lng, e.lngLat.lat]; windObs = gatherObs(W.mast); renderAll(); return; }
  if (S.drawing) { S.drawPts.push([e.lngLat.lng, e.lngLat.lat]); drawPreview(); return; }
  if (S.measuring) { S.measPts.push([e.lngLat.lng, e.lngLat.lat]); renderMeasure(); return; }
  const hit = pickBuilding(e.point);
  if (!hit) { if (map!.getZoom() >= 16) toast('Здесь нет контура здания в данных. Нажмите на соседний дом или обведите крышу: «Ещё» → «Обвести крышу».'); return; }
  clearHover(); // подсказка наведения не висит поверх выбранного дома
  selectRoof(hit.ring, hit.h || 4, hit.src === 'ms' ? 'контур Microsoft ML Footprints (нейросеть по спутнику)' : 'контур OpenStreetMap', false, true, hit);
  const ring = [...hit.ring, hit.ring[0]];
  // плавный подлёт к выбранному дому (только при клике пользователя, не в демо-туре)
  if (!tourOn) map!.easeTo({ center: centroid(ring.slice(0, -1)) as any, zoom: Math.max(map!.getZoom(), 18.6), pitch: S.mode3d ? Math.max(map!.getPitch(), 55) : 0, duration: 900, padding: innerWidth > 900 ? { right: 420, top: 0, bottom: 0, left: 0 } : { bottom: innerHeight * 0.45, top: 0, left: 0, right: 0 }, essential: true } as any);
}
function drawPreview() {
  const pts = S.drawPts;
  const feats: any[] = pts.map((p) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: p }, properties: {} }));
  if (pts.length > 1) feats.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: [...pts, pts[0]] }, properties: {} });
  setData('draw', { type: 'FeatureCollection', features: feats });
  renderCtrls();
}
function finishDraw() {
  const pts = [...S.drawPts];
  const target = S.drawTarget;
  S.drawing = false; S.drawPts = []; S.drawTarget = 'auto'; setData('draw', empty); renderCtrls();
  if (pts.length < 3) return;
  const m2 = polygonAreaM2(pts);
  if (target === 'land' || (target === 'auto' && m2 >= 600)) {
    applyCustomLand(pts);
    return;
  }
  selectRoof(pts, 4, 'обведено вручную (высота — оценка 4 м)');
}
async function selectRoof(ring: LngLat[], h: number, src: string, keepPanels = false, grow = true, hit?: { id: any; src: string; levels?: number }) {
  const ob = $('#onb'); if (ob) ob.hidden = true;
  S.pickId = hit ? `${hit.src}:${hit.id}` : ''; S.levels = hit?.levels ?? Math.max(1, Math.round(h / 3));
  // клик по частному дому (≤300 м², до 2 этажей) — по умолчанию скатная крыша, как у большинства домов частного сектора; многоэтажки — плоская
  if (hit) S.flat = !(polygonAreaM2(ring) <= 300 && S.levels <= 2 && h <= 9);
  // дом в другом городе (карту увели вручную) — тарифы и PVGIS берём для того города, где дом
  { const c0 = centroid(ring); let best: CityId | null = null, bd = 0.6; for (const id of CITY_IDS) { const cc = CITIES[id].center; const d = Math.hypot(cc[0] - c0[0], cc[1] - c0[1]); if (d < bd) { bd = d; best = id; } }
    if (best && best !== app.city) { setCity(best); S.district = DISTRICTS[best][0].id; const sel = $<HTMLSelectElement>('#city'); if (sel) sel.value = best; } }
  S.roof = ring; S.roofH = h; S.roofSource = src; if (!keepPanels) S.panels = -1; S.savedHouseId = ''; S.fresh = true; setTimeout(() => { S.fresh = false; }, 900);
  layoutCache = null;
  const lay = getLayout();
  S.yield = cachedYield(app.city, 30, lay.aspectDeg); S.tab = 'home';
  const cHouse = centroid(ring);
  S.wxNow = null; S.clim = null;
  renderAll();
  // Сохраняем контекст дома для встроенного магазина (#/shop)
  try {
    const comp = compute();
    sessionStorage.setItem('ks-house-ctx', JSON.stringify({
      city: app.city, title: `${nearestStreet(cHouse) || 'Выбранный дом'}, ${CITIES[app.city].name}`,
      roofM2: Math.round(comp.area), maxPanels: S.maxPanels, panels: S.panels, hasCoal: S.hasCoal,
    }));
  } catch { /* */ }
  // Живая метеосводка и климат Open-Meteo для точных координат дома (фоново)
  void Promise.all([loadWeatherNow(cHouse[1], cHouse[0]), loadClimatePoint(cHouse[1], cHouse[0], app.city)]).then(([wx, cl]) => {
    if (S.roof && Math.abs(centroid(S.roof)[0] - cHouse[0]) < 1e-6) {
      S.wxNow = wx; S.clim = cl;
      if (S.tab === 'home' || S.tab === 'measures') renderAll();
    }
  });
  if (grow) growPanels();
  scheduleShadows();
  await refetchYield();
}
async function refetchYield() {
  if (!S.roof) return;
  const c = centroid(S.roof); const asp = getLayout().aspectDeg;
  S.loading = true; setLoading(true, 'Считаем выработку по PVGIS…');
  const y = await liveYield(c[1], c[0], 30, A().pvLoss, app.city, asp);
  S.loading = false; setLoading(false);
  if (S.roof && centroid(S.roof)[0] === c[0]) { S.yield = y; renderAll(); }
}
// Анимация: панели «вырастают» на крыше по одной
let growRaf = 0;
export function growPanels(ms = 1600): Promise<void> {
  cancelAnimationFrame(growRaf);
  return new Promise((res) => {
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms); S.anim = k;
      updateRoofLayers(compute().rings);
      if (k < 1) growRaf = requestAnimationFrame(step); else { S.anim = -1; updateRoofLayers(compute().rings); res(); }
    };
    growRaf = requestAnimationFrame(step);
  });
}
let layoutCache: { key: string; v: ReturnType<typeof layoutBest> } | null = null;
function getLayout() {
  const a = A();
  const key = `${S.flat}|${a.panelLen}|${a.panelWid}|${a.setback}|${a.rowPitch}|${S.roof?.length}|${S.roof?.[0]}`;
  if (!layoutCache || layoutCache.key !== key) layoutCache = { key, v: S.roof ? layoutBest(S.roof, { panelLen: a.panelLen, panelWid: a.panelWid, setback: a.setback, rowPitch: a.rowPitch, flat: S.flat }, !S.flat) : { rings: [], angleDeg: 0, aspectDeg: 0, mode: 'south-grid' } };
  return layoutCache.v;
}

const roofKey = () => (S.roof ? `${S.roof[0][0].toFixed(7)},${S.roof[0][1].toFixed(7)}|${S.roof.length}` : '');
/** PVGIS «юг, 30°» на 1 кВт для точки дома (живой ответ пересчитываем обратно на юг, иначе — таблица города) */
function southYield(): PvYieldT { const y = S.yield ?? cachedYield(app.city, 30, 0); const f = orientationFactor(y.aspect || 0) || 1; return { E_y: y.E_y / f, E_m: y.E_m.map((e) => e / f) }; }
function editActive() { return !!S.edit && S.edit.key === roofKey(); }
function compute(): { area: number; rings: LngLat[][]; s: SolarResult | null } {
  if (!S.roof || !S.yield) return { area: 0, rings: [], s: null };
  if (editActive()) { // раскладка из редактора «Моя крыша»: выработка = PVGIS (юг 30°) × множитель места с тенью
    const e = S.edit!; const b = southYield(); const y = { E_y: b.E_y * e.meanK, E_m: b.E_m.map((v) => v * e.meanK) };
    S.maxPanels = Math.max(S.maxPanels, e.panels.length); S.panels = e.panels.length;
    return { area: polygonAreaM2(S.roof), rings: e.rings, s: solar(e.panels.length, y, A()) };
  }
  const a = A();
  const area = polygonAreaM2(S.roof);
  const lay = getLayout(); const rings = lay.rings;
  S.aspect = lay.aspectDeg; S.layoutMode = lay.mode;
  if (S.yield.aspect !== lay.aspectDeg && !S.loading) { S.yield = cachedYield(app.city, 30, lay.aspectDeg); setTimeout(refetchYield, 0); }
  S.maxPanels = rings.length;
  if (S.panels < 0 || S.panels > rings.length) S.panels = Math.min(rings.length, Math.max(1, Math.round(5000 / a.panelW)));
  return { area, rings: rings.slice(0, S.panels), s: solar(S.panels, S.yield, a) };
}
let lastModel: RoofModel | null = null;
let mesh: ReturnType<typeof roofMeshLayer> | null = null;
let turbMesh: ReturnType<typeof turbineMeshLayer> | null = null;
/** 3D-модель выбранного дома: стены до карниза, гладкая скатная крыша с 6×12 ячейками панелей (или стойки на плоской крыше). */
function updateRoofLayers(rings: LngLat[][]) {
  if (!S.roof) { lastModel = null; setData('sel', empty); setData('panels', empty); setData('roof3d', empty); mesh?.set(null); return; }
  const lay = getLayout(); const a = A();
  const shaded = new Set<number>();
  if (roofShade.length) rings.forEach((r, i) => { const c = centroid(r.slice(0, 4)); if (roofShade.some((sh) => pip(c, sh))) shaded.add(i); });
  const k = S.anim < 0 ? 1 : S.anim; const n = Math.ceil(rings.length * Math.min(1, k * 1.25));
  const ang = editActive() ? (S.edit!.kind === 'flat' ? 0 : S.edit!.angle) : lay.angleDeg;
  const mdl = roofModel(S.roof, S.roofH, S.flat, ang, editActive() ? 0 : lay.aspectDeg, rings.slice(0, n), PITCH_DEG, a.panelLen, shaded);
  lastModel = mdl;
  const isPitchedMesh = mdl.kind !== 'flat' && !!mesh;
  setData('sel', { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { h: S.roofH, pitched: isPitchedMesh ? 1 : 0 }, geometry: { type: 'Polygon', coordinates: [[...S.roof, S.roof[0]]] } }] });
  // v5.3: скатная крыша — гладкие скаты, 6×12 ячеек в шейдере, живой вектор солнца и адаптированный контраст тёмной темы
  if (isPitchedMesh && mesh) {
    const pr = rings.slice(0, n).map((r, i) => ({ ring: r.slice(0, 4) as LngLat[], drop: S.anim < 0 ? 0 : (1 - Math.max(0.05, Math.min(1, k * 1.25 * rings.length - i))) * 2.5, sh: shaded.has(i) }));
    let sunVec: [number, number, number] | undefined;
    if (S.sunOn) {
      const sp = (window as any).__sun ?? sunAt(sunDate(), centroid(S.roof)[1], centroid(S.roof)[0]);
      if (sp) {
        const alt = (Math.max(8, sp.altitude) * Math.PI) / 180, az = (sp.azimuth * Math.PI) / 180;
        sunVec = [Math.sin(az) * Math.cos(alt), Math.cos(az) * Math.cos(alt), Math.sin(alt)];
      }
    }
    try { mesh.set({ ring: S.roof, eave: S.roofH, kind: mdl.kind as 'gable' | 'hip', angleDeg: ang, pitch: PITCH_DEG, panels: pr, dark: app.theme === 'dark', sun: sunVec }); map?.triggerRepaint(); setData('roof3d', empty); setData('panels', empty); return; } catch (e) { console.warn('roof mesh', e); mesh.set(null); }
  } else mesh?.set(null);
  setData('roof3d', { type: 'FeatureCollection', features: mdl.roof.map((p) => {
    const c = centroid(p.ring); const sh = roofShade.length && roofShade.some((r) => pip(c, r)) ? 1 : 0;
    return { type: 'Feature', properties: { b: p.b, h: p.h, sh }, geometry: { type: 'Polygon', coordinates: [[...p.ring, p.ring[0]]] } };
  }) });
  setData('panels', { type: 'FeatureCollection', features: mdl.panels.map((p) => {
    const i = p.i ?? 0;
    const local = S.anim < 0 ? 1 : Math.max(0.05, Math.min(1, k * 1.25 * rings.length - i)); // каждая панель «опускается» на крышу отдельно
    const drop = (1 - local) * 2.5;
    return { type: 'Feature', properties: { b: p.b + drop, h: p.h + drop, sh: p.sh ?? 0 }, geometry: { type: 'Polygon', coordinates: [[...p.ring, p.ring[0]]] } };
  }) });
}
/** Средняя высота крыши (для теней): плоская — карниз, скатная — середина ската. */
function roofMidH() { return lastModel && lastModel.kind !== 'flat' ? (lastModel.eaveH + lastModel.ridgeH) / 2 : S.roofH; }

// ---------- v5: «Ветер» ----------
const W = windState();
let windObs: (Obst & { ring?: LngLat[] })[] = [];
let mastFor = ''; let stopParticles: (() => void) | null = null; let turbMarker: maplibregl.Marker | null = null; let lastWind: WindCalc | null = null;
/** Здания в радиусе ≈170 м от мачты (контуры Microsoft + OSM) как препятствия в метрах; свой дом — тоже препятствие. */
function gatherObs(m: LngLat): (Obst & { ring?: LngLat[] })[] {
  if (!map) return []; const out: (Obst & { ring?: LngLat[] })[] = []; const seen = new Set<string>();
  const add = (r: LngLat[], h: number) => { const c = centroid(r); const k = c[0].toFixed(6) + c[1].toFixed(6); if (seen.has(k)) return; seen.add(k); const [x, y] = toM(m, c); if (Math.hypot(x, y) > 170) return; const a = polygonAreaM2(r); if (a < 12) return; out.push({ x, y, h: Math.max(2.5, h), r: Math.sqrt(a / Math.PI), ring: r }); };
  for (const f of footprints.features) { if (f.properties.dup) continue; add(f.geometry.coordinates[0].slice(0, -1), f.properties.h || 4); }
  for (const f of map.querySourceFeatures('openmaptiles', { sourceLayer: 'building' })) { const h = Number((f.properties as any).render_height ?? 5); for (const r of ringsOf(f.geometry)) add(r, h); if (out.length > 600) break; }
  if (S.roof) add(S.roof, S.roofH);
  return out;
}
async function openWind() {
  if (!S.roof || !map) return;
  const ob = $('#onb'); if (ob) ob.hidden = true; const c = centroid(S.roof); const key = c[0].toFixed(3) + c[1].toFixed(3);
  S.tab = 'wind'; $('#sbody').scrollTop = 0;
  if (W.key !== key) { W.key = key; W.sum = null; W.loading = true; renderAll(); W.sum = await loadWind(c[1], c[0], app.city); W.loading = false; }
  // мачта по умолчанию — во дворе с наветренной стороны, ≈12 м от центра дома
  if (!W.mast || mastFor !== key) { mastFor = key; const pr = W.sum ? (await import('./wind/model')).prevailing(W.sum) : 270; const a = (pr * Math.PI) / 180; const d = 12 + Math.sqrt(polygonAreaM2(S.roof) / Math.PI);
    W.mast = [c[0] + (d * Math.sin(a)) / (111320 * Math.cos((c[1] * Math.PI) / 180)), c[1] + (d * Math.cos(a)) / 110540]; }
  windObs = gatherObs(W.mast);
  map.easeTo({ center: W.mast as any, zoom: Math.min(map.getZoom(), 17.4), pitch: S.mode3d ? 50 : 0, duration: 1100, padding: innerWidth > 900 ? { right: 420, left: 0, top: 0, bottom: 0 } : { bottom: innerHeight * 0.45, top: 0, left: 0, right: 0 } });
  renderAll();
}
function windPanel(s: SolarResult | null): string {
  lastWind = W.sum && W.mast ? windCalc(W, windObs, A().tariff) : null;
  const sunM = s && S.yield ? S.yield.E_m.map((m) => m * s.kwp) : null;
  return windView(W, lastWind, sunM, A().monthlyUse);
}
let lastLand: LandParkResult | null = null;

function setSheetSnap(snap: 'peek' | 'half' | 'full') {
  S.sheetSnap = snap;
  if (root) root.dataset.sheet = snap;
  const h = $('#sheetHint');
  if (h) h.textContent = snap === 'peek' ? 'Развернуть' : snap === 'full' ? 'Свернуть' : 'Свайп';
}

function bindMobileSheet() {
  setSheetSnap('half');
  const grab = $('#sheetGrab');
  if (!grab) return;
  let y0 = 0, dy = 0, moved = false;
  grab.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; dy = 0; moved = false; }, { passive: true });
  grab.addEventListener('touchmove', (e) => { dy = e.touches[0].clientY - y0; if (Math.abs(dy) > 10) moved = true; }, { passive: true });
  grab.addEventListener('touchend', () => {
    if (!moved) return;
    if (dy < -36) setSheetSnap(S.sheetSnap === 'peek' ? 'half' : 'full');
    else if (dy > 36) setSheetSnap(S.sheetSnap === 'full' ? 'half' : 'peek');
  });
  grab.addEventListener('click', () => {
    if (innerWidth > 900) return;
    setSheetSnap(S.sheetSnap === 'half' ? 'full' : S.sheetSnap === 'full' ? 'peek' : 'half');
  });
}

async function openLand(presetId?: string) {
  if (!map) return;
  const ob = $('#onb'); if (ob) ob.hidden = true;
  const p = LAND_PRESETS.find((x) => x.id === (presetId || S.land.presetId)) || LAND_PRESETS[0];
  S.land.presetId = p.id;
  S.land.regime = p.regime;
  S.land.terrain = p.terrain;
  S.land.turbId = p.turbId;
  S.land.turbCount = p.turbCount;
  S.land.hubM = p.hubM;
  S.land.monthlyLoadKwh = p.monthlyLoadKwh;
  S.land.tablesUsed = undefined;
  S.landRing = p.ringForCity(app.city);
  S.tab = 'land';
  if (innerWidth <= 900 && S.sheetSnap === 'peek') setSheetSnap('half');
  const c = centroid(S.landRing);
  const z = p.id === 'steppe-park' ? 15.1 : p.id === 'smb-warehouse' ? 16.9 : 16.1;
  map.flyTo({ center: c as any, zoom: z, pitch: S.mode3d ? 58 : 0, bearing: -22, duration: 1400, padding: innerWidth > 900 ? { right: 420, top: 0, bottom: 0, left: 0 } : { bottom: innerHeight * 0.44, top: 0, left: 0, right: 0 }, essential: true } as any);
  S.landWind = await loadWind(c[1], c[0], app.city);
  renderAll();
}

async function applyCustomLand(ring: LngLat[]) {
  S.landRing = ring;
  const m2 = polygonAreaM2(ring);
  S.land.presetId = 'custom';
  S.land.regime = m2 <= 8500 ? 'net200' : 'industrial';
  S.land.terrain = m2 >= 15000 ? 'steppe' : 'suburb';
  S.land.turbId = m2 >= 60000 ? 't100' : m2 >= 15000 ? 't20' : 't10';
  S.land.turbCount = m2 >= 60000 ? 4 : m2 >= 15000 ? 3 : 1;
  S.land.hubM = m2 >= 60000 ? 45 : 30;
  S.land.monthlyLoadKwh = Math.max(2500, Math.round((m2 / 10000) * 12000));
  S.land.tablesUsed = undefined;
  S.tab = 'land';
  const c = centroid(ring);
  S.landWind = await loadWind(c[1], c[0], app.city);
  renderAll();
}

function landPanel(): string {
  if (!S.landRing) { lastLand = null; return landView(S.land, null); }
  const y = cachedYield(app.city, 30, 0);
  const ws = S.landWind || W.sum;
  if (!ws) {
    const c = centroid(S.landRing);
    void loadWind(c[1], c[0], app.city).then((w) => { S.landWind = w; if (S.tab === 'land') renderAll(); });
    return `<div class="w-load"><div class="w-spin"></div><p class="small muted">Загружаем климат и часовой ветер ERA5 для участка…</p></div>`;
  }
  lastLand = calcLandPark(
    {
      ring: S.landRing,
      tablesUsed: S.land.tablesUsed,
      regime: S.land.regime,
      terrain: S.land.terrain,
      turbId: S.land.turbId,
      turbCount: S.land.turbCount,
      hubM: S.land.hubM,
      monthlyLoadKwh: S.land.monthlyLoadKwh,
    },
    y,
    ws,
    A(),
  );
  return landView(S.land, lastLand);
}

function syncWind() {
  if (!map?.getLayer('wake-fill')) return;
  const onWind = S.tab === 'wind' && !!W.mast && !!lastWind;
  const onLand = S.tab === 'land' && !!S.landRing && !!lastLand;

  for (const l of ['wake-fill', 'wake-line']) map.setLayoutProperty(l, 'visibility', onWind && lastWind!.terrain !== 'steppe' ? 'visible' : 'none');
  if (onWind && lastWind!.terrain !== 'steppe') setData('wake', wakeGeo(W.mast!, windObs, lastWind!.prev, W.hub));

  if (onLand) {
    setData('landlot', { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...S.landRing!, S.landRing![0]]] } }] });
    setData('landtables', { type: 'FeatureCollection', features: lastLand!.activeTables.map((tb) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [tb.ring] } })) });
  } else {
    setData('landlot', empty);
    setData('landtables', empty);
  }

  const wantParticles = onWind || (onLand && lastLand!.turbCount > 0);
  if (wantParticles && !stopParticles) {
    stopParticles = windParticles(map.getContainer(), () => {
      if (S.tab === 'wind' && lastWind) return { from: lastWind.prev, bearing: map!.getBearing(), speed: lastWind.vHub };
      if (S.tab === 'land' && lastLand && lastLand.turbCount > 0) return { from: lastLand.prevDeg, bearing: map!.getBearing(), speed: lastLand.vHubMs };
      return null;
    });
  }
  if (!wantParticles && stopParticles) { stopParticles(); stopParticles = null; }

  if (turbMesh) {
    if (onWind) {
      const masts = windGroupMasts(W.mast!, lastWind!.count, lastWind!.t.rotor, lastWind!.prev);
      turbMesh.setMany(masts.map((m) => ({ mast: m, hubM: W.hub, rotorM: lastWind!.t.rotor, windFromDeg: lastWind!.prev, windSpeedMs: lastWind!.vHub, siteOk: lastWind!.site.ok, dark: app.theme === 'dark' })));
    } else if (onLand && lastLand!.masts.length) {
      turbMesh.setMany(lastLand!.masts.map((m) => ({ mast: m, hubM: lastLand!.hubM, rotorM: lastLand!.windTurbine.rotor, windFromDeg: lastLand!.prevDeg, windSpeedMs: lastLand!.vHubMs, siteOk: true, dark: app.theme === 'dark' })));
    } else {
      turbMesh.set(null);
    }
  }

  if (onWind) {
    if (!turbMarker) turbMarker = new maplibregl.Marker({ element: turbineEl(), anchor: 'bottom' });
    turbMarker.setLngLat(W.mast as any).addTo(map);
    const el = turbMarker.getElement();
    const sp = Math.max(0.4, 6 / Math.max(0.5, lastWind!.vHub));
    el.style.setProperty('--spin', `${sp.toFixed(2)}s`);
    el.classList.toggle('bad', !lastWind!.site.ok);
    const svg = el.querySelector('svg') as SVGElement | null;
    if (svg) svg.style.display = S.mode3d && turbMesh ? 'none' : '';
    (el.querySelector('.w-tag') as HTMLElement).textContent = `${lastWind!.count > 1 ? `${lastWind!.count}× · ` : ''}${W.hub} м · ${fmt(lastWind!.vHub, 1)} м/с`;
  } else turbMarker?.remove();
}

// ---------- рендер ----------
function renderAll() {
  if (!root || root.hidden) return;
  renderCtrls();
  const { area, rings, s } = compute();
  if (map?.getSource('sel')) updateRoofLayers(rings);
  if (map?.getLayer('heat')) {
    map.setLayoutProperty('heat', 'visibility', S.tab === 'akimat' ? 'visible' : 'none');
    map.setLayoutProperty('coal', 'visibility', S.tab === 'akimat' && S.showCoal ? 'visible' : 'none');
    if (S.tab === 'akimat') buildHeat();
  }
  // v4.1: у жителя нет вкладок — одна карточка; режимы акимата/монтажника и допущения — отдельным заголовком
  const SUB_MODE: Record<string, [string, string]> = { wind: ['wind', 'Ветроэнергетика'], leads: ['map-pinned', 'Заявки монтажника'], assump: ['settings-2', 'Допущения и источники'], measures: ['flame', 'Утепление, насос, вода'] };
  const mh = SUB_MODE[S.tab];
  $('#tabs').innerHTML = mh
    ? `<div class="mode-h">${ic(mh[0])}<b>${mh[1]}</b><button class="btn sm ghost" id="modeBack" data-tab="home">${ic('arrow-left')} Назад</button></div>`
    : `<div class="mode-seg" role="tablist" aria-label="Масштаб расчёта">
        <button type="button" data-tab="home" class="${S.tab === 'home' ? 'on' : ''}">${ic('house')}<span>Дом</span></button>
        <button type="button" id="modeLandTab" class="${S.tab === 'land' ? 'on' : ''}">${ic('compass')}<span>Участок · ВЭС</span></button>
        <button type="button" data-tab="akimat" class="${S.tab === 'akimat' ? 'on' : ''}">${ic('landmark')}<span>Акимат</span></button>
      </div>`;
  $('#tabs').hidden = false;
  const b = $('#sbody'); const st = b.scrollTop;
  b.innerHTML = S.tab === 'wind' ? windPanel(s) : S.tab === 'land' ? landPanel() : S.tab === 'home' ? homeView(area, s) : S.tab === 'measures' ? measuresView(area) : S.tab === 'akimat' ? akimatView() : S.tab === 'leads' ? leadsView() : assumpView();
  b.scrollTop = st;
  if (map?.getLayer('leads')) { map.setLayoutProperty('leads', 'visibility', S.showLeads ? 'visible' : 'none'); if (S.showLeads) setData('leads', { type: 'FeatureCollection', features: leadsCache.map((l) => ({ type: 'Feature', properties: { status: l.status }, geometry: { type: 'Point', coordinates: [l.lon, l.lat] } })) }); }
  syncWind();
  renderLegend();
  renderCrumbs();
  hydrateIcons();
}
function renderCtrls() {
  if (!$('#drawGrp')) return;
  ($('#city') as HTMLSelectElement).value = app.city;
  ($('#q') as HTMLInputElement).placeholder = t('search');
  const busy = S.drawing || S.measuring;
  const liveM2 = S.drawing && S.drawPts.length >= 3 ? polygonAreaM2(S.drawPts) : 0;
  $('#drawGrp').innerHTML = S.drawing
    ? `<button class="btn" id="drawAddCenter" title="Поставить точку в прицеле экрана">${ic('plus')} Точка</button>${S.drawPts.length ? `<button class="btn" id="drawUndo" title="Отменить последнюю точку">${ic('undo-2')}</button>` : ''}<button class="btn pri" id="finishBtn" ${S.drawPts.length < 3 ? 'disabled' : ''}>${ic('check')} ${t('finish')}${liveM2 > 0 ? ` (${fmtLandArea(liveM2).split('(')[0].trim()})` : ''}</button><button class="btn" id="cancelBtn">${ic('x')}</button>`
    : S.measuring ? `<button class="btn on" id="measureDone">${ic('ruler')} Готово</button><button class="btn" id="measureClear">${ic('trash-2')} Сбросить</button><span class="xs muted" style="align-self:center;padding:0 8px">Кликайте по точкам · Esc — выйти</span>` : '';
  $('#drawGrp').hidden = !busy;
  const ch = $('#drawCrosshair'); if (ch) ch.hidden = !S.drawing;
  $('#sunbar').hidden = busy || !S.sunOn || S.tab === 'akimat' || S.tab === 'leads' || S.tab === 'land';
  $('#m2d').classList.toggle('on', !S.mode3d); $('#m3d').classList.toggle('on', S.mode3d);
  $('#layersBtn').classList.toggle('on', S.layersOpen); $('#layersBtn').setAttribute('aria-expanded', String(S.layersOpen));
  renderLayersPop();
  $('#person').hidden = !S.person;
  if (map) map.getCanvas().style.cursor = S.drawing || S.measuring ? 'crosshair' : '';
  syncSunUi();
  hydrateIcons();
}
function renderLegend() {
  const c = themeColors();
  $('#legend').innerHTML = S.choro && S.tab !== 'akimat'
    ? `<b class="xs">Потенциал крыши, кВт·ч/год</b><div class="bar choro"></div><div class="xs muted" style="display:flex;justify-content:space-between"><span>${fmt(CHORO_STOPS[0] / 1000)} тыс.</span><span>${fmt(CHORO_STOPS[CHORO_STOPS.length - 1] / 1000)} тыс.+</span></div><div class="xs muted">50% площади под панели · PVGIS, 30° на юг — оценка</div>`
    : S.tab === 'akimat'
    ? `<b class="xs">Потенциал крыш</b><div class="bar"></div><div class="xs muted" style="display:flex;justify-content:space-between"><span>ниже</span><span>выше</span></div>${S.showCoal ? '<div class="xs"><span class="sw" style="background:#111827;border-radius:50%;width:8px;height:8px"></span>уголь — <b>демо</b></div>' : ''}`
    : S.showLeads ? '<div class="xs"><span class="sw" style="background:#D9820A;border-radius:50%"></span>Заявки жителей</div>' : '';
  $('#legend').hidden = !$('#legend').innerHTML;
  void c;
}

const srcTag = (y: YieldResult | null) => y ? (y.source === 'pvgis-live' ? `<span class="badge ok">${ic('zap')} PVGIS live</span>` : `<span class="badge warn" title="${esc(y.note)}">PVGIS, заранее посчитано</span>`) : '';

function homeView(area: number, s: SolarResult | null): string {
  if (!S.roof || !s) return `<div class="welcome">
    <h3>Выберите объект в 1 клик</h3>
    <p class="muted small">Кликните по любому дому на 3D-карте или откройте готовый сценарий:</p>
    <div class="w-actions">
      <button class="btn pri" id="demoHouse">${ic('house')} Дом-пример №582 (Кенесары)</button>
      <button class="btn" id="welcomeLandBtn">${ic('compass')} Большой участок: СЭС + Ветропарк (га)</button>
      <button class="btn ghost" id="tourBtn2">${ic('play')} Автообзор карты (${TOUR_SECONDS} с)</button>
    </div></div>
    <details class="card fold" id="pickerFold"><summary>${ic('map-pin')} 6 городов и 11 районов РК</summary><div style="margin-top:8px">${mapPicker(app.city, S.district)}${pickerFoot()}</div></details>`;
  const a = A(); const c = centroid(S.roof);
  const street = nearestStreet(c);
  const multi = S.roofH >= 10 || S.levels >= 4;
  const eq = ecoEquivalents(s.co2Tons, S.hasCoal ? insulation(a).coalTonsAvoided : 0);
  const l25 = lifetime25y(s, a);
  const bat = batteryCalc(s, a, S.batKwh);
  const cartSum = cartSummary(readCart());
  const kwNow = S.wxNow ? instantSolarKw(s.kwp, S.wxNow.radiationWm2, S.wxNow.tempC, a.pvLoss) : 0;
  return `
  <div class="house-h"><div><b>${street ? esc(street) : 'Выбранный дом'}</b><small>${fmt(area)} м² в плане · ${S.flat ? 'плоская крыша' : 'скатная крыша'}${S.levels > 1 ? ` · ${S.levels} эт.` : ''}</small></div>${srcTag(S.yield)}</div>
  ${multi ? `<div class="note warn">${ic('building')} <span><b>Многоквартирный дом</b> — расчёт для ОСИ (общая крыша), решение принимает собрание собственников.</span></div>` : ''}
  <div class="kpis big${S.fresh ? ' fresh' : ''}">
    <div class="kpi hl"><small>${ic('wallet')} ${t('savings')}</small><b>${fmt(s.savingsYear)} <i>₸</i></b></div>
    <div class="kpi"><small>${ic('timer')} ${t('payback')}</small><b>${fmtYears(s.paybackYears)}</b></div>
    <div class="kpi"><small>${ic('layout-grid')} Панелей</small><b>${s.panels} <i>· ${fmt(s.kwp, 2)} кВт</i></b></div>
    <div class="kpi"><small>${ic('leaf')} ${t('co2')}</small><b>${fmt(s.co2Tons, 1)} <i>т</i></b></div>
  </div>
  <p class="kwh-line">${ic('zap')}<span><b>${fmt(s.kwhYear)} кВт·ч в год</b> — выработка по PVGIS для этой точки</span></p>
  ${
    S.wxNow
      ? `<div class="wx-live" title="Живые метеоданные Open-Meteo для координат вашего дома">
      <span>${ic('cloud-sun')} Сейчас: <b>${S.wxNow.tempC > 0 ? '+' : ''}${fmt(S.wxNow.tempC, 1)} °C</b> · ветер ${fmt(S.wxNow.windMs, 1)} м/с · солнце ${S.wxNow.radiationWm2} Вт/м²</span>
      <b>${kwNow > 0 ? `≈${fmt(kwNow, 2)} кВт сейчас` : 'ночь / 0 кВт'}</b>
    </div>`
      : ''
  }
  <div class="eco-chips" aria-label="Экологические эквиваленты (оценка)">
    <div class="eco-chip"><b>≈${eq.coalBags50kg}</b><small>мешков угля 50 кг меньше <span class="badge warn">оц.</span></small></div>
    <div class="eco-chip"><b>≈${fmt(eq.treesYear)}</b><small>взрослых деревьев в год</small></div>
    <div class="eco-chip"><b>${fmt(l25.lcoeTg, 1)} ₸</b><small>свой кВт·ч за 25 лет (сеть ${a.tariff} ₸)</small></div>
  </div>
  ${editActive() ? `<p class="note ok small">${ic('layout-grid')} <span>Раскладка из редактора «Моя крыша»: ${S.edit!.panels.length} панелей, множитель места ${fmt(S.edit!.meanK * 100)}%${S.edit!.loss > 0.005 ? `, тень −${fmt(S.edit!.loss * 100)}%` : ''} (приближённо). <button class="linkbtn" id="editReset">Сбросить</button></span></p>` : ''}
  <button class="btn roofed-btn" id="roofEdBtn">${ic('box')} <span><b>Моя крыша в 3D</b><small>поставить панели самому или через ИИ · вид с крыши</small></span></button>
  <button class="btn roofed-btn alt" id="windBtn">${ic('wind')} <span><b>А ветряк?</b><small>ветер за 2025 год в этой точке, 3D-мачта, тень соседей, честный вердикт</small></span></button>
  <a class="btn roofed-btn" href="#/shop" style="text-decoration:none">${ic('shopping-bag')} <span><b>Ведомость СЭС, инверторов и АКБ</b><small>${cartSum.items.length ? `в смете ${cartSum.items.length} поз. на ${fmt(cartSum.totalTg)} ₸` : 'Longi, Jinko, Huawei, Deye LiFePO₄, тепловые насосы'}</small></span></a>
  <div class="main-actions">
    <button class="btn pri" id="leadBtn">${ic('send')} Оставить заявку</button>
    <button class="btn" id="asstBtn2">${ic('message-circle')} ${app.lang === 'kk' ? 'Көмекшіден сұрау' : 'Спросить помощника'}</button>
  </div>
  <div id="leadForm"></div>
  <details class="card fold" id="moreFold" ${S.details ? 'open' : ''}><summary>${ic('list-checks')} Подробнее: варианты, 25 лет, АКБ, меры</summary>
  <div class="fold-body">
  ${variantsCard(s)}
  <div class="card">
    <h3 style="margin-bottom:6px">${ic('battery-charging')} Экономика 25 лет и резерв АКБ <span class="badge warn">оценка</span></h3>
    <div class="row"><span>Себестоимость своего кВт·ч (LCOE, 25 лет)</span><b>${fmt(l25.lcoeTg, 1)} ₸ vs ${a.tariff} ₸</b></div>
    <div class="row"><span>Выработка за 25 лет (деградация 0,5%/год)</span><b>${fmt(l25.totalKwh25)} кВт·ч</b></div>
    <div class="row"><span>Чистая выгода (без роста тарифа)</span><b class="good">+${fmt(l25.netProfitFlatTg)} ₸</b></div>
    <div class="row"><span>С ростом тарифа 6%/год</span><b class="good">+${fmt(l25.netProfitIndexedTg)} ₸</b></div>
    <div class="row"><span>Аккумулятор LiFePO₄</span>
      <select id="batCap">${[5, 10, 15, 20].map((v) => `<option value="${v}" ${S.batKwh === v ? 'selected' : ''}>${v} кВт·ч</option>`).join('')}</select>
    </div>
    <div class="row"><span>Автономность котла и света (0,6 кВт)</span><b>≈${fmt(bat.backupHours, 1)} ч</b></div>
    <div class="row"><span>Доплата за АКБ + гибридный инвертор</span><b>≈${fmt(bat.costTg)} ₸</b></div>
    <div class="row"><span>Окупаемость «СЭС + АКБ»</span><b>${fmtYears(bat.combinedPaybackYears)}</b></div>
    ${S.clim ? `<p class="xs muted" style="margin-top:6px">Климат точки (ERA5): ГСОП (+18 °C) ≈ <b>${fmt(S.clim.hdd18)} °C·сут</b>, морозных суток ${S.clim.frostDays}/год, осадки ${S.clim.precipMm} мм/год.</p>` : ''}
  </div>
  <div class="card">
    <div class="row"><span>${t('roofArea')}</span><b>${fmt(area)} м²</b></div>
    ${S.flat ? `<p class="xs muted" style="margin:-2px 0 4px">Плоская крыша: панели на стойках 30°, отступ ${A().setback} м от края.</p>`
      : `<div class="row"><span>Площадь скатов <span class="badge warn">оценка, уклон ${PITCH_DEG}°</span></span><b>≈${fmt(slopeArea(area))} м²</b></div><p class="xs muted" style="margin:-2px 0 4px">Панели — на скате, который ближе к югу; наклон панелей = уклон крыши ${PITCH_DEG}°.</p>`}
    <div class="row"><span>${t('roofType')}</span><select id="roofType"><option value="flat" ${S.flat ? 'selected' : ''}>${t('flat')}</option><option value="pitched" ${!S.flat ? 'selected' : ''}>${t('pitched')}</option></select></div>
    <div class="row"><span>${t('panels')}: <b>${s.panels}</b> из ${S.maxPanels} · ${a.panelW} Вт</span><b>${fmt(s.kwp, 2)} кВт</b></div>
    <input type="range" id="panels" min="0" max="${S.maxPanels}" value="${s.panels}" aria-label="${t('panels')}">
    <div class="row"><span>Выработка в год</span><b>${fmt(s.kwhYear)} кВт·ч</b></div>
    <div class="row"><span>${t('cost')} <span class="badge warn">оценка</span></span><b>${fmt(s.cost)} ₸</b></div>
    <div class="row"><span>Своё / излишки в сеть</span><b>${fmt(s.selfUsedKwh)} / ${fmt(s.surplusKwh)} кВт·ч</b></div>
    <div class="row"><span>${t('coverage')}</span><b>${fmt(s.coverage * 100)}%</b></div>
    <div class="row"><span>Потребление, кВт·ч/мес <span class="badge warn">оценка</span></span><input id="use" type="number" value="${a.monthlyUse}" min="0" step="10"></div>
    ${s.cappedByLaw ? '<p class="small bad">Ограничено законом: не более 200 кВт.</p>' : ''}
    <p class="xs muted" style="margin-top:6px">Панели × ${a.panelW} Вт × PVGIS ${fmt(S.yield!.E_y)} кВт·ч/кВт (наклон ${S.yield!.angle}°, азимут ${S.aspect > 0 ? '+' : ''}${S.aspect}° от юга; ${S.layoutMode === 'long-side' ? 'вдоль длинной стороны крыши' : 'сетка на юг'}). Экономия = своё × ${a.tariff} ₸ + излишки × ${a.buyback} ₸ (оценка). Окупаемость простая. <span class="badge">${esc(S.roofSource)}</span></p>
  </div>
  ${chartCard(s)}
  <div class="card"><label class="chk"><input type="checkbox" id="coal" ${S.hasCoal ? 'checked' : ''}> ${t('hasCoal')}</label>
    <h3 style="margin:10px 0 4px">${t('planTitle')}</h3><ol class="plan">${planSteps(s).map((x) => `<li>${x}</li>`).join('')}</ol>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" id="explainBtn">${ic('file-text')} ${t('explain')}</button><button class="btn sm" data-tab="measures">${ic('flame')} Утепление, насос, вода</button><button class="btn sm" data-tab="assump">${ic('settings-2')} Допущения</button></div><div id="explainOut"></div></div>
  <div class="act3">
    <button class="btn sm" id="saveHouse">${ic('save')} В мои дома</button>
    <button class="btn sm" id="shareBtn">${ic('share-2')} Поделиться</button>
    <button class="btn sm" id="reportBtn">${ic('file-text')} Отчёт / PDF</button>
  </div>
  <div id="shareOut"></div>
  <div class="card"><h3 style="margin-bottom:8px">${ic('person-standing')} Посмотреть с улицы</h3><div style="display:flex;gap:6px;flex-wrap:wrap">
    <a class="btn sm" target="_blank" rel="noopener" href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${c[1].toFixed(6)},${c[0].toFixed(6)}">${ic('external-link')} ${t('streetGoogle')}</a>
    <a class="btn sm" target="_blank" rel="noopener" href="https://yandex.kz/maps/?ll=${c[0].toFixed(6)},${c[1].toFixed(6)}&z=18&l=stv,sta&panorama%5Bpoint%5D=${c[0].toFixed(6)},${c[1].toFixed(6)}">${ic('external-link')} ${t('streetYandex')}</a>
    <button class="btn sm" id="personBtn2">${ic('eye')} ${t('lowCam')}</button></div></div>
  </div></details>`;
}
import { monthlySvg, MONTHS } from './chart';
const MONTHS_FULL = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTHS_GEN = ['январе', 'феврале', 'марте', 'апреле', 'мае', 'июне', 'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре'];
function variantsCard(s: SolarResult): string {
  const v = variants(S.maxPanels, S.yield!, A());
  if (!v.length) return '';
  return `<div class="card" id="variantsCard"><h3 style="margin-bottom:8px">${ic('layers')} Варианты станции</h3><div class="variants">${v.map((x) => `
    <button class="variant ${x.r.panels === s.panels ? 'on' : ''}" data-variant="${x.r.panels}" aria-pressed="${x.r.panels === s.panels}">
      <b>${x.title}</b><small>${x.hint}</small>
      <span>${x.r.panels} пан. · ${fmt(x.r.kwp, 1)} кВт</span>
      <span>${fmt(x.r.savingsYear)} ₸/год</span>
      <span>окуп. ${fmtYears(x.r.paybackYears)}</span>
    </button>`).join('')}</div><p class="xs muted" style="margin-top:6px">Эконом ≈ 60% годового потребления, оптимум ≈ 100%, максимум — вся полезная крыша. Цена станции — оценка.</p></div>`;
}
function chartCard(s: SolarResult): string {
  const a = A(); const em = S.yield!.E_m;
  const vals = em.map((m) => m * s.kwp); const best = vals.indexOf(Math.max(...vals)); const worst = vals.indexOf(Math.min(...vals));
  return `<div class="card"><h3 style="margin-bottom:6px">${ic('bar-chart-3')} Выработка по месяцам</h3>${monthlySvg(s.kwp, em, a.monthlyUse)}
  <p class="xs muted">Столбики — PVGIS по месяцам × ${fmt(s.kwp, 2)} кВт; линия — ваше потребление ${fmt(a.monthlyUse)} кВт·ч/мес (оценка). Лучший месяц — ${MONTHS[best]} (${fmt(vals[best])}), худший — ${MONTHS[worst]} (${fmt(vals[worst])}): зимой излишков нет, летом уходят в сеть.</p></div>`;
}
function sunLabel(sp?: { azimuth: number; altitude: number }) {
  if (!sp) return '—'; if (sp.altitude <= 0) return 'ниже горизонта';
  const dirs = ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ']; return `${dirs[Math.round(sp.azimuth / 45) % 8]}, ${fmt(sp.altitude)}° над горизонтом`;
}
const hhmm = (h: number) => `${Math.floor(h)}:${String(Math.round((h - Math.floor(h)) * 60)).padStart(2, '0')}`;
function syncSunUi() {
  const h = $('#sunHourL'); if (h) h.textContent = hhmm(S.hour);
  const sp = (window as any).__sun; let extra = '';
  if (S.roof && S.sunOn && sp?.altitude > 1) { const r = compute().rings; const k = Math.round(shadedShare(r) * r.length); if (r.length) extra = k ? ` · в тени ${k} из ${r.length} панелей` : ' · панели на солнце'; }
  const p = $('#sunPosL'); if (p) p.textContent = sunLabel(sp) + extra;
  const mi = $<HTMLSelectElement>('#sunMonth'); if (mi) { mi.value = String(S.month); const o = mi.options[S.month - 1]; if (o) o.textContent = `${S.day} ${MONTHS_FULL[S.month - 1]}`; }
  const hi = $<HTMLInputElement>('#sunHour'); if (hi && document.activeElement !== hi) hi.value = String(S.hour);
}
function sunPreset(k: string) {
  if (k === 'now') { const n = new Date(Date.now() + 5 * 3600e3); S.month = n.getUTCMonth() + 1; S.day = n.getUTCDate(); S.hour = Math.round((n.getUTCHours() + n.getUTCMinutes() / 60) * 4) / 4; }
  if (k === 'jun') { S.month = 6; S.day = 21; S.hour = 13; }
  if (k === 'dec') { S.month = 12; S.day = 21; S.hour = 13; }
  if (!S.sunOn) { S.sunOn = true; }
  applySun(); syncSunUi();
}
let playing = false;
async function playDay() {
  if (playing) { playing = false; return; }
  playing = true; const b = $('#sunPlay'); if (b) b.innerHTML = ic('pause'), hydrateIcons();
  const start = S.hour;
  for (let hh = 5; hh <= 21 && playing; hh += 0.25) { S.hour = hh; applySun(); syncSunUi(); await sleep(90); }
  if (playing) S.hour = start; playing = false; applySun(); syncSunUi();
  if (b) b.innerHTML = ic('play'), hydrateIcons();
}
function planSteps(s: SolarResult | null): string[] {
  const a = A(); const steps = plan(S.hasCoal, s, insulation(a), heatPump(a));
  if (S.hasCoal && app.city === 'astana') steps.splice(1, 0, 'Проверьте, есть ли газ на вашей улице: в Астане газ доступен ≈19,9 тыс. частных домов из 22,3 тыс., подключено 14,4 тыс. (акимат, 23.11.2026).');
  return steps;
}
function measuresView(area: number): string {
  const a = A(); const ins = insulation(a); const hp = heatPump(a);
  const roofM2 = area || 120; const rain = rainwater(roofM2, CITIES[app.city].precipMm, a);
  return `
  <div class="card"><h3>${ic('building-2')} Утепление <span class="badge warn">оценка</span></h3>
    <div class="row"><span>Уголь за сезон, т</span><input id="coalTons" type="number" value="${a.coalTons}" step="0.5"></div>
    <div class="row"><span>Меньше угля</span><b>${fmt(ins.coalTonsAvoided, 1)} т/сезон</b></div>
    <div class="row"><span>Экономия</span><b>${fmt(ins.saveTg)} ₸/год</b></div>
    <div class="row"><span>Окупаемость (${fmt(a.insulCost)} ₸ — оценка)</span><b>${fmtYears(ins.paybackYears)}</b></div>
    <div class="row"><span>Минус CO₂</span><b>${fmt(ins.co2Tons, 1)} т/год</b></div>
    <p class="xs muted">Уголь × ${a.insulSave * 100}% (оценка) × ${fmt(a.coalPrice)} ₸/т; CO₂ = т × ${a.coalCo2}.</p></div>
  <div class="card"><h3>${ic('flame')} Тепловой насос вместо угля <span class="badge warn">оценка</span></h3>
    <div class="row"><span>Тепло дому</span><b>${fmt(hp.heatKwh)} кВт·ч</b></div>
    <div class="row"><span>Электричество (COP ${a.hpCop})</span><b>${fmt(hp.elecKwh)} кВт·ч</b></div>
    <div class="row"><span>Уголь / насос в год</span><b>${fmt(hp.coalCostYear)} / ${fmt(hp.hpCostYear)} ₸</b></div>
    <div class="row"><span>${hp.saveTg >= 0 ? 'Экономия' : 'Дороже на'}</span><b class="${hp.saveTg >= 0 ? 'good' : 'bad'}">${fmt(Math.abs(hp.saveTg))} ₸/год</b></div>
    <div class="row"><span>Дым во дворе</span><b class="good">0 (${fmt(hp.coalTonsAvoided, 1)} т угля не сжигается)</b></div>
    <div class="row"><span>CO₂ с учётом угольной сети</span><b>минус ${fmt(hp.co2Tons, 1)} т/год</b></div>
    <p class="xs muted">Честно: при дешёвом угле насос может быть дороже по деньгам; выигрыш — чистый воздух района. Уголь × ${a.coalGJ} ГДж/т × КПД ${a.stoveEff} × 277,8 / COP × тариф.</p></div>
  <div class="card"><h3>${ic('cloud-rain')} Дождевая вода</h3>
    <div class="row"><span>Крыша</span><b>${fmt(roofM2)} м² ${area ? '' : '<span class="badge warn">пример</span>'}</b></div>
    <div class="row"><span>Осадки, ${CITIES[app.city].name}</span><b>${CITIES[app.city].precipMm} мм/год</b></div>
    <div class="row"><span>Можно собрать</span><b>${fmt(rain.m3, 1)} м³/год ≈ ${fmt(rain.m3 * 5)} бочек по 200 л</b></div>
    <p class="xs muted">Площадь × осадки × ${a.runoff} (оценка). <a href="${PRECIP_SOURCE.url}" target="_blank" rel="noopener">${PRECIP_SOURCE.label}</a>.</p></div>`;
}

let heatStats = { n: 0, kwp: 0, kwh: 0, co2: 0, coal: 0 };
const hash = (c: LngLat) => { const s = Math.sin(c[0] * 12.9898 + c[1] * 78.233) * 43758.5453; return s - Math.floor(s); };
interface AkHouse { c: LngLat; area: number; kwp: number; kwh: number; coal: boolean; street: string }
let akHouses: AkHouse[] = [];
const streetCache = new Map<string, string>();
function nearestStreet(c: LngLat): string {
  const key = c[0].toFixed(5) + ',' + c[1].toFixed(5);
  if (streetCache.has(key)) return streetCache.get(key)!;
  if (!streetLines.length) loadStreets();
  if (!streetLines.length) return '';
  const kx = Math.cos((c[1] * Math.PI) / 180); let best = '', bd = (0.0012) ** 2;
  for (const [name, pts] of streetLines) for (const p of pts) { const dx = (p[0] - c[0]) * kx, dy = p[1] - c[1]; const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = name; } }
  if (best) streetCache.set(key, best);
  return best;
}
let streetLines: [string, LngLat[]][] = [];
function loadStreets() {
  if (!map) return;
  const seen = new Set<string>();
  for (const f of map.querySourceFeatures('openmaptiles', { sourceLayer: 'transportation_name' })) {
    const p: any = f.properties; const name = p['name:ru'] || p.name || p['name:latin']; if (!name) continue;
    const g: any = f.geometry; const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    for (const l of lines) { const k = name + l[0]; if (seen.has(k)) continue; seen.add(k);
      // уплотняем точки, чтобы расстояние до улицы было честнее
      const pts: LngLat[] = []; for (let i = 0; i < l.length - 1; i++) for (let t = 0; t < 1; t += 0.25) pts.push([l[i][0] + (l[i + 1][0] - l[i][0]) * t, l[i][1] + (l[i + 1][1] - l[i][1]) * t]);
      pts.push(l[l.length - 1]); streetLines.push([name, pts]); }
  }
}
/** Собирает здания OpenStreetMap в текущем окне карты без дублей с Microsoft Footprints. */
function collectVisibleOsmBuildings(): { ring: LngLat[]; h: number; b: number; m2: number; pot: number }[] {
  if (!map || !map.getLayer('osm-3d')) return [];
  const y1 = cachedYield(app.city, 30, 0).E_y; const a = A();
  const msSrc = cityFpLoaded === app.city && cityFootprints.features?.length ? cityFootprints.features : footprints.features;
  const cell = 0.0025;
  const msGrid = new Map<string, LngLat[][]>();
  for (const f of msSrc) {
    if (f.properties?.dup) continue;
    const r = f.geometry.coordinates[0].slice(0, -1) as LngLat[];
    const c = centroid(r); const k = `${Math.floor(c[0] / cell)},${Math.floor(c[1] / cell)}`;
    (msGrid.get(k) || msGrid.set(k, []).get(k)!).push(r);
  }
  const seen = new Set<string>();
  const out: { ring: LngLat[]; h: number; b: number; m2: number; pot: number }[] = [];
  const rendered = map.queryRenderedFeatures({ layers: ['osm-3d'] } as any);
  for (const f of rendered) {
    const h = Number((f.properties as any)?.render_height ?? 5) || 5;
    const b = Number((f.properties as any)?.render_min_height ?? 0) || 0;
    for (const r of ringsOf(f.geometry)) {
      if (r.length < 3) continue;
      const c = centroid(r);
      const ck = `${c[0].toFixed(5)},${c[1].toFixed(5)}`;
      if (seen.has(ck)) continue;
      seen.add(ck);
      const kx = Math.floor(c[0] / cell), ky = Math.floor(c[1] / cell);
      let covered = false;
      for (let dx = -1; dx <= 1 && !covered; dx++) {
        for (let dy = -1; dy <= 1 && !covered; dy++) {
          for (const mr of msGrid.get(`${kx + dx},${ky + dy}`) || []) if (pip(c, mr)) { covered = true; break; }
        }
      }
      if (covered) continue;
      const m2 = polygonAreaM2(r);
      if (m2 < 18) continue;
      out.push({ ring: r, h: h + 0.04, b, m2: Math.round(m2), pot: Math.round(buildingPotential(m2, y1, a).kwh) });
      if (out.length >= 3500) return out;
    }
  }
  return out;
}

/** Раскраска солнечного потенциала для ВСЕХ зданий города (а не только внутри одного района Microsoft). */
function refreshOsmChoro() {
  if (!map?.getSource('osm-choro')) return;
  if (!S.choro || map.getZoom() < 13.5) { setData('osm-choro', empty); return; }
  const osmB = collectVisibleOsmBuildings();
  (window as any).__osmChoroN = osmB.length;
  setData('osm-choro', {
    type: 'FeatureCollection',
    features: osmB.map((x) => ({
      type: 'Feature',
      properties: { h: x.h, b: x.b, pot: x.pot },
      geometry: { type: 'Polygon', coordinates: [[...x.ring, x.ring[0]]] },
    })),
  });
}

function buildHeat() {
  if (!map?.getSource('heat')) return;
  // для района и города — всегда таблица PVGIS для центра города, юг 30° (не зависит от выбранного дома)
  const a = A(); const y1 = cachedYield(app.city, 30, 0).E_y;
  const pts: any[] = [], coal: any[] = []; let n = 0, kwp = 0, kwh = 0;
  akHouses = []; if (!precomputed || S.akScope === 'view') { streetLines = []; loadStreets(); }

  if (S.akScope === 'view') {
    // Весь видимый участок карты (Microsoft в кадре + все здания OpenStreetMap в кадре без дублей)
    const bnd = map.getBounds();
    const inView = (c: LngLat) => c[0] >= bnd.getWest() && c[0] <= bnd.getEast() && c[1] >= bnd.getSouth() && c[1] <= bnd.getNorth();
    const msSrc = cityFpLoaded === app.city && cityFootprints.features?.length ? cityFootprints.features : footprints.features;
    const seenC = new Set<string>();
    const addPoly = (ring: LngLat[], stProp?: string) => {
      const area = polygonAreaM2(ring);
      if (area < S.akMin || area > S.akMax) return;
      const c = centroid(ring); if (!inView(c)) return;
      const ck = `${c[0].toFixed(5)},${c[1].toFixed(5)}`; if (seenC.has(ck)) return; seenC.add(ck);
      const p = buildingPotential(area, y1, a); n++; kwp += p.kwp; kwh += p.kwh;
      pts.push({ type: 'Feature', properties: { w: Math.min(1, p.kwh / 20000) }, geometry: { type: 'Point', coordinates: c } });
      const isCoal = hash(c) < 0.73;
      if (isCoal) coal.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: c } });
      akHouses.push({ c, area, kwp: p.kwp, kwh: p.kwh, coal: isCoal, street: stProp || nearestStreet(c) });
    };
    for (const f of msSrc) { if (f.properties?.dup) continue; addPoly(f.geometry.coordinates[0].slice(0, -1), f.properties?.st); }
    for (const o of collectVisibleOsmBuildings()) addPoly(o.ring);
  } else {
    const src = S.akScope === 'city' && cityFpLoaded === app.city && cityFootprints.features?.length
      ? cityFootprints.features
      : (footprints.features.length ? footprints.features : map.queryRenderedFeatures({ layers: ['osm-3d'] } as any));
    for (const f of src) {
      const g = f.geometry; if (g.type !== 'Polygon') continue;
      const ring = g.coordinates[0].slice(0, -1) as LngLat[]; const area = polygonAreaM2(ring);
      if (area < S.akMin || area > S.akMax) continue;
      const p = buildingPotential(area, y1, a); n++; kwp += p.kwp; kwh += p.kwh;
      const c = centroid(ring);
      pts.push({ type: 'Feature', properties: { w: Math.min(1, p.kwh / 20000) }, geometry: { type: 'Point', coordinates: c } });
      const isCoal = hash(c) < 0.73; // ДЕМО-ДАННЫЕ
      if (isCoal) coal.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: c } });
      akHouses.push({ c, area, kwp: p.kwp, kwh: p.kwh, coal: isCoal, street: f.properties?.st ?? (precomputed ? '' : nearestStreet(c)) });
    }
  }
  let co2Sum = (kwh * a.gridCo2) / 1000;
  if (S.akScope === 'city' && S.akMin === 40 && S.akMax === 300 && a.gridCo2 === 0.805) {
    // согласуем сумму округлённых районных значений с таблицей districts-index.json на главной странице (35 643 т по Астане)
    const byDist = new Map<string, number>();
    for (const f of (cityFpLoaded === app.city && cityFootprints.features?.length ? cityFootprints.features : [])) {
      const ar = polygonAreaM2(f.geometry.coordinates[0].slice(0, -1));
      if (ar < 40 || ar > 300) continue;
      const p = buildingPotential(ar, y1, a);
      const dId = f.properties?.dist || 'd';
      byDist.set(dId, (byDist.get(dId) || 0) + p.kwh);
    }
    if (byDist.size > 1) co2Sum = [...byDist.values()].reduce((s, dkwh) => s + Math.round((dkwh * a.gridCo2) / 1000), 0);
  }
  heatStats = { n, kwp, kwh, co2: co2Sum, coal: coal.length };
  setData('heat', { type: 'FeatureCollection', features: pts }); setData('coal', { type: 'FeatureCollection', features: coal });
}
function akimatView(): string {
  const facts = AKIMAT_FACTS[app.city];
  const a = A();
  const maxSim = Math.max(10, heatStats.n || 100);
  const simN = Math.min(maxSim, Math.max(10, S.pilotN));
  const sim = akimatPilotSim(akHouses, simN, a, S.pilotSub);
  const scopeDesc = S.akScope === 'district'
    ? `Все контуры Microsoft в вырезке ${bboxLabel()} площадью ${fmt(S.akMin)}–${fmt(S.akMax)} м² (фильтр частных домов — оценка; включая дома, которые есть и в OSM) × 50% полезной площади (оценка) × PVGIS для центра города, юг 30°. Не зависит от масштаба карты.`
    : S.akScope === 'city'
    ? `Сводка по всем ${DISTRICTS[app.city].length} оцифрованным районам частного сектора г. ${CITIES[app.city].name} (контуры Microsoft ${fmt(S.akMin)}–${fmt(S.akMax)} м² × PVGIS центра города).`
    : `Все здания в текущем окне карты (контуры Microsoft + OpenStreetMap без дублей) площадью ${fmt(S.akMin)}–${fmt(S.akMax)} м². Двигайте карту в любой район города — расчёт обновится автоматически.`;
  return `
  <div class="card"><h3>${ic('landmark')} Потенциал крыш ${S.akScope === 'city' ? 'города' : S.akScope === 'view' ? 'видимого квартала' : 'района'}</h3>
    <div class="ak-scopes" role="group" aria-label="Масштаб расчёта">
      <button data-akscope="district" class="${S.akScope === 'district' ? 'on' : ''}">Район</button>
      <button data-akscope="city" class="${S.akScope === 'city' ? 'on' : ''}">Все районы (${DISTRICTS[app.city].length})</button>
      <button data-akscope="view" class="${S.akScope === 'view' ? 'on' : ''}">Весь экран (OSM+MS)</button>
    </div>
    ${DISTRICTS[app.city].length > 1 && S.akScope === 'district' ? `<div class="ak-dists">${DISTRICTS[app.city].map((d, i) => `<button class="btn sm ${d.id === S.district ? 'on' : ''}" data-district="${i}">${esc(d.name.split('(')[0].trim())}</button>`).join('')}</div>` : ''}
    <p class="xs muted" style="margin:4px 0 10px">${scopeDesc}</p>
    <div class="kpis"><div class="kpi"><small>Домов</small><b>${fmt(heatStats.n)}</b></div><div class="kpi"><small>Потенциал</small><b>${fmt(heatStats.kwp / 1000, 1)} <i>МВт</i></b></div>
    <div class="kpi"><small>Выработка</small><b>${fmt(heatStats.kwh / 1e6, 1)} <i>ГВт·ч/год</i></b></div><div class="kpi"><small>Минус CO₂</small><b>${fmt(heatStats.co2)} <i>т/год</i></b></div></div>
    <div class="akf"><label>Площадь от <input id="akMin" type="number" min="0" step="10" value="${S.akMin}"></label><label>до <input id="akMax" type="number" min="0" step="10" value="${S.akMax}"> м²</label></div>
    <label class="chk" style="margin-top:10px"><input type="checkbox" id="coalToggle" ${S.showCoal ? 'checked' : ''}> Дома на угле <span class="badge bad">ДЕМО-ДАННЫЕ</span></label>
    <p class="xs muted">Слой «уголь» смоделирован (доля 73% — по ДЧС для Астаны${app.city === 'astana' ? '' : ', для этого города данных нет'}; адреса случайные: ${fmt(heatStats.coal)} точек). Реальный слой — только из данных акимата/газовиков.</p></div>
  <div class="card"><h3>${ic('bar-chart-3')} Расчёт субсидии («Чистая улица») <span class="badge warn">оценка</span></h3>
    <p class="xs muted" style="margin:4px 0 8px">Если акимат поддержит переход первых <b>${fmt(sim.n)}</b> самых эффективных крыш при софинансировании <b>${sim.subsidyPct}%</b>:</p>
    <label class="row" style="border:0;padding:2px 0"><span>Домов в пилоте: <b id="pilotNV">${fmt(sim.n)}</b></span></label>
    <input type="range" id="pilotN" min="10" max="${maxSim}" step="10" value="${simN}">
    <div class="row"><span>Доля субсидии акимата</span><select id="pilotSub">${[0, 20, 30, 50, 70].map((p) => `<option value="${p}" ${S.pilotSub === p ? 'selected' : ''}>${p}%</option>`).join('')}</select></div>
    <div class="row"><span>Бюджет акимата / жителей</span><b>${fmt(sim.akimatSubsidyMlnTg, 1)} / ${fmt(sim.residentShareMlnTg, 1)} млн ₸</b></div>
    <div class="row"><span>Мощность и выработка пилота</span><b>${fmt(sim.kwp / 1000, 2)} МВт · ${fmt(sim.mwhYear)} МВт·ч/год</b></div>
    <div class="row"><span>Экологический эффект за год</span><b>−${fmt(sim.co2TonsYear)} т CO₂ · −${fmt(sim.coalAvoidedTonsYear)} т угля</b></div>
  </div>
  <div class="card"><h3 style="margin-bottom:6px">${ic('list-ordered')} Топ улиц по потенциалу</h3>${topStreetsHtml()}
    <button class="btn sm" id="csvBtn" style="margin-top:8px">${ic('download')} Скачать CSV (${fmt(akHouses.length)} домов)</button>
    <p class="xs muted" style="margin-top:6px">Улица — ближайшая подписанная улица OSM в радиусе ≈100 м (оценка). Колонка «уголь» — ДЕМО-ДАННЫЕ.</p></div>
  <div class="card"><h3>Реальные цифры</h3><ul class="facts">${facts.length ? '' : '<li>Сверенных цифр акимата по этому городу у нас пока нет — показываем только расчёт по контурам крыш.</li>'}${facts.map((f) => `<li>${f.text}${f.url ? ` — <a href="${f.url}" target="_blank" rel="noopener">источник</a>` : ''}</li>`).join('')}<li>${NET_METERING_FACT.text} — <a href="${NET_METERING_FACT.url}" target="_blank" rel="noopener">источник</a></li></ul></div>`;
}
let leadsCache: Lead[] = []; let leadsNeedLogin = false;
async function loadLeads(): Promise<Lead[]> {
  // без входа сервер ответит 401 — не дёргаем его, а показываем подсказку «войдите как монтажник»
  const me = await api.me().catch(() => null);
  leadsNeedLogin = !me || (me.role !== 'installer' && me.role !== 'resident');
  if (leadsNeedLogin) leadsCache = [];
  else try { leadsCache = await api.leads.list(); } catch { leadsCache = []; }
  if (S.tab === 'leads') renderAll();
  return leadsCache;
}
function leadsView(): string {
  const ls = leadsCache;
  if (leadsNeedLogin) return `<div class="hint-empty"><div class="bigic">${ic('log-in')}</div><h3>Войдите как монтажник</h3><p class="muted small">Заявки жителей видит только монтажник. Демо-аккаунты — в README.</p><a class="btn primary" href="#/cabinet">Войти</a></div>`;
  if (!ls.length) return `<div class="hint-empty"><div class="bigic">${ic('map-pinned')}</div><h3>Заявок пока нет</h3><p class="muted small">Заявки появляются, когда житель нажимает «Заявка монтажнику». Для демо добавьте их в кабинете монтажника.</p><a class="btn pri" href="#/cabinet">${ic('layout-dashboard')} Кабинет</a></div>`;
  const kwp = ls.reduce((a, l) => a + l.kwp, 0);
  return `<div class="card"><h3>${ic('wrench')} Заявки на карте</h3><p class="xs muted" style="margin:4px 0 8px">${ls.some((l) => l.demo) ? 'Демо-режим: заявки только из этого браузера.' : 'Заявки с сервера: новые в ваших городах и взятые вами.'}</p>
    <div class="kpis"><div class="kpi"><small>Заявок</small><b>${ls.length}</b></div><div class="kpi"><small>Суммарно</small><b>${fmt(kwp, 1)} <i>кВт</i></b></div></div></div>
    <div class="card" style="display:grid;gap:6px">${ls.map((l) => `<button class="btn block" style="justify-content:space-between" data-geo="${l.lon},${l.lat}"><span>${ic('map-pin')} ${STATUS[l.status].ru}</span><small>${fmt(l.roofM2)} м² · ${fmt(l.kwp, 1)} кВт</small></button>`).join('')}</div>`;
}
function topStreets(n = 7) {
  const m = new Map<string, { n: number; kwp: number; kwh: number; coal: number }>();
  for (const h of akHouses) { if (!h.street) continue; const x = m.get(h.street) || { n: 0, kwp: 0, kwh: 0, coal: 0 }; x.n++; x.kwp += h.kwp; x.kwh += h.kwh; x.coal += h.coal ? 1 : 0; m.set(h.street, x); }
  return [...m.entries()].sort((a, b) => b[1].kwh - a[1].kwh).slice(0, n);
}
function topStreetsHtml(): string {
  const t = topStreets(); if (!t.length) return '<p class="small muted">Приблизьте карту к частному сектору — подписи улиц загружаются с тайлами.</p>';
  const mx = t[0][1].kwh;
  return `<div class="top">${t.map(([name, x], i) => `<div class="trow"><span class="n">${i + 1}</span><span class="nm">${esc(name)}<i style="width:${(x.kwh / mx) * 100}%"></i></span><b>${fmt(x.kwp)} кВт</b><small>${x.n} дом.</small></div>`).join('')}</div>`;
}
function bboxLabel() {
  const dd = districtOf(app.city, S.district); const [x0, y0, x1, y1] = dd.bbox; const lat = ((y0 + y1) / 2) * Math.PI / 180;
  return `${((x1 - x0) * 111.32 * Math.cos(lat)).toFixed(1).replace('.', ',')}×${((y1 - y0) * 111.2).toFixed(1).replace('.', ',')} км (${dd.id === 'kenesary' ? 'частный сектор у ул. Кенесары' : dd.id === 'north' && app.city === 'almaty' ? 'частный сектор на севере Алматы' : `${CITIES[app.city].name}, ${dd.name}`})`;
}
function refreshAkimatPanel() { if (S.tab !== 'akimat') return; const b = $('#sbody'); const st = b.scrollTop; b.innerHTML = akimatView(); b.scrollTop = st; hydrateIcons(); }
export function akimatCsv(rows: AkHouse[]): string {
  const q = (v: string) => `"${v.replace(/"/g, '""')}"`;
  return ['lat,lon,area_m2,kwp_est,kwh_year_est,street_osm,coal_DEMO', ...rows.map((h) => [h.c[1].toFixed(6), h.c[0].toFixed(6), h.area.toFixed(0), h.kwp.toFixed(1), h.kwh.toFixed(0), q(h.street || ''), h.coal ? 1 : 0].join(','))].join('\n');
}
function download(name: string, text: string, type = 'text/csv') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: type + ';charset=utf-8' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function assumpView(): string {
  return `<div class="card"><h3>${ic('settings-2')} Допущения</h3><p class="xs muted" style="margin:4px 0 6px">Меняйте — расчёт пересчитается. <span class="badge warn">оценка</span> = нет надёжного источника.</p>
  ${S.assumptions.map((a) => `<div class="as"><div class="row" style="border:0;padding:0"><span class="small">${a.label}${a.source.estimate ? ' <span class="badge warn">оценка</span>' : ''}</span><span style="white-space:nowrap"><input data-k="${a.key}" type="number" step="any" value="${a.value}"> <small style="display:inline">${a.unit}</small></span></div>
  <small>${a.source.url ? `<a href="${a.source.url}" target="_blank" rel="noopener">${a.source.label}</a>` : a.source.label}</small></div>`).join('')}
  <button class="btn" id="resetAs" style="margin-top:10px">Сбросить</button></div>`;
}

// ---------- поиск ----------
let lastQ = 0; let qTimer: any;
function showDistricts(extra = '') {
  const s = $('#sugg');
  s.innerHTML = `${extra}<div class="hd">Районы · ${CITIES[app.city].name}</div>${DISTRICTS[app.city].map((d, i) => `<button data-district="${i}">${ic('map-pin')}<span>${d.name}${d.note ? ` <span class="badge">${d.note}</span>` : ''}</span></button>`).join('')}`;
  s.classList.add('show'); hydrateIcons();
}
async function geocode(q: string) {
  const wait = Math.max(0, 1100 - (Date.now() - lastQ)); // политика Nominatim: не чаще 1 запроса в секунду
  await new Promise((r) => setTimeout(r, wait)); lastQ = Date.now();
  const [lon, lat] = CITIES[app.city].center; const d = 0.45;
  const localUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=kz&accept-language=ru&bounded=1&viewbox=${lon - d},${lat + d},${lon + d},${lat - d}&q=${encodeURIComponent(q)}`;
  try {
    let r = await fetch(localUrl, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(String(r.status));
    let j: any[] = await r.json();
    // если в пределах текущего города не нашлось — ищем по всему Казахстану (любой город или посёлок РК)
    if (!j.length) {
      const kzUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=kz&accept-language=ru&q=${encodeURIComponent(q)}`;
      const r2 = await fetch(kzUrl, { headers: { Accept: 'application/json' } });
      if (r2.ok) j = await r2.json();
    }
    const s = $('#sugg');
    s.innerHTML = (j.length ? `<div class="hd">Адреса (Nominatim / OSM · весь Казахстан)</div>${j.map((x) => `<button data-geo="${x.lon},${x.lat}">${ic('map-pin')}<span>${esc(x.display_name)}</span></button>`).join('')}` : `<div class="hd">Ничего не найдено</div>`)
      + `<div class="hd">Районы · ${CITIES[app.city].name}</div>${DISTRICTS[app.city].map((dd, i) => `<button data-district="${i}">${ic('map-pin')}<span>${dd.name}</span></button>`).join('')}`;
    s.classList.add('show'); hydrateIcons();
  } catch { showDistricts(`<div class="hd" style="color:var(--bad)">Поиск недоступен — выберите район</div>`); }
}

// ---------- события ----------
function flyTo(c: [number, number], zoom = 18) { map!.flyTo({ center: c, zoom, pitch: S.mode3d ? 60 : 0, duration: 1800, essential: true }); }
function onUiInput(e: Event) {
  const el = e.target as HTMLInputElement;
  if (el.id === 'wHub') { W.hub = Number(el.value); const v = document.querySelector('#wHubV'); if (v) v.textContent = `${W.hub} м`; clearTimeout((window as any).__wt); (window as any).__wt = setTimeout(renderAll, 120); return; }
  if (el.id === 'landTables') { S.land.tablesUsed = Number(el.value); clearTimeout((window as any).__lt1); (window as any).__lt1 = setTimeout(renderAll, 80); return; }
  if (el.id === 'landTurbCnt') { S.land.turbCount = Number(el.value); clearTimeout((window as any).__lt2); (window as any).__lt2 = setTimeout(renderAll, 80); return; }
  if (el.id === 'landHub') { S.land.hubM = Number(el.value); clearTimeout((window as any).__lt3); (window as any).__lt3 = setTimeout(renderAll, 80); return; }
  if (el.id === 'landLoad') { S.land.monthlyLoadKwh = Math.max(200, Number(el.value) || 1000); clearTimeout((window as any).__lt4); (window as any).__lt4 = setTimeout(renderAll, 240); return; }
  if (el.id === 'pilotN') { S.pilotN = Number(el.value); const v = document.querySelector('#pilotNV'); if (v) v.textContent = fmt(S.pilotN); clearTimeout((window as any).__pt2); (window as any).__pt2 = setTimeout(refreshAkimatPanel, 100); return; }
  if (el.id === 'q') { clearTimeout(qTimer); const v = el.value.trim(); if (v.length < 3) { showDistricts(); return; } qTimer = setTimeout(() => geocode(v), 700); }
  if (el.id === 'panels') { S.panels = Number(el.value); updateRoofLayers(compute().rings); clearTimeout((window as any).__pt); (window as any).__pt = setTimeout(renderAll, 250); }
  if (el.id === 'sunMonth') { S.month = Number(el.value); S.day = 21; applySun(); syncSunUi(); }
  if (el.id === 'sunHour') { S.hour = Number(el.value); applySun(); syncSunUi(); }
  if (el.id === 'use' || el.id === 'coalTons' || el.dataset.k) {
    const k = el.dataset.k || (el.id === 'use' ? 'monthlyUse' : 'coalTons');
    const a = S.assumptions.find((x) => x.key === k); if (!a) return;
    a.value = Number(el.value);
    const saved = JSON.parse(localStorage.getItem('ks-assump-' + app.city) || '{}'); saved[k] = a.value; localStorage.setItem('ks-assump-' + app.city, JSON.stringify(saved));
    if (!el.dataset.k) { clearTimeout((window as any).__rt); (window as any).__rt = setTimeout(renderAll, 500); }
  }
}
function onUiChange(e: Event) {
  const el = e.target as HTMLInputElement;
  if (el.id === 'q') return;
  if (el.id === 'wTurb') { W.tid = el.value; renderAll(); return; }
  if (el.id === 'landTurb') { S.land.turbId = el.value; renderAll(); return; }
  if (el.id === 'batCap') { S.batKwh = Number(el.value) || 5; renderAll(); return; }
  if (el.id === 'pilotSub') { S.pilotSub = Number(el.value) || 30; refreshAkimatPanel(); return; }
  if (el.id === 'roofType') { S.flat = el.value === 'flat'; S.panels = -1; renderAll(); }
  if (el.id === 'coal') { S.hasCoal = el.checked; renderAll(); }
  if (el.id === 'coalToggle') { S.showCoal = el.checked; renderAll(); }
  if (el.id === 'sunOn') { S.sunOn = el.checked; applySun(); }
  if (el.id === 'akMin' || el.id === 'akMax') { S.akMin = Number(($('#akMin') as HTMLInputElement).value) || 0; S.akMax = Number(($('#akMax') as HTMLInputElement).value) || 1e9; buildHeat(); refreshAkimatPanel(); }
  if (el.id === 'city') switchCity(el.value as CityId);
  if (el.dataset.ly) setLayer(el.dataset.ly, el.checked);
  if (el.dataset.k) renderAll();
}
async function onUiClick(e: Event) {
  const el = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!el || !map) return;
  const id = el.id;
  if (el.dataset.akscope) {
    S.akScope = el.dataset.akscope as any;
    if (S.akScope === 'city') {
      await ensureCityFootprints(app.city);
      if (DISTRICTS[app.city].length > 1) map.flyTo({ center: CITIES[app.city].center, zoom: 12.2, pitch: 30, bearing: 0, duration: 1400, essential: true });
    }
    buildHeat(); refreshAkimatPanel(); return;
  }
  if (id === 'gpsBtn') {
    if (navigator.geolocation) navigator.geolocation.getCurrentPosition((p) => { flyTo([p.coords.longitude, p.coords.latitude], 18.6); map!.once('moveend', () => map!.once('idle', () => selectAt([p.coords.longitude, p.coords.latitude]))); }, () => toast('Геолокация не разрешена в браузере — введите адрес в поиск'), { timeout: 7000 });
    else toast('Геолокация недоступна в этом браузере');
    return;
  }
  if (el.dataset.tab) { if (el.dataset.tab === 'home' && S.showLeads) { S.showLeads = false; history.replaceState(null, '', '#/map'); } S.tab = el.dataset.tab; $('#sbody').scrollTop = 0; renderAll(); }
  if (el.dataset.district) { const d = DISTRICTS[app.city][Number(el.dataset.district)]; $('#sugg').classList.remove('show'); loadFootprints(app.city, d.id); flyTo(d.center, 16.6); }
  if (el.dataset.pick) { const [c, dId] = el.dataset.pick.split('/') as [CityId, string]; const d = districtOf(c, dId); if (c !== app.city) switchCity(c); loadFootprints(c, d.id); S.tab = 'home'; map.flyTo({ center: d.center, zoom: 16.4, pitch: S.mode3d ? 55 : 0, bearing: -20, duration: 2000, essential: true }); renderAll(); }
  if (el.dataset.geo) { const [lo, la] = el.dataset.geo.split(',').map(Number); $('#sugg').classList.remove('show'); flyTo([lo, la], 18.5); map!.once('moveend', () => map!.once('idle', () => selectAt([lo, la]))); }
  if (id === 'zin') map.zoomIn(); if (id === 'zout') map.zoomOut();
  if (id === 'compass') map.easeTo({ bearing: 0, pitch: S.mode3d ? 60 : 0, duration: 800 });
  if (id === 'm2d') { S.mode3d = false; S.person = false; map.easeTo({ pitch: 0, bearing: 0, duration: 900 }); renderCtrls(); }
  if (id === 'm3d') { S.mode3d = true; map.easeTo({ pitch: 60, bearing: -20, duration: 900 }); renderCtrls(); }
  if (id === 'satBtn') { S.sat = !S.sat; map.setLayoutProperty('sat', 'visibility', S.sat ? 'visible' : 'none'); renderCtrls(); }
  if (id === 'layersBtn' || id === 'layersClose') { S.layersOpen = !S.layersOpen; renderCtrls(); }
  if (el.dataset.mapstyle) { if (el.dataset.mapstyle !== app.theme) document.querySelector<HTMLButtonElement>('#theme')?.click(); }
  if (id === 'measureBtn') { S.measuring = !S.measuring; if (S.measuring) { S.drawing = false; S.measPts = []; } renderMeasure(); renderCtrls(); }
  if (id === 'measureClear') { S.measPts = []; renderMeasure(); }
  if (el.dataset.crumb) crumbGo(el.dataset.crumb);
  if (id === 'personBtn' || id === 'personBtn2') {
    S.person = !S.person || id === 'personBtn2';
    if (S.person) { const c = S.roof ? centroid(S.roof) : (map.getCenter().toArray() as LngLat); S.mode3d = true; map.easeTo({ center: c as any, zoom: 20.6, pitch: 78, duration: 1600 }); }
    else map.easeTo({ zoom: 18.5, pitch: 60, duration: 1000 });
    renderCtrls();
  }
  if (id === 'myHouse') {
    const h = (await api.houses.list().catch(() => [])).find((x) => x.city === app.city);
    if (h) { openSaved(h.id); return; }
    if (navigator.geolocation) navigator.geolocation.getCurrentPosition((p) => flyTo([p.coords.longitude, p.coords.latitude], 18), () => toast('Сохранённых домов нет, геолокация недоступна — выберите район в поиске'), { timeout: 6000 });
    else toast('Сохранённых домов нет — выберите район в поиске');
  }
  if (el.dataset.wterr) { W.terrain = el.dataset.wterr as any; renderAll(); return; }
  if (el.dataset.wcnt) { W.count = Number(el.dataset.wcnt) || 1; renderAll(); return; }
  if (id === 'modeLandTab' || id === 'welcomeLandBtn' || id === 'goLandFromWind') { void openLand(S.land.presetId === 'custom' ? 'agro-farm' : S.land.presetId); return; }
  if (el.dataset.lpreset) { void openLand(el.dataset.lpreset); return; }
  if (el.dataset.lreg) { S.land.regime = el.dataset.lreg as any; S.land.tablesUsed = undefined; renderAll(); return; }
  if (id === 'landToHome') { S.tab = 'home'; renderAll(); return; }
  if (id === 'landAskAi') { openAssistant(root, asstOpts(), `Оптимизируй участок ${lastLand ? lastLand.areaLabel : '2,4 га'}: соотношение наземной СЭС и ветряков на зиму`); return; }
  if (id === 'landDrawBtn') { S.drawing = true; S.drawTarget = 'land'; S.drawPts = []; if (innerWidth <= 900) setSheetSnap('peek'); renderCtrls(); toast('Обведите углы участка на карте или кнопкой «+ Точка»'); return; }
  if (id === 'drawBtn') { S.drawing = true; S.drawTarget = 'auto'; S.drawPts = []; if (innerWidth <= 900) setSheetSnap('peek'); renderCtrls(); }
  if (id === 'drawAddCenter') { const c = map.getCenter(); S.drawPts.push([c.lng, c.lat]); drawPreview(); return; }
  if (id === 'drawUndo') { S.drawPts.pop(); drawPreview(); return; }
  if (id === 'finishBtn') finishDraw();
  if (id === 'cancelBtn') { S.drawing = false; S.drawPts = []; S.drawTarget = 'auto'; setData('draw', empty); renderCtrls(); }
  if (id === 'demoHouse') selectExample({ zoom: 19.6, pitch: 60, bearing: -25 });
  if (el.dataset.variant) { S.panels = Number(el.dataset.variant); renderAll(); growPanels(900); }
  if (id === 'sunPlay') playDay();
  if (el.dataset.sunp) sunPreset(el.dataset.sunp);
  if (id === 'measureDone') { S.measuring = false; S.measPts = []; renderMeasure(); renderCtrls(); }
  if (['drawBtn', 'measureBtn', 'tourBtn', 'asstBtn', 'personBtn', 'myHouse', 'modeAkimat'].includes(id) && S.layersOpen) { S.layersOpen = false; renderCtrls(); }
  if (id === 'tourBtn' || id === 'tourBtn2' || id === 'onbTour') { localStorage.setItem('ks-onb', '1'); $('#onb').hidden = true; runTour(); }
  if (id === 'onbOk' || id === 'onbOk2') { localStorage.setItem('ks-onb', '1'); $('#onb').hidden = true; }
  if (id === 'tourStop') stopTour();
  if (id === 'csvBtn') { download(`kun-shatyr-${app.city}-potential.csv`, akimatCsv(akHouses)); toast('CSV сохранён (колонка coal — демо)'); }
  if (id === 'shareBtn') {
    const url = shareUrl(); if (!url) return;
    $('#shareOut').innerHTML = `<div class="card"><input readonly value="${esc(url)}" id="shareUrl" aria-label="Ссылка"><p class="xs muted" style="margin-top:6px">Всё состояние — в самой ссылке, сервер не нужен. Личных данных в ссылке нет.</p></div>`;
    ($('#shareUrl') as HTMLInputElement).select();
    try { await navigator.clipboard.writeText(url); toast('Ссылка скопирована'); } catch { toast('Скопируйте ссылку из поля'); }
  }
  if (id === 'asstBtn' || id === 'asstBtn2') { if (assistantOpen() && id === 'asstBtn') closeAssistant(); else openAssistant(root, asstOpts()); return; }
  if (id === 'reportBtn') { saveReport(); location.hash = '#/report'; }
  if (id === 'resetAs') { localStorage.removeItem('ks-assump-' + app.city); S.assumptions = defaultAssumptions(app.city); renderAll(); }
  if (id === 'saveHouse') {
    const { area, s } = compute(); if (!s || !S.roof) return;
    const c = centroid(S.roof);
    try {
      const h = await api.houses.save({ city: app.city, title: `Дом ${CITIES[app.city].name}, ${c[1].toFixed(4)}, ${c[0].toFixed(4)}`, ring: S.roof, roofH: S.roofH, flat: S.flat, panels: S.panels, hasCoal: S.hasCoal,
        metrics: { roofM2: area, kwp: s.kwp, kwhYear: s.kwhYear, savingsYear: s.savingsYear, paybackYears: s.paybackYears, co2Tons: s.co2Tons, yieldSource: S.yield?.source === 'pvgis-live' ? 'PVGIS live' : 'PVGIS, заранее посчитано' } });
      S.savedHouseId = h.id; toast((await api.mode()) === 'server' ? 'Сохранено в кабинете' : 'Сохранено в этом браузере (демо-режим)');
    } catch (e) { toast(e instanceof ApiError && e.status === 401 ? 'Войдите как житель (Кабинет), чтобы сохранить дом' : errText(e)); }
  }
  if (id === 'roofEdBtn') { openRoofEditor(); return; }
  if (id === 'windBtn') { openWind(); return; }
  if (id === 'editReset') { S.edit = null; S.panels = -1; renderAll(); return; }
  if (id === 'leadBtn') { $('#leadForm').innerHTML = leadFormHtml(); hydrateIcons(); }
  if (id === 'leadSave') await submitLead();
  if (id === 'explainBtn') {
    const { area, s } = compute(); if (!s) return;
    $('#explainOut').innerHTML = '<p class="muted small">…</p>';
    const f: ExplainFacts = { city: CITIES[app.city].name, roofM2: area, kwp: s.kwp, kwh: s.kwhYear, savings: s.savingsYear, payback: s.paybackYears, co2: s.co2Tons, hasCoal: S.hasCoal, plan: planSteps(s) };
    const r = await explain(f, app.lang);
    $('#explainOut').innerHTML = `<div class="ai">${r.mode === 'ai' ? '<span class="badge ok">ИИ</span>' : '<span class="badge warn">шаблон, без ИИ (ключ не подключён)</span>'}<p style="margin-top:6px">${esc(r.text).replace(/\n/g, '<br>')}</p></div>`;
  }
}

function switchCity(c: CityId) {
  setCity(c); S.terrain = !!TERRAIN_DEFAULT[c]; S.akScope = 'district'; applyTerrain(); clearHover(); S.roof = null; S.yield = null; S.assumptions = loadAssumptions(c); S.person = false;
  map?.jumpTo({ center: CITIES[c].center, zoom: CITIES[c].zoom, pitch: S.mode3d ? 60 : 0, bearing: S.mode3d ? -20 : 0 });
  S.district = DISTRICTS[c][0].id; setOsmFilter(); loadFootprints(c, S.district); if (S.choro) setData('osm-choro', empty); renderAll();
}
async function openSaved(hid: string) {
  const h = await api.houses.get(hid).catch(() => undefined); if (!h || !map) return;
  if (h.city !== app.city) switchCity(h.city);
  S.flat = h.flat; S.hasCoal = h.hasCoal; S.panels = h.panels;
  const c = centroid(h.ring);
  map.jumpTo({ center: c as any, zoom: 19.4, pitch: S.mode3d ? 60 : 0 });
  selectRoof(h.ring, h.roofH, 'сохранённый дом', true);
}

// Фиксированный дом-пример (EXAMPLE_HOUSE) — не зависит от загруженных тайлов
function exampleFeature(city: CityId = app.city): any {
  const ex = EXAMPLE_HOUSE[city];
  if (ex && S.district === DISTRICTS[city][0].id) return footprints.features.find((x: any) => x.properties.id === ex.id);
  // для новых районов — детерминированно: дом 100–200 м² (не дубль OSM), ближайший к центру района
  const d = districtOf(city, S.district); let best: any = null, bd = 1e9;
  for (const f of footprints.features) { if (f.properties.dup) continue; const r = f.geometry.coordinates[0].slice(0, -1); const a = polygonAreaM2(r); if (a < 100 || a > 200) continue; const c = centroid(r); const dd = (c[0] - d.center[0]) ** 2 + (c[1] - d.center[1]) ** 2; if (dd < bd) { bd = dd; best = f; } }
  return best;
}
const exampleNote = (city: CityId) => EXAMPLE_HOUSE[city] && S.district === DISTRICTS[city][0].id ? EXAMPLE_HOUSE[city]!.note : `дом у центра района «${districtOf(city, S.district).name}»`;
function selectExample(view?: { zoom: number; pitch: number; bearing?: number }) {
  const f = exampleFeature(); if (!f || !map) return null;
  const ring = f.geometry.coordinates[0].slice(0, -1) as LngLat[]; const c = centroid(ring);
  if (view) { map.jumpTo({ center: c as any, ...view }); S.mode3d = view.pitch > 5; }
  S.flat = true;
  map.once('idle', () => selectRoof(ring, f.properties.h || 4, `дом-пример: ${exampleNote(app.city)}; контур Microsoft ML Footprints`));
  map.triggerRepaint();
  return c;
}
(window as any).__selectExample = selectExample;
// для скриншотов и демо
(window as any).__selectFirst = (i = 0, view?: { zoom: number; pitch: number; bearing?: number }) => {
  const f = footprints.features.filter((x: any) => { if (x.properties.dup) return false; const a = polygonAreaM2(x.geometry.coordinates[0].slice(0, -1)); return a > 140 && a < 260; })[i];
  if (!f || !map) return null;
  const ring = f.geometry.coordinates[0].slice(0, -1); const c = centroid(ring);
  if (view) { map.jumpTo({ center: c as any, ...view }); S.mode3d = view.pitch > 5; }
  map.once('idle', () => selectRoof(ring, f.properties.h || 4, 'контур Microsoft ML Footprints (нейросеть по спутнику)'));
  map.triggerRepaint();
  return c;
};

// ---------- v3: поделиться и отчёт ----------
// ---------- v4 (блок 3): рельеф, хороплет, наведение, хлебные крошки, измерения, панель слоёв ----------
const CHORO_STOPS = [6000, 14000, 22000, 32000];
function msColor(): any {
  const arch = app.theme === 'dark'
    ? ['interpolate', ['linear'], ['coalesce', ['get', 'm2'], 110], 60, '#324158', 140, '#3d4f6c', 260, '#4a6082']
    : ['interpolate', ['linear'], ['coalesce', ['get', 'm2'], 110], 60, '#efe3ce', 140, '#e5d4b7', 260, '#d7c1a1'];
  const base = S.choro ? ['interpolate', ['linear'], ['coalesce', ['get', 'pot'], 0], CHORO_STOPS[0], '#fef9c3', CHORO_STOPS[1], '#fde047', CHORO_STOPS[2], '#EE9B0F', CHORO_STOPS[3], '#ea580c'] : arch;
  return ['case', ['boolean', ['feature-state', 'hover'], false], app.theme === 'dark' ? '#fcd34d' : '#fbbf24', base];
}
function applyTerrain() {
  if (!map) return;
  try { map.setTerrain(S.terrain ? { source: 'dem3d', exaggeration: 1.2 } : null as any); } catch { /* */ }
  if (map.getLayer('hills')) map.setLayoutProperty('hills', 'visibility', S.terrain ? 'visible' : 'none');
}
function setLayer(id: string, on: boolean) {
  if (!map) return;
  if (id === 'sat') { S.sat = on; map.setLayoutProperty('sat', 'visibility', on ? 'visible' : 'none'); }
  if (id === 'terrain') { S.terrain = on; applyTerrain(); }
  if (id === 'choro') {
    S.choro = on;
    map.setPaintProperty('ms-3d', 'fill-extrusion-color', msColor());
    if (map.getLayer('osm-choro')) map.setLayoutProperty('osm-choro', 'visibility', on ? 'visible' : 'none');
    if (on) { void ensureCityFootprints(app.city); refreshOsmChoro(); } else setData('osm-choro', empty);
  }
  if (id === 'osm') { S.osm = on; map.setLayoutProperty('osm-3d', 'visibility', on ? 'visible' : 'none'); }
  if (id === 'sun') { S.sunOn = on; applySun(); }
  renderCtrls(); renderLegend(); hydrateIcons();
}
function renderLayersPop() {
  const el = $('#layersPop'); if (!el) return; el.hidden = !S.layersOpen; if (!S.layersOpen) return;
  const row = (id: string, on: boolean, icn: string, label: string, hint = '') => `<label class="ly"><span>${ic(icn)}</span><span><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</span><input type="checkbox" class="sw-toggle" data-ly="${id}" ${on ? 'checked' : ''}></label>`;
  const tool = (id: string, icn: string, label: string, extra = '') => `<button class="tool" id="${id}" ${extra}>${ic(icn)}<span>${label}</span></button>`;
  el.innerHTML = `<div class="pop-h"><b>Ещё</b><button class="btn ghost icon" id="layersClose" aria-label="Закрыть">${ic('x')}</button></div>
    <div class="pop-sec">Инструменты</div>
    <div class="tools">
      ${tool('drawBtn', 'pen-line', 'Обвести крышу / поле')}
      ${tool('measureBtn', 'ruler', 'Линейка')}
      ${tool('myHouse', 'locate', 'Мой дом')}
      ${tool('personBtn', 'person-standing', 'Вид с улицы')}
      ${tool('tourBtn', 'play', 'Демо-тур')}
      ${tool('asstBtn', 'message-circle', 'Помощник')}
    </div>
    <div class="pop-sec">Слои</div>
    ${row('sun', S.sunOn, 'sun', 'Солнце и тени', 'время и дата внизу карты')}
    ${row('choro', S.choro, 'gauge', 'Потенциал крыш', 'цвет по выработке, кВт·ч/год')}
    ${row('terrain', S.terrain, 'mountain', 'Рельеф', 'высоты Terrarium (AWS)')}
    ${row('sat', S.sat, 'satellite', 'Спутник', 'Esri World Imagery — демо')}
    ${row('osm', S.osm, 'building', 'Здания OpenStreetMap', 'объёмы из тайлов')}
    <div class="seg wide" style="margin:8px 0 2px"><button data-mapstyle="light" class="${app.theme === 'light' ? 'on' : ''}">${ic('sun')} Светлая</button><button data-mapstyle="dark" class="${app.theme === 'dark' ? 'on' : ''}">${ic('moon')} Тёмная</button></div>
    <div class="pop-sec">Режимы и разделы</div>
    <div class="tools two">
      ${tool('modeAkimat', 'landmark', 'Экран акимата', 'data-tab="akimat"')}
      <a class="tool" href="#/map?leads=1">${ic('map-pinned')}<span>Заявки (монтажник)</span></a>
      <a class="tool" href="#/shop">${ic('shopping-bag')}<span>Каталог СЭС и АКБ</span></a>
      <a class="tool" href="#/help">${ic('book-open')}<span>Справка и формулы</span></a>
    </div>`;
  hydrateIcons();
}
// наведение: подсветка контура и подсказка с потенциалом
let hoverId: number | null = null; let hoverRaf = 0;
let hovKey = '';
function clearHover() {
  if (hoverId != null && map?.getSource('ms')) map.setFeatureState({ source: 'ms', id: hoverId }, { hover: false });
  hoverId = null; const tip = $('#hovtip'); if (tip) tip.hidden = true;
  if (hovKey) { hovKey = ''; setData('hov', empty); }
  if (map && !S.drawing && !S.measuring) map.getCanvas().style.cursor = '';
}
/** Наведение: подсвечиваем ровно то здание, которое выберется по клику (тот же алгоритм pickBuilding). */
function onHover(e: maplibregl.MapMouseEvent) {
  if (hoverRaf || !map) return;
  hoverRaf = requestAnimationFrame(() => {
    hoverRaf = 0;
    if (tourOn || S.drawing || S.measuring || !map!.getLayer('ms-3d') || matchMedia('(hover: none)').matches) return clearHover();
    const hit = pickBuilding(e.point, false);
    if (!hit) return clearHover();
    map!.getCanvas().style.cursor = 'pointer';
    const key = `${hit.src}:${hit.ring[0]}`;
    if (key !== hovKey) { hovKey = key; setData('hov', { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { h: hit.h + 0.05, b: hit.base }, geometry: { type: 'Polygon', coordinates: [[...hit.ring, hit.ring[0]]] } }] }); }
    const m2 = polygonAreaM2(hit.ring); const multi = hit.h >= 10 || (hit.levels ?? 1) >= 4;
    const kwp = Math.min(200, Math.floor((m2 * 0.5) / (A().panelLen * A().panelWid)) * A().panelW / 1000);
    const tip = $('#hovtip');
    tip.innerHTML = `<b>${fmt(m2)} м²</b> в плане${multi ? ' · многоквартирный' : ''} · до ${fmt(kwp, 1)} кВт<br><span>${hit.src === 'ms' ? 'контур Microsoft' : 'здание OSM'} · нажмите для расчёта</span>`;
    tip.style.transform = `translate(${e.point.x + 14}px, ${e.point.y + 14}px)`; tip.hidden = false;
  });
}
// хлебные крошки «Город › Район › Дом»
function currentDistrict(): { name: string; center: [number, number] } | null {
  if (!map) return null; const c = map.getCenter(); const kx = Math.cos((c.lat * Math.PI) / 180);
  let best: any = null, bd = 1e9;
  for (const d of DISTRICTS[app.city]) { const dx = (d.center[0] - c.lng) * kx * 111, dy = (d.center[1] - c.lat) * 111; const dist = Math.hypot(dx, dy); if (dist < bd) { bd = dist; best = d; } }
  return bd < 3.5 ? best : null;
}
function renderCrumbs() {
  const el = $('#crumbs'); if (!el || !map) return;
  const d = map.getZoom() >= 13.5 ? (districtAtCenter() ?? currentDistrict()) : null;
  const house = S.tab === 'land' && S.landRing ? `Участок · ${fmtLandArea(polygonAreaM2(S.landRing)).split('(')[0].trim()}` : S.roof ? (() => { const c = centroid(S.roof!); const st = nearestStreet(c); return `Дом${st ? ' · ' + st : ''} · ${fmt(polygonAreaM2(S.roof!))} м²`; })() : '';
  const parts = [`<button data-crumb="city">${ic('map')} ${CITIES[app.city].name}</button>`];
  if (d) parts.push(`<button data-crumb="district">${esc(d.name)}</button>`);
  if (house) parts.push(`<button data-crumb="house" class="cur">${ic('house')} ${esc(house)}</button>`);
  el.innerHTML = parts.join(`<span class="sep">${ic('chevron-right')}</span>`); hydrateIcons();
}
function crumbGo(k: string) {
  if (!map) return;
  if (k === 'city') map.flyTo({ center: CITIES[app.city].center, zoom: 12.2, pitch: 0, bearing: 0, duration: 2200, curve: 1.6, essential: true });
  if (k === 'district') { const d = districtAtCenter() ?? currentDistrict(); if (d) map.flyTo({ center: d.center, zoom: 16.4, pitch: S.mode3d ? 55 : 0, bearing: -20, duration: 1800, essential: true }); }
  if (k === 'house' && S.roof) map.flyTo({ center: centroid(S.roof) as any, zoom: 19.2, pitch: S.mode3d ? 60 : 0, duration: 1500, essential: true });
}
// линейка: расстояние и площадь
function renderMeasure() {
  const pts = S.measPts; const out = $('#measureOut');
  const feats: any[] = pts.map((p) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: p } }));
  if (pts.length > 1) feats.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts } });
  if (pts.length > 2) feats.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...pts, pts[0]]] } });
  setData('measure', { type: 'FeatureCollection', features: S.measuring ? feats : [] });
  if (!out) return; out.hidden = !S.measuring;
  const m = measureStats(pts); const len = (x: number) => x >= 1000 ? `${fmt(x / 1000, 2)} км` : `${fmt(x, 1)} м`;
  out.innerHTML = `<b>${ic('ruler')} Измерение</b><div class="mrow"><span>Расстояние</span><b>${len(m.dist)}</b></div>${pts.length >= 3 ? `<div class="mrow"><span>Площадь</span><b>${fmt(m.area)} м²</b></div><div class="mrow"><span>Периметр</span><b>${len(m.perim)}</b></div>` : '<div class="xs muted">3+ точки — площадь</div>'}`;
  hydrateIcons();
}

// ---------- v4: контекст ассистента (дом, расчёт, допущения с источниками) ----------
export function asstCtx(): AsstCtx {
  const a = A(); const { area } = compute();
  const y = S.yield ?? cachedYield(app.city, 30, 0);
  const c = S.roof ? centroid(S.roof) : null; const street = c ? nearestStreet(c) : '';
  return {
    city: app.city, cityName: CITIES[app.city].name, lang: app.lang,
    activeTab: S.tab,
    house: S.roof && c ? { title: `Дом${street ? ' у ' + street : ''}, ${CITIES[app.city].name}`, roofM2: area, maxPanels: S.maxPanels, panels: S.panels, flat: S.flat, hasCoal: S.hasCoal, lat: c[1], lon: c[0], yieldSource: y.source === 'pvgis-live' ? 'PVGIS live' : 'PVGIS, заранее посчитано' } : null,
    land: S.landRing ? { areaM2: Math.round(polygonAreaM2(S.landRing)), regime: S.land.regime, turbId: S.land.turbId, turbCount: S.land.turbCount, hubM: S.land.hubM, monthlyLoadKwh: S.land.monthlyLoadKwh } : null,
    y: { E_y: y.E_y, E_m: y.E_m }, a, gas: gasPrice(app.city),
    sources: S.assumptions.map((x) => ({ key: x.key, label: x.label, value: x.value, unit: x.unit, src: x.source.label, url: x.source.url, estimate: !!x.source.estimate })),
  };
}
const asstOpts = () => ({
  getCtx: asstCtx,
  houseId: () => S.savedHouseId || undefined,
  onRecalc: (n: number) => { S.panels = n; renderAll(); growPanels(900); },
  onAction: (act: { target: string; panels?: number; presetId?: string }) => {
    if (act.panels && act.panels > 0) S.panels = act.panels;
    if (act.target === 'land') { void openLand(act.presetId || 'agro-farm'); return; }
    if (act.target === 'wind') { if (!S.roof) selectExample({ zoom: 19.6, pitch: 60, bearing: -25 }); setTimeout(() => openWind(), S.roof ? 20 : 650); return; }
    if (act.target === 'editor') { if (!S.roof) selectExample({ zoom: 19.6, pitch: 60, bearing: -25 }); setTimeout(() => openRoofEditor(), S.roof ? 20 : 650); return; }
    if (act.target === 'akimat') { S.tab = 'akimat'; renderAll(); return; }
    if (act.target === 'roof_pitched') { S.flat = false; S.panels = -1; renderAll(); return; }
    if (act.target === 'roof_flat') { S.flat = true; S.panels = -1; renderAll(); return; }
    renderAll();
  },
});

function shareUrl(): string | null {
  if (!S.roof) return null;
  const e = editActive() ? { p: S.edit!.panels.map((q) => [q.face, Math.round(q.u * 100) / 100, Math.round(q.v * 100) / 100, q.rot] as [string, number, number, 0 | 1]), k: Math.round(S.edit!.meanK * 1000) / 1000, l: Math.round(S.edit!.loss * 1000) / 1000, t: S.edit!.kind, a: Math.round(S.edit!.angle * 100) / 100 } : undefined;
  const st = { c: app.city, r: S.roof, h: S.roofH, f: S.flat, p: S.panels, k: S.hasCoal, u: A().monthlyUse, ...(e ? { e } : {}) };
  return `${location.origin}${location.pathname}#/map?s=${encodeShare(st)}`;
}
export interface ReportData { flat: boolean; at: string; city: string; c: LngLat; area: number; s: SolarResult; em: number[]; source: string; note: string; aspect: number; layout: string; use: number; tariff: number; plan: string[]; img: string; share: string; assumptions: { label: string; value: number; unit: string; est: boolean; src: string }[]; ins: ReturnType<typeof insulation>; hp: ReturnType<typeof heatPump>; rain: number; hasCoal: boolean; asst?: AsstCtx; kitNote?: string; windNote?: string }
function saveReport() {
  const { area, s } = compute(); if (!s || !S.roof) return;
  const a = A(); let img = '';
  try { img = map!.getCanvas().toDataURL('image/jpeg', 0.82); } catch { /* */ }
  const kitNote = cartSummary(readCart()).noteText || sessionStorage.getItem('ks-lead-kit') || '';
  const windNote = lastWind ? `${lastWind.t.name}, мачта ${W.hub} м: ≈${fmt(lastWind.kwh)} кВт·ч/год, ≈${fmt(lastWind.tg)} ₸/год (не CFD)` : '';
  const d: ReportData = { flat: S.flat, at: new Date().toISOString(), city: CITIES[app.city].name, c: centroid(S.roof), area, s, em: S.yield!.E_m, source: S.yield!.source === 'pvgis-live' ? 'PVGIS live' : 'PVGIS (заранее посчитано)', note: S.yield!.note, aspect: S.aspect, layout: S.layoutMode, use: a.monthlyUse, tariff: a.tariff, plan: planSteps(s), img, share: shareUrl() || '',
    assumptions: S.assumptions.map((x) => ({ label: x.label, value: x.value, unit: x.unit, est: !!x.source.estimate, src: x.source.label })), ins: insulation(a), hp: heatPump(a), rain: rainwater(area, CITIES[app.city].precipMm, a).m3, hasCoal: S.hasCoal, asst: asstCtx(),
    ...(kitNote ? { kitNote } : {}), ...(windNote ? { windNote } : {}) };
  try { sessionStorage.setItem('ks-report', JSON.stringify(d)); } catch { d.img = ''; sessionStorage.setItem('ks-report', JSON.stringify(d)); }
}

// ---------- v3: демо-тур для записи видео ----------
let tourOn = false;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
class TourStop extends Error {}
async function wait(ms: number) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (!tourOn) throw new TourStop(); await sleep(50); } }
function caption(html: string, step = '') {
  const el = $('#caption'); el.hidden = false;
  el.innerHTML = `${step ? `<span class="step">${step}</span>` : ''}<div>${html}</div><button class="btn sm ghost" id="tourStop" aria-label="Остановить тур">${ic('x')}</button>`; hydrateIcons();
}
function fly(o: any, ms: number) { map!.flyTo({ ...o, duration: ms, essential: true }); return wait(ms + 150); }
function ease(o: any, ms: number) { map!.easeTo({ ...o, duration: ms, essential: true }); return wait(ms + 150); }
function stopTour() { tourOn = false; $('#caption').hidden = true; document.body.classList.remove('touring'); }
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (tourOn) stopTour();
  else if (S.measuring) { S.measuring = false; S.measPts = []; renderMeasure(); renderCtrls(); }
  else if (S.layersOpen) { S.layersOpen = false; renderCtrls(); }
});
export async function runTour() {
  if (!map || tourOn) return;
  tourOn = true; document.body.classList.add('touring'); $('#onb').hidden = true;
  S.layersOpen = false; S.measuring = false; S.measPts = []; renderMeasure(); clearHover(); closeAssistant();
  const tour0 = performance.now(); (window as any).__tourMs = 0;
  try {
    while (!(window as any).__ready) await wait(200);
    if (app.city !== 'astana') switchCity('astana');
    await loadFootprints('astana', 'kenesary'); // тур всегда на доме-примере в Кенесары
    S.roof = null; S.tab = 'home'; S.month = 6; S.day = 21; S.hour = 13; S.flat = true; S.panels = -1; S.sunOn = true; S.details = false; map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); renderAll();
    const f = exampleFeature('astana');
    if (!f) throw new TourStop();
    const ring = f.geometry.coordinates[0].slice(0, -1) as LngLat[]; const c = centroid(ring);
    const a0 = A(); const asp = layoutBest(ring, { panelLen: a0.panelLen, panelWid: a0.panelWid, setback: a0.setback, rowPitch: a0.rowPitch, flat: true }, false).aspectDeg;
    const pre = liveYield(c[1], c[0], 30, a0.pvLoss, 'astana', asp); // прогреваем PVGIS заранее, чтобы шаги тура шли ровно
    map.jumpTo({ center: [71.43, 51.15], zoom: 11.2, pitch: 0, bearing: 0 });
    caption('<b>Астана.</b> Газ уже доступен ≈19,9 тыс. частных домов, но подключены только 14,4 тыс. — <b>≈5,5 тыс. домов не подключены</b> (акимат, 23.11.2026).', '1/7');
    await wait(2600);
    caption('Летим в частный сектор <b>Кенесары</b>. Бежевые дома нашла нейросеть Microsoft по спутнику — их нет в OSM.', '2/7');
    await fly({ center: CITIES.astana.center, zoom: 16.6, pitch: 55, bearing: -20 }, 4200);
    await pre;
    caption(`Нажимаем на крышу дома: контур ${fmt(polygonAreaM2(ring))} м² в плане…`, '3/7');
    await fly({ center: c, zoom: 19.5, pitch: 62, bearing: -35 }, 3800);
    await selectRoof(ring, f.properties.h || 4, `дом-пример: ${EXAMPLE_HOUSE.astana.note}; контур Microsoft ML Footprints`, false, false);
    caption('Панели раскладываются <b>вдоль длинной стороны крыши, к югу</b> — с отступами от края.', '3/7');
    await growPanels(2600); await wait(900);
    const { s } = compute();
    caption(s ? `Выработка по PVGIS (ЕС): <b>${fmt(s.kwhYear)} кВт·ч/год</b>, экономия <b>≈${fmt(s.savingsYear)} ₸/год</b>, окупаемость ${fmtYears(s.paybackYears)}, минус ${fmt(s.co2Tons, 1)} т CO₂.` : 'Карточка результата', '4/7');
    $('#sbody').scrollTop = 0;
    await ease({ bearing: 25 }, 5000);
    caption('Солнце и тени: прокручиваем летний день — видно, когда крышу затеняют соседи.', '5/7');
    for (let hh = 7; hh <= 20; hh++) { S.hour = hh; applySun(); syncSunUi(); await wait(330); }
    S.month = 12; S.hour = 13; applySun(); syncSunUi();
    { const em = S.yield!.E_m; const mx = Math.max(...em); const bm = em.indexOf(mx); const alt = Math.round(((window as any).__sun?.altitude) ?? 0);
      caption(`А это 21 декабря в 13:00: солнце всего ${alt}° над горизонтом, тени длинные — в декабре панели дают в <b>${(mx / em[11]).toFixed(1).replace('.', ',')} раза меньше</b>, чем в ${MONTHS_GEN[bm]} (PVGIS).`, '5/7'); }
    await wait(2600);
    caption('Три варианта: эконом, оптимум, максимум — житель выбирает по бюджету. Заявку получает монтажник.', '6/7');
    S.details = true; renderAll(); $('#variantsCard')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const v = variants(S.maxPanels, S.yield!, A());
    for (const x of v) { S.panels = x.r.panels; renderAll(); $('#variantsCard')?.scrollIntoView({ block: 'center' }); updateRoofLayers(compute().rings); await wait(1500); }
    S.panels = v[1]?.r.panels ?? S.panels; S.details = localStorage.getItem('ks-details') === '1'; renderAll();
    S.month = 6; S.hour = 13; applySun();
    caption('<b>Экран акимата:</b> тепловая карта потенциала крыш, топ улиц и выгрузка CSV. Слой «уголь» — ДЕМО-ДАННЫЕ.', '7/7');
    S.tab = 'akimat'; renderAll();
    await fly({ center: CITIES.astana.center, zoom: 15.2, pitch: 35, bearing: 0 }, 3500);
    refreshAkimatPanel(); await wait(3500);
    caption('<b>Күн-шатыр</b> — посчитайте свою крышу за минуту. Бесплатно для жителей.', '');
    await wait(2500);
    (window as any).__tourMs = performance.now() - tour0;
    stopTour();
  } catch (e) { if (!(e instanceof TourStop)) console.error(e); stopTour(); }
}
(window as any).__tour = runTour;
(window as any).__S = S;
(window as any).__ML = maplibregl;
(window as any).__distCenter = () => districtOf(app.city, S.district).center;

// ---------- v4: заявка с согласием на обработку данных (+ смета из встроенного каталога v5.3) ----------
export function leadFormHtml(prefill: { name?: string; phone?: string } = {}): string {
  const kitNote = cartSummary(readCart()).noteText || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('ks-lead-kit') : '') || '';
  return `<div class="card form" style="display:grid;gap:8px">
    ${kitNote ? `<p class="xs muted" style="padding:6px 8px;background:var(--bg);border-radius:6px;border:1px solid var(--line)">${ic('shopping-bag')} ${esc(kitNote)}</p>` : ''}
    <input id="lname" placeholder="Имя" maxlength="80" value="${esc(prefill.name ?? '')}" aria-label="Имя"><input id="lphone" placeholder="Телефон" maxlength="30" inputmode="tel" value="${esc(prefill.phone ?? '')}" aria-label="Телефон">
    <label class="chk small"><input type="checkbox" id="lconsent"> Согласен(на) на обработку персональных данных для подбора монтажника (Закон РК «О персональных данных и их защите»). Контакты увидит только монтажник, который возьмёт заявку.</label>
    <p class="bad small" id="leadErr" role="alert"></p>
    <button class="btn pri" id="leadSave">${ic('send')} Отправить заявку</button>
    <p class="xs muted">SMS и письма не отправляются. Статус заявки — в Кабинете.</p></div>`;
}
async function submitLead() {
  const { area, s } = compute(); if (!s || !S.roof) return; const c = centroid(S.roof);
  const err = $('#leadErr'); const consent = ($('#lconsent') as HTMLInputElement)?.checked;
  if (!consent) { err.textContent = 'Отметьте согласие на обработку данных'; return; }
  const kitNote = cartSummary(readCart()).noteText || sessionStorage.getItem('ks-lead-kit') || '';
  try {
    await api.leads.create({ houseId: S.savedHouseId || undefined, city: app.city, district: S.district, lat: c[1], lon: c[0], roofM2: area, kwp: s.kwp, measures: planSteps(s).slice(0, 6), ...(kitNote ? { note: kitNote.slice(0, 290) } : {}), contactName: ($('#lname') as HTMLInputElement).value, phone: ($('#lphone') as HTMLInputElement).value, consent: true });
    $('#leadForm').innerHTML = `<p class="small good">${ic('check')} Заявка создана. Статус — в <a href="#/cabinet">Кабинете</a>.</p>`; hydrateIcons();
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) { S.savedHouseId = ''; return submitLead(); }
    err.textContent = e instanceof ApiError && e.status === 401 ? 'Войдите как житель в Кабинете, чтобы отправить заявку' : errText(e);
  }
}
(window as any).__submitLead = submitLead;
