// v5 D: настоящая скатная крыша на карте — свой WebGL-слой MapLibre (треугольники скатов, фронтоны, панели с рамкой и бликом),
// вместо «ступенек» из fill-extrusion. Геометрия — та же, что в редакторе «Моя крыша» (editor/model.ts: buildRoof).
import maplibregl, { type CustomLayerInterface, type Map as MLMap } from 'maplibre-gl';
import { buildRoof, toFrame, fromFrame, zAt, faceAt, type Roof } from './editor/model';
import type { LngLat } from './layout';
type P = [number, number];
export interface MeshInput { ring: LngLat[]; eave: number; kind: 'gable' | 'hip'; angleDeg: number; pitch: number; panels: { ring: LngLat[]; drop: number; sh: boolean }[]; dark: boolean; sun?: [number, number, number] }

const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: number[]) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
function distSeg(p: P, a: P, b: P) { const dx = b[0] - a[0], dy = b[1] - a[1]; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); }
const onBoundary = (p: P, foot: P[]) => foot.some((a, i) => distSeg(p, a, foot[(i + 1) % foot.length]) < 0.08);

/** Треугольники в метрах ENU относительно ring[0]: [x(восток), y(север), z, r, g, b] */
export function buildMesh(inp: MeshInput): { tris: number[]; roof: Roof } {
  const roof = buildRoof(inp.ring, inp.eave, inp.kind, inp.angleDeg, inp.pitch); const o = inp.ring[0];
  const kx = 111320 * Math.cos((o[1] * Math.PI) / 180), ky = 110540;
  const enu = (p: P, z: number) => { const ll = fromFrame(roof.frame, p); return [(ll[0] - o[0]) * kx, (ll[1] - o[1]) * ky, z]; };
  const L = norm(inp.sun ?? [0.45, -0.55, 0.7]); const tris: number[] = [];
  const shade = (n: number[], base: [number, number, number], amb = 0.55) => { const d = Math.max(0, n[0] * L[0] + n[1] * L[1] + n[2] * L[2]); const k = amb + (1 - amb) * d; return base.map((c) => Math.min(1, c * k)) as [number, number, number]; };
  const tri = (a: number[], b: number[], c: number[], col: [number, number, number] | [number, number, number][]) => { const cs = Array.isArray(col[0]) ? (col as [number, number, number][]) : [col, col, col] as [number, number, number][]; [a, b, c].forEach((v, i) => tris.push(v[0], v[1], v[2], ...cs[i])); };
  const roofC = hex(inp.dark ? '#8f4a22' : '#b95a2a'), wallC = hex(inp.dark ? '#7a6a58' : '#e8d9bd');
  for (const f of roof.faces) {
    const vs = f.poly.map((p) => enu(p, zAt(f, p))); if (vs.length < 3) continue;
    let n = norm(cross(sub(vs[1], vs[0]), sub(vs[2], vs[0]))); if (n[2] < 0) n = n.map((x) => -x);
    const col = shade(n, roofC);
    for (let i = 1; i < vs.length - 1; i++) tri(vs[0], vs[i], vs[i + 1], col);
    // фронтоны и торцы: рёбра ската по контуру дома выше карниза — вертикальная стена до карниза
    for (let i = 0; i < f.poly.length; i++) {
      const p = f.poly[i], q = f.poly[(i + 1) % f.poly.length]; const zp = zAt(f, p), zq = zAt(f, q);
      if (Math.max(zp, zq) < inp.eave + 0.05) continue; const m: P = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; if (!onBoundary(m, roof.foot)) continue;
      const a = enu(p, zp), b = enu(q, zq), a0 = enu(p, inp.eave), b0 = enu(q, inp.eave);
      let wn = norm(cross(sub(b, a), [0, 0, 1])); const wc = shade(wn, wallC, 0.6); void wn;
      tri(a0, b0, b, wc); tri(a0, b, a, wc); wn = [0, 0, 0];
    }
  }
  // панели: рама (серебро) + стекло (тёмно-синее) с градиентом-бликом к верхнему краю
  const frameC = hex(inp.dark ? '#9aa3ae' : '#c9ccd1'), glassC = hex(inp.dark ? '#2a4f9a' : '#1b2f6b'), glassSh = hex(inp.dark ? '#16295a' : '#0d1838');
  for (const pn of inp.panels) {
    const loc = toFrame(roof.frame, pn.ring.slice(0, 4)); const cx = loc.reduce((s, p) => s + p[0], 0) / 4, cy = loc.reduce((s, p) => s + p[1], 0) / 4;
    const f = faceAt(roof, [cx, cy]) ?? roof.faces.reduce((best, x) => (zAt(x, [cx, cy]) > zAt(best, [cx, cy]) ? x : best), roof.faces[0]); if (!f) continue;
    const up = (p: P, lift: number) => enu(p, zAt(f, p) + lift + pn.drop);
    const shrink = (k: number) => loc.map((p) => [cx + (p[0] - cx) * k, cy + (p[1] - cy) * k] as P);
    const fr = loc.map((p) => up(p, 0.07)); let n = norm(cross(sub(fr[1], fr[0]), sub(fr[2], fr[0]))); if (n[2] < 0) n = n.map((x) => -x);
    const fc = shade(n, frameC, 0.7); tri(fr[0], fr[1], fr[2], fc); tri(fr[0], fr[2], fr[3], fc);
    const g = shrink(0.93).map((p) => up(p, 0.1)); const base = pn.sh ? glassSh : glassC;
    // блик: вершины, что выше по скату, светлее
    const zs = g.map((v) => v[2]); const zMin = Math.min(...zs), zMax = Math.max(...zs);
    const cols = g.map((v) => { const t = zMax > zMin ? (v[2] - zMin) / (zMax - zMin) : 0.5; const c = shade(n, base, 0.75); return c.map((x) => Math.min(1, x + 0.22 * t)) as [number, number, number]; });
    tri(g[0], g[1], g[2], [cols[0], cols[1], cols[2]]); tri(g[0], g[2], g[3], [cols[0], cols[2], cols[3]]);
  }
  return { tris, roof };
}

