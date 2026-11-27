// v5: «Моя крыша» — 3D-редактор панелей поверх карты (three.js). Грузится лениво (import()), карта без него не тяжелеет.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildRoof, canPlace, snap, optimize, sunSamples, refInsolation, obstacles, panelFactor, heatGrid, rectOf, zAt, fromFrame, faceAt, DEF_SPEC,
  type Panel, type Roof, type Face, type PanelSpec, type P } from './model';
import { solar, type PvYield, type SolarResult } from '../calc';
import type { A } from '../config';
import type { LngLat } from '../layout';
import { sunAt } from '../sun';

export interface EditorOpts {
  host: HTMLElement; ring: LngLat[]; eave: number; kind: 'flat' | 'gable' | 'hip'; angleDeg: number;
  neighbors: { ring: LngLat[]; h: number }[]; lat: number; lon: number; base: PvYield; /** PVGIS для юга 30° на 1 кВт */ a: A; spec?: Partial<PanelSpec>;
  initial?: Panel[]; month: number; hour: number; title: string;
  explain?: (facts: any) => Promise<string | null>;
  onSave: (r: { panels: Panel[]; rings: LngLat[][]; s: SolarResult; meanK: number; shadeLoss: number }) => void; onClose: () => void;
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const fmt = (n: number, d = 0) => n.toLocaleString('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: d }).replace(/\u00a0/g, ' ');
const yrs = (y: number) => (isFinite(y) ? `${fmt(y, 1)} года` : '—');
const WHY: Record<string, string> = { edge: 'Слишком близко к краю или коньку (нужен отступ)', overlap: 'Пересекается с другой панелью', face: 'Сюда панели не ставим (вальма/край)' };
/** цвет тепловой карты: 0.55 (плохо) → 1.05 (отлично) */
function heatColor(k: number): THREE.Color { const t = Math.max(0, Math.min(1, (k - 0.55) / 0.5)); const c = new THREE.Color(); c.setHSL(0.66 * (1 - t) * 0.0 + (t < 0.5 ? 0.62 - t * 0.9 : 0.17 - (t - 0.5) * 0.3), 0.85, 0.5); return c; }

function panelTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d')!;
  g.fillStyle = '#c7cdd6'; g.fillRect(0, 0, 128, 256); // рамка
  g.fillStyle = '#0d1b3e'; g.fillRect(5, 5, 118, 246);
  const cols = 6, rows = 12; const cw = 118 / cols, rh = 246 / rows;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { const x = 5 + i * cw, y = 5 + j * rh; const gr = g.createLinearGradient(x, y, x + cw, y + rh); gr.addColorStop(0, '#1d3b7a'); gr.addColorStop(1, '#10224d'); g.fillStyle = gr; g.fillRect(x + 1, y + 1, cw - 2, rh - 2); }
  g.strokeStyle = 'rgba(210,220,235,.55)'; g.lineWidth = 1; for (let j = 1; j < rows; j++) { g.beginPath(); g.moveTo(5, 5 + j * rh); g.lineTo(123, 5 + j * rh); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function openEditor(o: EditorOpts) {
  const spec: PanelSpec = { ...DEF_SPEC, len: o.a.panelLen ?? DEF_SPEC.len, wid: o.a.panelWid ?? DEF_SPEC.wid, setback: Math.min(o.a.setback ?? 0.6, 0.6), ...o.spec };
  const roof: Roof = buildRoof(o.ring, o.eave, o.kind, o.angleDeg);
  const obs = obstacles(roof.frame, o.neighbors);
  const suns = sunSamples(o.lat, o.lon, roof.frame); const ref = refInsolation(suns, roof.frame);
  let panels: Panel[] = (o.initial ?? []).map((p) => ({ ...p })); let nextId = panels.reduce((m, p) => Math.max(m, p.id), 0) + 1;
  let disposed = false;
  let sel: number | null = null; let mode: 'orbit' | 'add' = panels.length ? 'orbit' : 'add'; let view: 'orbit' | 'roof' = 'orbit';
  const kCache = new Map<string, { k: number; shadeLoss: number }>();
  const fac = (p: Panel) => { const key = `${p.face}|${p.u.toFixed(2)}|${p.v.toFixed(2)}|${p.rot}`; let r = kCache.get(key); if (!r) { r = panelFactor(p, roof, spec, suns, obs, ref); kCache.set(key, r); } return r; };

  // ---------- DOM ----------
  const el = document.createElement('div'); el.className = 'roofed'; el.id = 'roofEd';
  el.innerHTML = `<div class="re-stage"><canvas></canvas>
    <div class="re-top glass"><button class="btn sm" id="reClose" title="Назад к карте (Esc)">← Карта</button><b class="re-title">${esc(o.title)}</b>
      <div class="seg2 re-modes"><button id="reOrbit">Осмотр</button><button id="reAdd">+ Панель</button></div>
      <button class="btn sm" id="reView">Вид с крыши</button></div>
    <div class="re-legend glass"><span>Инсоляция за год (с тенью соседей, приближённо)</span><i class="re-grad"></i><small><span>меньше</span><span>больше</span></small></div>
    <div class="re-hint glass" id="reHint"></div>
    <div class="re-sky glass" id="reSky" hidden><button class="btn sm" id="reSunPlay">▶ Солнце за день</button><select id="reSeason">${[...new Set([o.month, 6, 12, 3])].map((m) => `<option value="${m}">21 ${['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'][m - 1]}${m === o.month ? ' (сейчас)' : ''}</option>`).join('')}</select><span id="reSunL"></span></div>
  </div>
  <aside class="re-side">
    <div class="re-kpis" id="reKpis"></div>
    <div class="re-sel" id="reSel"></div>
    <div class="re-ai card"><b>Разместить через ИИ</b>
      <label class="re-row">Панелей <input type="range" id="reN" min="1" max="40" value="9"><b id="reNv">9</b></label>
      <label class="re-row">или бюджет, ₸ <input type="number" id="reBudget" step="100000" min="0" placeholder="напр. 2000000"></label>
      <button class="btn sun" id="reOpt">Разместить с ИИ</button>
      <p class="xs muted">Расстановку считает оптимизатор (максимум выработки с учётом тени и отступов); ИИ только объясняет выбор, цифры — из оптимизатора.</p>
      <div id="reExplain" class="small"></div></div>
    <div class="re-actions"><button class="btn" id="reClear">Очистить</button><button class="btn sun" id="reSave">Сохранить раскладку</button></div>
    <p class="xs muted">Тепловая карта и тени — упрощённая модель (ясное небо, солнце 21-го числа каждого месяца, соседи — призмы). Абсолютная выработка — PVGIS для этой точки.</p>
  </aside>`;
  o.host.appendChild(el);
  const canvas = el.querySelector('canvas')!; const $ = <T extends HTMLElement = HTMLElement>(s: string) => el.querySelector(s) as T;

  // ---------- three ----------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0xdfe8f3, 120, 420);
  const [u0, v0, u1, v1] = roof.bbox; const cx = (u0 + u1) / 2, cz = -(v0 + v1) / 2; const size = Math.max(u1 - u0, v1 - v0);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 2000);
  const controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.49; controls.minDistance = 6; controls.maxDistance = 140;
  controls.target.set(cx, roof.eave, cz);
  const hemi = new THREE.HemisphereLight(0xdbeafe, 0x8b7d6b, 0.9); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera as THREE.OrthographicCamera; sc.left = -60; sc.right = 60; sc.top = 60; sc.bottom = -60; sc.near = 1; sc.far = 400; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
  scene.add(sun); scene.add(sun.target); sun.target.position.set(cx, 0, cz);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(260, 64), new THREE.MeshStandardMaterial({ color: 0xe9e4d8, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(cx, -0.01, cz); ground.receiveShadow = true; scene.add(ground);
  // соседи
  const nbMat = new THREE.MeshStandardMaterial({ color: 0xd4d8de, roughness: 0.9 });
  for (const ob of obs) { if (ob.poly.length < 3) continue; const sh = new THREE.Shape(ob.poly.map(([x, y]) => new THREE.Vector2(x, y))); const g = new THREE.ExtrudeGeometry(sh, { depth: ob.h, bevelEnabled: false }); const m = new THREE.Mesh(g, nbMat); m.rotation.x = -Math.PI / 2; m.castShadow = true; m.receiveShadow = true; scene.add(m); }
  // стены дома
  { const sh = new THREE.Shape(roof.foot.map(([x, y]) => new THREE.Vector2(x, y))); const g = new THREE.ExtrudeGeometry(sh, { depth: roof.eave, bevelEnabled: false }); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xf1e3c8, roughness: 0.85 })); m.rotation.x = -Math.PI / 2; m.castShadow = true; m.receiveShadow = true; scene.add(m); }
  // грани крыши — настоящие плоскости
  const faceMeshes: THREE.Mesh[] = [];
  const roofMat = new THREE.MeshStandardMaterial({ color: roof.kind === 'flat' ? 0x9ca3af : 0xb4532a, roughness: 0.7, side: THREE.DoubleSide });
  const faceGeom = (f: Face, lift = 0) => {
    const tris = THREE.ShapeUtils.triangulateShape(f.poly.map(([x, y]) => new THREE.Vector2(x, y)), []);
    const pos: number[] = []; for (const p of f.poly) pos.push(p[0], zAt(f, p) + lift, -p[1]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(tris.flat()); g.computeVertexNormals(); return g;
  };
  for (const f of roof.faces) { const m = new THREE.Mesh(faceGeom(f), roofMat); m.castShadow = true; m.receiveShadow = true; m.userData.face = f.id; scene.add(m); faceMeshes.push(m); }
  // конёк — тонкая линия
  if (roof.kind !== 'flat') { const ed = new THREE.LineSegments(new THREE.EdgesGeometry(faceMeshes[0].geometry), new THREE.LineBasicMaterial({ color: 0x7c2d12 })); scene.add(ed); }
  // тепловая карта (считаем кусками, чтобы не подвешивать интерфейс)
  const heat = new THREE.Group(); scene.add(heat);
  let heatDone = false;
  (async () => {
    for (const f of roof.faces) {
      await new Promise((r) => setTimeout(r, 30)); if (disposed) return;
      const cells = heatGrid(f, roof, suns, obs, ref, Math.max(0.45, size / 40)); const st = Math.max(0.45, size / 40) * 0.96;
      const pos: number[] = [], col: number[] = []; const lift = roof.kind === 'flat' ? 0.02 : 0.03;
      for (const c of cells) { const [x, y] = c.p; const q: P[] = [[x - st / 2, y - st / 2], [x + st / 2, y - st / 2], [x + st / 2, y + st / 2], [x - st / 2, y + st / 2]]; const v = q.map((p) => [p[0], zAt(f, p) + lift, -p[1]]); const cc = heatColor(c.k);
        for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...v[i]); col.push(cc.r, cc.g, cc.b); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      heat.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false })));
    }
    heatDone = true; refresh();
  })();
  // панели
  const tex = panelTexture(); const frameMat = new THREE.MeshStandardMaterial({ color: 0xcbd2dc, metalness: 0.8, roughness: 0.35 });
  const pg = new THREE.Group(); scene.add(pg);
  const panelMesh = (p: Panel) => {
    const f = roof.faces.find((x) => x.id === p.face)!; const along = p.rot ? spec.wid : spec.len, across = p.rot ? spec.len : spec.wid;
    const mat = new THREE.MeshPhysicalMaterial({ map: tex, metalness: 0.25, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 });
    if (p.rot) { mat.map = tex.clone(); mat.map.center.set(0.5, 0.5); mat.map.rotation = Math.PI / 2; mat.map.needsUpdate = true; }
    const box = new THREE.Mesh(new THREE.BoxGeometry(across, 0.04, along), [frameMat, frameMat, mat, frameMat, frameMat, frameMat]);
    box.castShadow = true; box.receiveShadow = true;
    const yaw = Math.atan2(f.down[0], -f.down[1]); // «вниз по скату» в осях three: (down.u, 0, −down.v)
    const g = new THREE.Group(); g.rotation.order = 'YXZ'; g.rotation.y = yaw; g.rotation.x = (f.tilt * Math.PI) / 180;
    const z = zAt(f, [p.u, p.v]) + (roof.kind === 'flat' ? 0.6 : 0.09);
    g.position.set(p.u, z, -p.v); g.add(box); g.userData.id = p.id;
    if (roof.kind === 'flat') { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.6, 0.05), frameMat); leg.position.set(0, -0.3, -along / 2 * 0.9); g.add(leg); }
    const k = fac(p); if (k.shadeLoss > 0.08) { const ring = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(across + 0.06, 0.06, along + 0.06)), new THREE.LineBasicMaterial({ color: 0xf59e0b })); g.add(ring); }
    if (p.id === sel) { const ring = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(across + 0.12, 0.08, along + 0.12)), new THREE.LineBasicMaterial({ color: 0x22c55e })); g.add(ring); }
    return g;
  };
  const ghost = new THREE.Mesh(new THREE.BoxGeometry(1, 0.05, 1), new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.45 })); ghost.visible = false; scene.add(ghost);

  // ---------- солнце ----------
  let month = o.month, hour = o.hour;
  const sunDir = (m: number, h: number) => { const sp = sunAt(new Date(Date.UTC(2026, m - 1, 21, Math.floor(h) - 5, (h % 1) * 60)), o.lat, o.lon); const alt = (sp.altitude * Math.PI) / 180, az = (sp.azimuth * Math.PI) / 180;
    const w: P = [Math.sin(az) * Math.cos(alt), Math.cos(az) * Math.cos(alt)]; const c = Math.cos(-roof.frame.a), s = Math.sin(-roof.frame.a); const fr: P = [w[0] * c - w[1] * s, w[0] * s + w[1] * c];
    return { v: new THREE.Vector3(fr[0], Math.sin(alt), -fr[1]).normalize(), alt: sp.altitude, az: sp.azimuth }; };
  const sunBall = new THREE.Mesh(new THREE.SphereGeometry(4, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffd166 })); sunBall.visible = false; scene.add(sunBall);
  const arcs = new THREE.Group(); arcs.visible = false; scene.add(arcs);
  for (const [m, col] of [[6, 0xf59e0b], [12, 0x60a5fa], [3, 0x94a3b8]] as const) { const pts: THREE.Vector3[] = []; for (let h = 3; h <= 23; h += 0.25) { const d = sunDir(m, h); if (d.alt > -1) pts.push(d.v.clone().multiplyScalar(150).add(new THREE.Vector3(cx, roof.ridge, cz))); } if (pts.length > 1) arcs.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: col, dashSize: 3, gapSize: 2 })).computeLineDistances()); }
  const applySun = () => {
    const d = sunDir(month, hour); const up = d.alt > 0;
    sun.position.copy(d.v.clone().multiplyScalar(160).add(new THREE.Vector3(cx, 0, cz))); sun.intensity = up ? 0.6 + 2.2 * Math.min(1, Math.sin((Math.max(0, d.alt) * Math.PI) / 180) * 1.6) : 0;
    sun.color.set(d.alt < 10 ? 0xffc58a : 0xffffff); hemi.intensity = up ? 0.75 : 0.18;
    const sky = new THREE.Color().setHSL(0.58, 0.55, up ? 0.55 + 0.3 * Math.min(1, d.alt / 40) : 0.12); if (up && d.alt < 8) sky.lerp(new THREE.Color(0xf6ad55), 0.45);
    scene.background = sky; (scene.fog as THREE.Fog).color = sky;
    sunBall.position.copy(d.v.clone().multiplyScalar(150).add(new THREE.Vector3(cx, roof.ridge, cz))); sunBall.visible = view === 'roof' && up;
    const l = $('#reSunL'); if (l) l.textContent = `${Math.floor(hour)}:${String(Math.round((hour % 1) * 60)).padStart(2, '0')} · ${up ? `${Math.round(d.alt)}° над горизонтом` : 'ниже горизонта'}`;
  };

  // ---------- цифры ----------
  let lastStats: { s: SolarResult; meanK: number; shadeLoss: number } | null = null;
  const stats = () => {
    const n = panels.length; const ks = panels.map(fac); const meanK = n ? ks.reduce((x, k) => x + k.k, 0) / n : 0; const loss = n ? ks.reduce((x, k) => x + k.shadeLoss, 0) / n : 0;
    const y: PvYield = { E_y: o.base.E_y * meanK, E_m: o.base.E_m.map((e) => e * meanK) }; const s = solar(n, y, o.a); lastStats = { s, meanK, shadeLoss: loss }; return lastStats;
  };
  const renderSide = () => {
    const { s, meanK, shadeLoss } = stats(); const n = panels.length;
    $('#reKpis').innerHTML = `<div class="kpi"><small>Панелей</small><b>${n} · ${fmt(s.kwp, 2)} кВт</b></div><div class="kpi"><small>Выработка с учётом тени</small><b>${fmt(s.kwhYear)} кВт·ч/год</b></div>
      <div class="kpi hot"><small>Экономия</small><b>${fmt(s.savingsYear)} ₸/год</b></div><div class="kpi"><small>Окупаемость</small><b>${n ? yrs(s.paybackYears) : '—'}</b></div>
      <p class="xs muted" style="grid-column:1/-1">Средний множитель места ${n ? fmt(meanK * 100) : '—'}% от «юг 30°, без тени»${n && shadeLoss > 0.005 ? ` · тень съедает ≈${fmt(shadeLoss * 100)}%` : ''} · стоимость ≈${fmt(s.cost)} ₸ (оценка)</p>`;
    const p = panels.find((x) => x.id === sel);
    if (p) { const k = fac(p); $('#reSel').innerHTML = `<div class="card re-card"><b>Панель №${p.id}</b> · ${p.rot ? 'альбомная' : 'портретная'} · ${fmt(o.a.panelW * o.base.E_y * k.k / 1000)} кВт·ч/год
        ${k.shadeLoss > 0.08 ? `<div class="note warn">Панель в тени соседей ≈${fmt(k.shadeLoss * 100)}% солнца за год — лучше передвинуть</div>` : ''}
        <div class="re-row"><button class="btn sm" id="reRot">Повернуть (R)</button><button class="btn sm" id="reDel">Удалить (Del)</button></div></div>`; }
    else $('#reSel').innerHTML = `<p class="small muted">${mode === 'add' ? 'Нажмите на скат — панель встанет по сетке. Перетаскивайте панели мышью.' : 'Нажмите на панель, чтобы выбрать; тяните — двигать. «+ Панель» — добавлять.'}</p>`;
    $('#reOrbit').classList.toggle('on', mode === 'orbit'); $('#reAdd').classList.toggle('on', mode === 'add');
  };
  function rebuild() { pg.clear(); for (const p of panels) pg.add(panelMesh(p)); }
  function refresh() { rebuild(); renderSide(); }
  let hintT: any; const hint = (s: string, bad = false) => { const h = $('#reHint'); h.textContent = s; h.classList.toggle('bad', bad); h.classList.add('show'); clearTimeout(hintT); hintT = setTimeout(() => h.classList.remove('show'), 2200); };

  // ---------- мышь ----------
  const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
  const pick = (ev: PointerEvent) => { const r = canvas.getBoundingClientRect(); ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera); };
  const roofHit = (): { f: Face; p: P } | null => { const h = ray.intersectObjects(faceMeshes, false)[0]; if (!h) return null; const p: P = [h.point.x, -h.point.z]; const f = faceAt(roof, p); return f ? { f, p } : null; };
  const panelHit = (): number | null => { const h = ray.intersectObjects(pg.children, true)[0]; if (!h) return null; let o3: THREE.Object3D | null = h.object; while (o3 && o3.userData.id == null) o3 = o3.parent; return o3 ? o3.userData.id : null; };
  let drag: { id: number; moved: boolean } | null = null;
  const place = (f: Face, p: P, base: Partial<Panel> = {}) => snap({ id: base.id ?? nextId, face: f.id, u: p[0], v: p[1], rot: base.rot ?? 0 }, f, spec);
  canvas.addEventListener('pointerdown', (ev) => {
    if (view === 'roof') return; pick(ev); const id = panelHit();
    if (id != null) { sel = id; drag = { id, moved: false }; controls.enabled = false; canvas.setPointerCapture(ev.pointerId); refresh(); return; }
    if (mode === 'add') { const h = roofHit(); if (!h) return; const p = place(h.f, h.p); const why = canPlace(p, roof, panels, spec);
      if (why !== 'ok') { hint(WHY[why], true); return; } panels.push(p); nextId++; sel = p.id; const k = fac(p); if (k.shadeLoss > 0.08) hint(`Панель №${p.id} в тени ≈${fmt(k.shadeLoss * 100)}% за год`, true); refresh(); }
    else { sel = null; renderSide(); rebuild(); }
  });
  canvas.addEventListener('pointermove', (ev) => {
    pick(ev);
    if (drag) { const h = roofHit(); if (!h) return; const cur = panels.find((x) => x.id === drag!.id)!; const p = place(h.f, h.p, cur); if (p.u === cur.u && p.v === cur.v && p.face === cur.face) return;
      const why = canPlace(p, roof, panels, spec); if (why === 'ok') { Object.assign(cur, p); drag.moved = true; rebuild(); } else { hint(WHY[why], true); } return; }
    if (mode === 'add' && view === 'orbit') { const h = roofHit(); if (!h || !h.f.editable) { ghost.visible = false; return; } const p = place(h.f, h.p); const r = rectOf(p, h.f, spec); const ok = canPlace(p, roof, panels, spec) === 'ok';
      ghost.scale.set(r[1][0] - r[0][0], 1, r[2][1] - r[1][1]); ghost.position.set(p.u, zAt(h.f, [p.u, p.v]) + 0.15, -p.v); (ghost.material as THREE.MeshBasicMaterial).color.set(ok ? 0x22c55e : 0xef4444); ghost.visible = true; }
  });
  canvas.addEventListener('pointerup', () => { if (drag) { const d = drag; drag = null; controls.enabled = true; if (d.moved) renderSide(); } });
  const rotateSel = () => { const p = panels.find((x) => x.id === sel); if (!p) return; const f = roof.faces.find((x) => x.id === p.face)!; const q = snap({ ...p, rot: p.rot ? 0 : 1 }, f, spec); const why = canPlace(q, roof, panels, spec); if (why !== 'ok') { hint('Не помещается в повороте: ' + WHY[why].toLowerCase(), true); return; } Object.assign(p, q); refresh(); };
  const deleteSel = () => { if (sel == null) return; panels = panels.filter((x) => x.id !== sel); sel = null; refresh(); };
  const onKey = (e: KeyboardEvent) => { if ((e.target as HTMLElement).closest('input,select,textarea')) return; if (e.key === 'Escape') { view === 'roof' ? setView('orbit') : close(); } if (e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К') rotateSel(); if (e.key === 'Delete' || e.key === 'Backspace') deleteSel(); };
  addEventListener('keydown', onKey);
  el.addEventListener('click', async (e) => {
    const t = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!t) return;
    if (t.id === 'reClose') close();
    if (t.id === 'reOrbit') { mode = 'orbit'; ghost.visible = false; renderSide(); }
    if (t.id === 'reAdd') { mode = 'add'; renderSide(); }
    if (t.id === 'reRot') rotateSel(); if (t.id === 'reDel') deleteSel();
    if (t.id === 'reClear') { panels = []; sel = null; refresh(); }
    if (t.id === 'reView') setView(view === 'roof' ? 'orbit' : 'roof');
    if (t.id === 'reSunPlay') playSun();
    if (t.id === 'reSave') { const st = lastStats ?? stats(); o.onSave({ panels: panels.map((p) => ({ ...p })), rings: ringsLL(), ...st }); hint('Раскладка сохранена: карточка, ссылка, заявка и отчёт считают по ней'); }
    if (t.id === 'reOpt') await runOpt();
  });
  el.addEventListener('input', (e) => { const t = e.target as HTMLInputElement; if (t.id === 'reN') { $('#reNv').textContent = t.value; $<HTMLInputElement>('#reBudget').value = ''; } if (t.id === 'reSeason') { month = Number(t.value); applySun(); } });
  el.addEventListener('change', (e) => { const t = e.target as HTMLSelectElement; if (t.id === 'reSeason') { month = Number(t.value); applySun(); } });

  // ---------- оптимизатор + объяснение ----------
  async function runOpt() {
    const per = (o.a.panelW / 1000) * o.a.pricePerKw; const bud = Number($<HTMLInputElement>('#reBudget').value) || 0;
    const n = bud > 0 ? Math.max(1, Math.floor(bud / per)) : Number($<HTMLInputElement>('#reN').value);
    const t0 = performance.now(); const best = optimize(roof, spec, n, (p) => fac(p).k); const ms = performance.now() - t0;
    panels = best.map((p, i) => ({ ...p, id: i + 1 })); nextId = panels.length + 1; sel = null; refresh();
    const st = stats(); const ks = panels.map(fac);
    const facts = { panels: panels.length, asked: n, budgetTg: bud || null, kwp: +st.s.kwp.toFixed(2), kwhYear: Math.round(st.s.kwhYear), savingsTg: Math.round(st.s.savingsYear), paybackYears: +st.s.paybackYears.toFixed(1), meanFactorPct: Math.round(st.meanK * 100), shadeLossPct: Math.round(st.shadeLoss * 100),
      faces: [...new Set(panels.map((p) => p.face))], worstPanelPct: ks.length ? Math.round(Math.min(...ks.map((k) => k.k)) * 100) : null, orientation: panels[0]?.rot ? 'альбомная' : 'портретная' };
    const local = `Оптимизатор перебрал все места по сетке на скатах (${ms < 1000 ? 'за доли секунды' : 'за ' + fmt(ms / 1000, 1) + ' с'}) и выбрал ${facts.panels} самых солнечных мест${facts.panels < n ? ` (поместилось ${facts.panels} из ${n})` : ''}: ${facts.kwp.toString().replace('.', ',')} кВт, ≈${fmt(facts.kwhYear)} кВт·ч/год, экономия ≈${fmt(facts.savingsTg)} ₸/год, окупаемость ≈${fmt(facts.paybackYears, 1)} года. Средний множитель места ${facts.meanFactorPct}%${facts.shadeLossPct ? `, тень соседей съедает ≈${facts.shadeLossPct}%` : ', тени от соседей почти нет'}.`;
    $('#reExplain').innerHTML = `<p>${esc(local)}</p><p class="xs muted">${o.explain ? 'ИИ готовит пояснение…' : 'Пояснение без ИИ (ключ не задан).'}</p>`;
    if (o.explain) { const txt = await o.explain(facts).catch(() => null); if (txt) $('#reExplain').innerHTML = `<p>${esc(local)}</p><div class="re-aitxt"><span class="badge ok">ИИ</span> ${esc(txt)}</div>`; else $('#reExplain').innerHTML = `<p>${esc(local)}</p>`; }
  }
  const ringsLL = (): LngLat[][] => panels.map((p) => { const f = roof.faces.find((x) => x.id === p.face)!; const r = rectOf(p, f, spec).map((q) => fromFrame(roof.frame, q)); return [...r, r[0]]; });

  // ---------- камера: подлёт, осмотр, вид с крыши ----------
  const orbitPos = new THREE.Vector3(cx + size * 0.9, roof.ridge + size * 1.05, cz + size * 1.35);
  let tween: { from: THREE.Vector3; to: THREE.Vector3; tf: THREE.Vector3; tt: THREE.Vector3; t0: number; ms: number } | null = null;
  const fly = (to: THREE.Vector3, target: THREE.Vector3, ms = 1400) => { tween = { from: camera.position.clone(), to, tf: controls.target.clone(), tt: target, t0: performance.now(), ms }; };
  camera.position.set(cx + size * 3, roof.ridge + size * 4, cz + size * 4); fly(orbitPos, new THREE.Vector3(cx, roof.eave, cz), 1600);
  function setView(v: 'orbit' | 'roof') {
    view = v; $('#reSky').hidden = v !== 'roof'; arcs.visible = v === 'roof'; heat.visible = v !== 'roof'; ghost.visible = false; $('#reView').textContent = v === 'roof' ? 'Осмотр сверху' : 'Вид с крыши';
    el.classList.toggle('roofview', v === 'roof');
    if (v === 'roof') { const eye = new THREE.Vector3(cx, roof.ridge + 1.7, cz); controls.minDistance = 0.5; controls.maxPolarAngle = Math.PI * 0.62; const c0 = Math.cos(-roof.frame.a), s0 = Math.sin(-roof.frame.a); const sx = 0 * c0 - -1 * s0, sy = 0 * s0 + -1 * c0; /* юг в системе конька */ fly(eye, eye.clone().add(new THREE.Vector3(sx * 25, 3.5, -sy * 25)), 1500); }
    else { controls.minDistance = 6; controls.maxPolarAngle = Math.PI * 0.49; fly(orbitPos, new THREE.Vector3(cx, roof.eave, cz), 1300); }
    applySun();
  }
  let playing = false;
  async function playSun() { if (playing) { playing = false; return; } playing = true; $('#reSunPlay').textContent = '⏸ Пауза'; const h0 = hour;
    for (let h = 4; h <= 22 && playing && !disposed; h += 0.1) { hour = h; applySun(); await new Promise((r) => setTimeout(r, 40)); } playing = false; hour = h0; applySun(); const b = el.querySelector('#reSunPlay'); if (b) b.textContent = '▶ Солнце за день'; }

  // ---------- цикл ----------
  const resize = () => { const r = canvas.parentElement!.getBoundingClientRect(); renderer.setSize(r.width, r.height, false); camera.aspect = r.width / Math.max(1, r.height); camera.updateProjectionMatrix(); };
  const ro = new ResizeObserver(resize); ro.observe(canvas.parentElement!); resize();
  const loop = () => { if (disposed) return; requestAnimationFrame(loop);
    if (tween) { const k = Math.min(1, (performance.now() - tween.t0) / tween.ms); const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2; camera.position.lerpVectors(tween.from, tween.to, e); controls.target.lerpVectors(tween.tf, tween.tt, e); if (k >= 1) tween = null; }
    controls.update(); renderer.render(scene, camera); };
  applySun(); refresh(); requestAnimationFrame(() => el.classList.add('in')); loop();
  function close() { el.classList.remove('in'); setTimeout(() => { disposed = true; ro.disconnect(); removeEventListener('keydown', onKey); renderer.dispose(); el.remove(); o.onClose(); }, 350); }
  const api = { close, panels: () => panels.map((p) => ({ ...p })), stats: () => stats(), optimize: runOpt, setView, roof, heatReady: () => heatDone,
    add: (face: string, u: number, v: number, rot: 0 | 1 = 0) => { const f = roof.faces.find((x) => x.id === face)!; const p = snap({ id: nextId, face, u, v, rot }, f, spec); const w = canPlace(p, roof, panels, spec); if (w === 'ok') { panels.push(p); nextId++; refresh(); } return w; },
    check: (face: string, u: number, v: number, rot: 0 | 1 = 0, ignore?: number) => { const f = roof.faces.find((x) => x.id === face)!; const q = snap({ id: ignore ?? -1, face, u, v, rot }, f, spec); return canPlace(q, roof, panels, spec); },
    select: (id: number | null) => { sel = id; refresh(); }, rotate: rotateSel, remove: deleteSel, screenPos: (id: number) => { const g = pg.children.find((c) => c.userData.id === id); if (!g) return null; const v = new THREE.Vector3(); g.getWorldPosition(v); v.project(camera); const r = canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; },
    roofScreenPos: (face: string, u: number, v: number) => { const f = roof.faces.find((x) => x.id === face)!; const w = new THREE.Vector3(u, zAt(f, [u, v]), -v).project(camera); const r = canvas.getBoundingClientRect(); return { x: r.left + (w.x + 1) / 2 * r.width, y: r.top + (1 - w.y) / 2 * r.height }; } };
  (window as any).__ed = api;
  return api;
}
