// v5.3: Автономный генератор QR-кода в векторный SVG (ISO/IEC 18004, Byte mode, ECC Level L, версии 1–10).
// Работает полностью офлайн без внешних API и сторонних зависимостей (до 271 байта UTF-8).

// Таблица версий 1..10 для уровня коррекции L (7%): [ecCodewordsPerBlock, ...dataCodewordsPerBlock]
const V_L: [number, number[]][] = [
  [0, []],
  [7, [19]],
  [10, [34]],
  [15, [55]],
  [20, [80]],
  [26, [108]],
  [18, [68, 68]],
  [20, [78, 78]],
  [24, [97, 97]],
  [30, [116, 116]],
  [18, [68, 68, 69, 69]],
];

const ALIGN: number[][] = [
  [],
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
];

// Арифметика поля Галуа GF(256) с примитивным полиномом x^8 + x^4 + x^3 + x^2 + 1 (0x11d)
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

const gfMul = (a: number, b: number) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

function rsPoly(deg: number): Uint8Array {
  let p = new Uint8Array([1]);
  for (let i = 0; i < deg; i++) {
    const next = new Uint8Array(p.length + 1);
    for (let j = 0; j < p.length; j++) {
      next[j] ^= p[j];
      next[j + 1] ^= gfMul(p[j], EXP[i]);
    }
    p = next;
  }
  return p;
}

function rsRem(data: Uint8Array, ecLen: number): Uint8Array {
  const gen = rsPoly(ecLen);
  const rem = new Uint8Array(ecLen);
  for (const b of data) {
    const factor = b ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecLen - 1] = 0;
    for (let i = 0; i < ecLen; i++) rem[i] ^= gfMul(gen[i + 1], factor);
  }
  return rem;
}

function bchFormat(ecLevelBits: number, mask: number): number {
  const data = (ecLevelBits << 3) | mask;
  let d = data << 10;
  for (let i = 14; i >= 10; i--) if ((d >> i) & 1) d ^= 0x537 << (i - 10);
  return ((data << 10) | d) ^ 0x5412;
}

function bchVersion(ver: number): number {
  let d = ver << 12;
  for (let i = 17; i >= 12; i--) if ((d >> i) & 1) d ^= 0x1f25 << (i - 12);
  return (ver << 12) | d;
}

/** Строит булеву матрицу QR-кода для строки UTF-8. */
export function qrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  let ver = 1;
  while (ver <= 10) {
    const cap = V_L[ver][1].reduce((a, b) => a + b, 0) - (ver <= 9 ? 2 : 3);
    if (bytes.length <= cap) break;
    ver++;
  }
  if (ver > 10) throw new Error(`QR payload too long (${bytes.length} bytes > 271)`);

  const [ecLen, blockLens] = V_L[ver];
  const totalData = blockLens.reduce((a, b) => a + b, 0);
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, ver <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);
  const maxBits = totalData * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataWords = new Uint8Array(totalData);
  for (let i = 0; i < bits.length / 8; i++) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i * 8 + j];
    dataWords[i] = v;
  }
  const pads = [0xec, 0x11];
  for (let i = bits.length / 8, p = 0; i < totalData; i++, p ^= 1) dataWords[i] = pads[p];

  // Разбивка по блокам и перемежение (interleaving)
  const dBlocks: Uint8Array[] = [];
  const eBlocks: Uint8Array[] = [];
  let off = 0;
  for (const len of blockLens) {
    const blk = dataWords.slice(off, off + len);
    off += len;
    dBlocks.push(blk);
    eBlocks.push(rsRem(blk, ecLen));
  }
  const codewords: number[] = [];
  const maxD = Math.max(...blockLens);
  for (let i = 0; i < maxD; i++) for (const b of dBlocks) if (i < b.length) codewords.push(b[i]);
  for (let i = 0; i < ecLen; i++) for (const b of eBlocks) codewords.push(b[i]);

  const size = ver * 4 + 17;
  const mod: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
  const isFunc: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
  const setF = (r: number, c: number, dark: boolean) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    mod[r][c] = dark;
    isFunc[r][c] = true;
  };

  const finder = (r0: number, c0: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const d = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
        setF(r0 + dr, c0 + dc, d !== 2 && d !== 4);
      }
    }
  };
  finder(0, 0);
  finder(0, size - 7);
  finder(size - 7, 0);

  for (let i = 8; i < size - 8; i++) {
    setF(6, i, i % 2 === 0);
    setF(i, 6, i % 2 === 0);
  }

  const al = ALIGN[ver];
  for (const r of al) {
    for (const c of al) {
      if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) continue;
      for (let dr = -2; dr <= 2; dr++)
        for (let dc = -2; dc <= 2; dc++) setF(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
    }
  }

  // Резерв формата и темного модуля
  for (let i = 0; i <= 8; i++) {
    if (!isFunc[8][i]) setF(8, i, false);
    if (!isFunc[i][8]) setF(i, 8, false);
    if (i < 8) {
      if (!isFunc[8][size - 1 - i]) setF(8, size - 1 - i, false);
      if (!isFunc[size - 1 - i][8]) setF(size - 1 - i, 8, false);
    }
  }
  setF(size - 8, 8, true);

  if (ver >= 7) {
    const vb = bchVersion(ver);
    for (let i = 0; i < 18; i++) {
      const bit = ((vb >> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setF(a, b, bit);
      setF(b, a, bit);
    }
  }

  // Запись битов зигзагом справа налево и маска 0 ((r + c) % 2 === 0)
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let up = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < size; v++) {
      const r = up ? size - 1 - v : v;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (isFunc[r][c]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          dark = ((codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1) === 1;
          bitIdx++;
        }
        if ((r + c) % 2 === 0) dark = !dark;
        mod[r][c] = dark;
      }
    }
    up = !up;
  }

  // Запись битов формата (ECC-L = 0b01, маска = 0)
  const fmtBits = bchFormat(0b01, 0);
  for (let i = 0; i <= 5; i++) mod[8][i] = ((fmtBits >> i) & 1) === 1;
  mod[8][7] = ((fmtBits >> 6) & 1) === 1;
  mod[8][8] = ((fmtBits >> 7) & 1) === 1;
  mod[7][8] = ((fmtBits >> 8) & 1) === 1;
  for (let i = 9; i < 15; i++) mod[14 - i][8] = ((fmtBits >> i) & 1) === 1;
  for (let i = 0; i < 8; i++) mod[8][size - 1 - i] = ((fmtBits >> i) & 1) === 1;
  for (let i = 8; i < 15; i++) mod[size - 15 + i][8] = ((fmtBits >> i) & 1) === 1;

  return mod;
}

/** Рендер QR-кода в компактный векторный SVG с тихой зоной (border = 2 модуля). */
export function qrSvg(text: string, px = 116, label = 'QR-код ссылки на расчёт'): string {
  try {
    const m = qrMatrix(text);
    const n = m.length;
    const pad = 2;
    const vb = n + pad * 2;
    let d = '';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (m[r][c]) d += `M${c + pad},${r + pad}h1v1h-1z`;
      }
    }
    return `<svg class="qr-svg" viewBox="0 0 ${vb} ${vb}" width="${px}" height="${px}" shape-rendering="crispEdges" role="img" aria-label="${label.replace(/"/g, '&quot;')}"><rect width="${vb}" height="${vb}" fill="#ffffff" rx="1.5"/><path d="${d}" fill="#1B2A4A"/></svg>`;
  } catch {
    return '';
  }
}