const VS = `uniform mat4 u_m; attribute vec3 a_p; attribute vec3 a_c; varying vec3 v_c; void main(){ v_c=a_c; gl_Position=u_m*vec4(a_p,1.0); }`;
const FS = `precision mediump float; varying vec3 v_c; void main(){ gl_FragColor=vec4(v_c,1.0); }`;

export function roofMeshLayer(map: MLMap): CustomLayerInterface & { set: (inp: MeshInput | null) => void; dbg: { n: () => number; frames: number; err: string } } {
  let gl: WebGLRenderingContext | null = null; let prog: WebGLProgram | null = null; let buf: WebGLBuffer | null = null; let n = 0; let origin: maplibregl.MercatorCoordinate | null = null; let scale = 1; let pending: number[] | null = null; let o: LngLat | null = null;
  const upload = () => { if (!gl || !pending) return; gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pending), gl.STATIC_DRAW); n = pending.length / 6; pending = null; };
  const dbg = { n: () => n, frames: 0, err: '' };
  return {
    dbg,
    id: 'roof-mesh', type: 'custom', renderingMode: '3d',
    onAdd(_m, g) {
      gl = g as WebGLRenderingContext; const sh = (t: number, s: string) => { const x = gl!.createShader(t)!; gl!.shaderSource(x, s); gl!.compileShader(x); return x; };
      prog = gl.createProgram()!; gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) dbg.err = String(gl.getProgramInfoLog(prog)); buf = gl.createBuffer(); upload();
    },
    set(inp) {
      if (!inp) { n = 0; pending = null; map.triggerRepaint(); return; }
      const { tris } = buildMesh(inp); o = inp.ring[0];
      const elev = (map as any).queryTerrainElevation ? (map.queryTerrainElevation(o as any) ?? 0) : 0;
      origin = maplibregl.MercatorCoordinate.fromLngLat(o as any, elev); scale = origin.meterInMercatorCoordinateUnits();
      // ENU (метры) → смещение в меркаторе: x вправо, y вниз (север = −y), z вверх
      const out: number[] = []; for (let i = 0; i < tris.length; i += 6) out.push(tris[i] * scale, -tris[i + 1] * scale, tris[i + 2] * scale, tris[i + 3], tris[i + 4], tris[i + 5]);
      pending = out; if (gl) upload(); map.triggerRepaint();
    },
    render(g, args: any) {
      dbg.frames++; if (!n || !prog || !origin) return; const gl2 = g as WebGLRenderingContext;
      const M: number[] = Array.from((args.defaultProjectionData?.mainMatrix ?? args.modelViewProjectionMatrix ?? args) as ArrayLike<number>);
      const ox = origin.x, oy = origin.y, oz = origin.z; const T = M.slice(); for (let r = 0; r < 4; r++) T[12 + r] = M[r] * ox + M[4 + r] * oy + M[8 + r] * oz + M[12 + r];
      gl2.useProgram(prog); gl2.uniformMatrix4fv(gl2.getUniformLocation(prog, 'u_m'), false, new Float32Array(T));
      gl2.bindBuffer(gl2.ARRAY_BUFFER, buf); const ap = gl2.getAttribLocation(prog, 'a_p'), ac = gl2.getAttribLocation(prog, 'a_c');
      gl2.enableVertexAttribArray(ap); gl2.vertexAttribPointer(ap, 3, gl2.FLOAT, false, 24, 0); gl2.enableVertexAttribArray(ac); gl2.vertexAttribPointer(ac, 3, gl2.FLOAT, false, 24, 12);
      gl2.enable(gl2.DEPTH_TEST); gl2.depthFunc(gl2.LEQUAL); gl2.disable(gl2.CULL_FACE); gl2.disable(gl2.BLEND);
      gl2.drawArrays(gl2.TRIANGLES, 0, n);
    },
  };
}
