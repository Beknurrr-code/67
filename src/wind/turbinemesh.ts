// v5.5: 3D-модель одиночной турбины и мульти-турбинного ветропарка на карте MapLibre в реальном масштабе (мачта 6..60 м, ротор 2,5..21,5 м).
// Каждая турбина разворачивается навстречу преобладающему ветру и вращает 3 лопасти со сдвигом фазы (как в реальном ветропарке).
import maplibregl, { type CustomLayerInterface, type Map as MLMap } from 'maplibre-gl';
import type { LngLat } from '../layout';

export interface Turbine3DInput {
  mast: LngLat;
  hubM: number; // высота мачты, м (6..60)
  rotorM: number; // диаметр ротора, м (2.5..21.5)
  windFromDeg: number; // откуда дует ветер, град (0 = С, 90 = В)
  windSpeedMs: number; // скорость на высоте мачты, м/с
  siteOk: boolean;
  dark: boolean;
}

const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

/** Строит статическую часть (коническая башня + фундамент + гондола) и локальную геометрию вращающегося 3-лопастного ротора. */
export function buildTurbineParts(inp: Turbine3DInput): { tower: number[]; rotor: number[]; hubOffset: [number, number, number]; axisDir: [number, number] } {
  const tower: number[] = [];
  const rotor: number[] = [];
  const L = [0.42, -0.5, 0.75];
  const shade = (nx: number, ny: number, nz: number, base: [number, number, number]) => {
    const d = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
    const k = 0.6 + 0.4 * d;
    return [Math.min(1, base[0] * k), Math.min(1, base[1] * k), Math.min(1, base[2] * k)] as [number, number, number];
  };
  const pushTri = (arr: number[], a: number[], b: number[], c: number[], col: [number, number, number]) => {
    arr.push(a[0], a[1], a[2], ...col, b[0], b[1], b[2], ...col, c[0], c[1], c[2], ...col);
  };

  const mastCol = hex(inp.siteOk ? (inp.dark ? '#e2e8f0' : '#d6dde6') : '#e06d53');
  const baseCol = hex(inp.dark ? '#334155' : '#64748b');
  const nacCol = hex(inp.dark ? '#f8fafc' : '#1B2A4A');
  const hubCol = hex('#E8912A');
  const bladeCol = hex(inp.dark ? '#f8fafc' : '#fffdf8');

  const segs = 12;
  const rBot = Math.max(0.28, inp.hubM * 0.024);
  const rTop = Math.max(0.14, rBot * 0.52);

  // Бетонная подушка фундамента
  const rPad = rBot * 2.5;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
    const p0 = [Math.cos(a0) * rPad, Math.sin(a0) * rPad, 0.35], p1 = [Math.cos(a1) * rPad, Math.sin(a1) * rPad, 0.35];
    pushTri(tower, [0, 0, 0.35], p0, p1, shade(0, 0, 1, baseCol));
  }

  // Коническая башня от 0 до hubM
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    const b0 = [c0 * rBot, s0 * rBot, 0], b1 = [c1 * rBot, s1 * rBot, 0];
    const t0 = [c0 * rTop, s0 * rTop, inp.hubM], t1 = [c1 * rTop, s1 * rTop, inp.hubM];
    const col = shade((c0 + c1) / 2, (s0 + s1) / 2, 0.15, mastCol);
    pushTri(tower, b0, b1, t1, col);
    pushTri(tower, b0, t1, t0, col);
  }

  // Направление НА ветер в ENU (x = восток, y = север)
  const rad = (inp.windFromDeg * Math.PI) / 180;
  const fx = Math.sin(rad), fy = Math.cos(rad);
  const rx = fy, ry = -fx;

  // Гондола на вершине мачты
  const gLen = Math.max(1.1, inp.rotorM * 0.28), gWid = Math.max(0.42, inp.rotorM * 0.11), gH = gWid;
  const gp = (f: number, r: number, z: number) => [fx * f + rx * r, fy * f + ry * r, inp.hubM + z];
  const f0 = -gLen * 0.55, f1 = gLen * 0.45;
  const ncTop = shade(0, 0, 1, nacCol), ncSide = shade(rx, ry, 0.2, nacCol), ncFront = shade(fx, fy, 0.2, hubCol);
  pushTri(tower, gp(f0, -gWid, gH), gp(f1, -gWid, gH), gp(f1, gWid, gH), ncTop);
  pushTri(tower, gp(f0, -gWid, gH), gp(f1, gWid, gH), gp(f0, gWid, gH), ncTop);
  pushTri(tower, gp(f0, gWid, -gH * 0.4), gp(f1, gWid, -gH * 0.4), gp(f1, gWid, gH), ncSide);
  pushTri(tower, gp(f0, gWid, -gH * 0.4), gp(f1, gWid, gH), gp(f0, gWid, gH), ncSide);
  pushTri(tower, gp(f0, -gWid, -gH * 0.4), gp(f0, -gWid, gH), gp(f1, -gWid, gH), ncSide);
  pushTri(tower, gp(f0, -gWid, -gH * 0.4), gp(f1, -gWid, gH), gp(f1, -gWid, -gH * 0.4), ncSide);
  pushTri(tower, gp(f1, -gWid, -gH * 0.4), gp(f1, gWid, -gH * 0.4), gp(f1, gWid, gH), ncFront);
  pushTri(tower, gp(f1, -gWid, -gH * 0.4), gp(f1, gWid, gH), gp(f1, -gWid, gH), ncFront);

  // Ротор в локальных координатах плоскости вращения
  const R = inp.rotorM / 2;
  const chordRoot = Math.max(0.18, R * 0.14);
  const chordTip = Math.max(0.06, R * 0.045);
  const bcFront = shade(fx, fy, 0.35, bladeCol);
  const bcBack = shade(-fx, -fy, 0.35, bladeCol);
  for (let b = 0; b < 3; b++) {
    const ba = (b * Math.PI * 2) / 3;
    const ca = Math.cos(ba), sa = Math.sin(ba);
    const rot2 = (u: number, v: number, w: number) => [u * ca - v * sa, u * sa + v * ca, w];
    const pRootL = rot2(-chordRoot, R * 0.06, 0.06), pRootR = rot2(chordRoot, R * 0.06, -0.04);
    const pMidL = rot2(-chordRoot * 0.75, R * 0.55, 0.04), pMidR = rot2(chordRoot * 0.65, R * 0.55, -0.03);
    const pTipL = rot2(-chordTip, R, 0.01), pTipR = rot2(chordTip, R, -0.01);
    pushTri(rotor, pRootL, pRootR, pMidR, bcFront);
    pushTri(rotor, pRootL, pMidR, pMidL, bcFront);
    pushTri(rotor, pMidL, pMidR, pTipR, bcFront);
    pushTri(rotor, pMidL, pTipR, pTipL, bcFront);
    pushTri(rotor, pRootL, pMidR, pRootR, bcBack);
    pushTri(rotor, pMidL, pTipR, pMidR, bcBack);
  }
  const noseR = Math.max(0.22, gWid * 0.85);
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * Math.PI * 2, a1 = ((i + 1) / 8) * Math.PI * 2;
    pushTri(rotor, [0, 0, noseR * 1.4], [Math.cos(a0) * noseR, Math.sin(a0) * noseR, 0], [Math.cos(a1) * noseR, Math.sin(a1) * noseR, 0], ncFront);
  }

  return {
    tower,
    rotor,
    hubOffset: [fx * (f1 + 0.14), fy * (f1 + 0.14), inp.hubM + gH * 0.25],
    axisDir: [fx, fy],
  };
}

const VS = `uniform mat4 u_m; attribute vec3 a_p; attribute vec3 a_c; varying vec3 v_c; void main(){ v_c = a_c; gl_Position = u_m * vec4(a_p, 1.0); }`;
const FS = `precision mediump float; varying vec3 v_c; void main(){ gl_FragColor = vec4(v_c, 1.0); }`;

interface TurbInst {
  origin: maplibregl.MercatorCoordinate;
  scale: number;
  towerData: Float32Array;
  nTower: number;
  rotorLocal: number[];
  hubOff: [number, number, number];
  axis: [number, number];
  speed: number;
  phase: number;
}

export function turbineMeshLayer(map: MLMap): CustomLayerInterface & {
  set: (inp: Turbine3DInput | null) => void;
  setMany: (inps: Turbine3DInput[]) => void;
  count: () => number;
} {
  let gl: WebGLRenderingContext | null = null;
  let prog: WebGLProgram | null = null;
  let towerBuf: WebGLBuffer | null = null;
  let rotorBuf: WebGLBuffer | null = null;
  let insts: TurbInst[] = [];
  const reduce = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const setMany = (inps: Turbine3DInput[]) => {
    insts = inps.map((inp, idx) => {
      const parts = buildTurbineParts(inp);
      const elev = (map as any).queryTerrainElevation ? (map.queryTerrainElevation(inp.mast as any) ?? 0) : 0;
      const origin = maplibregl.MercatorCoordinate.fromLngLat(inp.mast as any, elev);
      const scale = origin.meterInMercatorCoordinateUnits();
      const outT = new Float32Array(parts.tower.length);
      for (let i = 0; i < parts.tower.length; i += 6) {
        outT[i] = parts.tower[i] * scale;
        outT[i + 1] = -parts.tower[i + 1] * scale;
        outT[i + 2] = parts.tower[i + 2] * scale;
        outT[i + 3] = parts.tower[i + 3];
        outT[i + 4] = parts.tower[i + 4];
        outT[i + 5] = parts.tower[i + 5];
      }
      return {
        origin,
        scale,
        towerData: outT,
        nTower: outT.length / 6,
        rotorLocal: parts.rotor,
        hubOff: parts.hubOffset,
        axis: parts.axisDir,
        speed: inp.windSpeedMs,
        phase: idx * 0.92,
      };
    });
    map.triggerRepaint();
  };

  return {
    id: 'turbine-mesh',
    type: 'custom',
    renderingMode: '3d',
    count: () => insts.length,
    onAdd(_m, g) {
      gl = g as WebGLRenderingContext;
      const sh = (t: number, s: string) => { const x = gl!.createShader(t)!; gl!.shaderSource(x, s); gl!.compileShader(x); return x; };
      prog = gl.createProgram()!;
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(prog);
      towerBuf = gl.createBuffer();
      rotorBuf = gl.createBuffer();
    },
    set(inp) {
      setMany(inp ? [inp] : []);
    },
    setMany,
    render(g, args: any) {
      if (!insts.length || !prog || !towerBuf || !rotorBuf) return;
      const gl2 = g as WebGLRenderingContext;
      const M: number[] = Array.from((args.defaultProjectionData?.mainMatrix ?? args.modelViewProjectionMatrix ?? args) as ArrayLike<number>);
      gl2.useProgram(prog);
      const uM = gl2.getUniformLocation(prog, 'u_m');
      const ap = gl2.getAttribLocation(prog, 'a_p'), ac = gl2.getAttribLocation(prog, 'a_c');
      gl2.enableVertexAttribArray(ap);
      gl2.enableVertexAttribArray(ac);
      gl2.enable(gl2.DEPTH_TEST);
      gl2.depthFunc(gl2.LEQUAL);
      gl2.disable(gl2.CULL_FACE);
      gl2.disable(gl2.BLEND);

      let anySpin = false;
      const nowSec = performance.now() / 1000;
      for (const it of insts) {
        const ox = it.origin.x, oy = it.origin.y, oz = it.origin.z;
        const T = M.slice();
        for (let r = 0; r < 4; r++) T[12 + r] = M[r] * ox + M[4 + r] * oy + M[8 + r] * oz + M[12 + r];
        gl2.uniformMatrix4fv(uM, false, new Float32Array(T));

        gl2.bindBuffer(gl2.ARRAY_BUFFER, towerBuf);
        gl2.bufferData(gl2.ARRAY_BUFFER, it.towerData, gl2.DYNAMIC_DRAW);
        gl2.vertexAttribPointer(ap, 3, gl2.FLOAT, false, 24, 0);
        gl2.vertexAttribPointer(ac, 3, gl2.FLOAT, false, 24, 12);
        gl2.drawArrays(gl2.TRIANGLES, 0, it.nTower);

        if (it.rotorLocal.length) {
          const omega = it.speed >= 2.2 && !reduce() ? Math.min(7, 0.55 * it.speed) : 0;
          if (omega > 0) anySpin = true;
          const ang = omega > 0 ? (nowSec * omega + it.phase) % (Math.PI * 2) : 0.4 + it.phase;
          const ca = Math.cos(ang), sa = Math.sin(ang);
          const [fx, fy] = it.axis;
          const rx = fy, ry = -fx;
          const dyn = new Float32Array(it.rotorLocal.length);
          for (let i = 0; i < it.rotorLocal.length; i += 6) {
            const u0 = it.rotorLocal[i], v0 = it.rotorLocal[i + 1], w0 = it.rotorLocal[i + 2];
            const u = u0 * ca - v0 * sa, v = u0 * sa + v0 * ca;
            const ex = it.hubOff[0] + rx * u + fx * w0;
            const ey = it.hubOff[1] + ry * u + fy * w0;
            const ez = it.hubOff[2] + v;
            dyn[i] = ex * it.scale;
            dyn[i + 1] = -ey * it.scale;
            dyn[i + 2] = ez * it.scale;
            dyn[i + 3] = it.rotorLocal[i + 3];
            dyn[i + 4] = it.rotorLocal[i + 4];
            dyn[i + 5] = it.rotorLocal[i + 5];
          }
          gl2.bindBuffer(gl2.ARRAY_BUFFER, rotorBuf);
          gl2.bufferData(gl2.ARRAY_BUFFER, dyn, gl2.DYNAMIC_DRAW);
          gl2.vertexAttribPointer(ap, 3, gl2.FLOAT, false, 24, 0);
          gl2.vertexAttribPointer(ac, 3, gl2.FLOAT, false, 24, 12);
          gl2.drawArrays(gl2.TRIANGLES, 0, dyn.length / 6);
        }
      }
      if (anySpin) map.triggerRepaint();
    },
  };
}
