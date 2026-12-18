'use client';
// 크리스마스 시즌 그리기: 자라는 트리(오너먼트·선물·전구), 창밖 눈과 썰매, 캐릭터 시즌 소품.
// 트리 몸통 그림과 오너먼트 도트 맵은 art/xmas.py → public/art/xmas/xmas.json. 색은 모두 방 32색.
import type { AccKind, TreeState } from './season';

type XY = [number, number];
export interface XmasStage {
  img: string; w: number; h: number; ax: number; ay: number; foot: number; orn: XY[]; lights: XY[]; star: XY | null;
  /** 큰 트리: 오너먼트·선물 배율과 선물 자리(화분 바닥 기준) */
  os?: number; gs?: number; giftAt?: XY[];
  /** 방(레벨 번호)마다 따로 그린 판 — 천장 낮은 클로즈업엔 작게 */
  lv?: Record<string, Omit<XmasStage, 'lv'>>;
}
/** 이 방에서 쓸 트리 판 */
export const stageFor = (xd: XmasData, stage: number, li: number): XmasStage => {
  const st = xd.stages[stage];
  return st.lv?.[String(li)] ?? st;
};
export interface XmasData {
  stages: XmasStage[];
  orn: Record<string, string[]>;
  gift: string[]; giftColors: [string, string][]; giftAt: XY[];
  pal: Record<string, [number, number, number]>;
}

const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const hex = (p: [number, number, number]) => `rgb(${p[0]},${p[1]},${p[2]})`;
function stamp(x: CanvasRenderingContext2D, rows: string[], ox: number, oy: number, pal: XmasData['pal'], sub?: Record<string, string>, k = 1) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === '.') continue;
      x.fillStyle = hex(pal[sub?.[ch] ?? ch]); x.fillRect(ox + i * k, oy + j * k, k, k);
    }
  });
}

/** 트리 한 장(몸통 + 받은 순서대로 오너먼트 + 선물). ax, ay = 화분 바닥(방에 놓는 기준점) */
export interface TreePiece { c: HTMLCanvasElement; ax: number; ay: number; foot: number; lights: XY[]; star: XY | null; wide: number }
export function buildTree(xd: XmasData, body: HTMLImageElement, tree: TreeState, li = 0): TreePiece {
  const st = stageFor(xd, tree.stage, li), os = st.os ?? 1, gs = st.gs ?? 1, gat = st.giftAt ?? xd.giftAt;
  const reach = tree.gifts ? Math.max(...gat.slice(0, tree.gifts).map(([dx]) => Math.abs(dx))) + 5 * gs : 0;
  const side = Math.max(2, Math.ceil(reach - st.w / 2) + 2);
  const W = st.w + 2 * side, ox = side, c = canvas(W, st.h + 6 * gs), x = c.getContext('2d')!;
  x.drawImage(body, ox, 0);
  const n = Math.min(tree.kinds.length, st.orn.length);
  for (let k = 0; k < n; k++) {
    const rows = xd.orn[tree.kinds[k]] ?? xd.orn.red, [px, py] = st.orn[k];
    stamp(x, rows, ox + px - ((rows[0].length * os) >> 1), py - ((rows.length * os) >> 1), xd.pal, undefined, os);
  }
  for (let k = 0; k < tree.gifts; k++) {
    const [dx, dy] = gat[k], [a, b] = xd.giftColors[k % xd.giftColors.length];
    stamp(x, xd.gift, ox + st.ax + dx - 3 * gs, st.ay + dy - 5 * gs, xd.pal, { b: a, n: b }, gs);
  }
  return { c, ax: ox + st.ax, ay: st.ay, foot: st.foot, lights: st.lights.map(([a, b]) => [ox + a, b]), star: st.star ? [ox + st.star[0], st.star[1]] : null,
    wide: Math.max(st.w / 2, reach) };
}

const BULB = ['#e8b84a', '#cc4a3c', '#c4e8f8', '#e08c9c'];
/** 트리 전구(방 좌표). 낮엔 작은 색 점, 저녁·밤엔 하나씩 깜빡이며 빛난다. 꼭대기 별은 밤에 가끔 반짝 */
export function drawTreeLights(ctx: CanvasRenderingContext2D, s: number, t: number, night: boolean, lights: XY[], star: XY | null) {
  const dot = (x: number, y: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(x * s, y * s, s, s); };
  lights.forEach(([x, y], i) => {
    const col = BULB[i % BULB.length];
    const on = t < 0 || Math.sin(t * 1.7 + i * 1.9) > -0.35;
    if (!night) { dot(x, y, col); return; }
    if (!on) { dot(x, y, 'rgba(27,22,38,0.55)'); return; }
    dot(x, y, col);
    const halo = col === BULB[0] ? 'rgba(232,184,74,0.45)' : col === BULB[1] ? 'rgba(204,74,60,0.4)' : col === BULB[2] ? 'rgba(196,232,248,0.4)' : 'rgba(224,140,156,0.4)';
    dot(x - 1, y, halo); dot(x + 1, y, halo); dot(x, y - 1, halo); dot(x, y + 1, halo);
  });
  if (star && night) {
    const [x, y] = star;
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.abs(dx) + Math.abs(dy);
      if (d >= 4 && d <= 5 && (x + y + dx + dy) % 2 === 0) dot(x + dx, y + dy, 'rgba(255,236,170,0.35)');
    }
    if (t >= 0 && (t % 3.2) < 0.45) {
      dot(x, y - 5, '#ffffff'); dot(x, y - 6, 'rgba(255,255,255,0.6)'); dot(x - 5, y, 'rgba(255,255,255,0.8)'); dot(x + 5, y, 'rgba(255,255,255,0.8)');
    }
  }
}

// ---------- 창밖 눈과 썰매 ----------
export interface Glass { mask: Uint8Array; W: number; wins: { x: number; y: number; w: number; h: number }[]; moon: number }
// 순록 두 마리(갈색, 앞 순록은 빨간 코) + 빨간 썰매 + 금빛 고삐·썰매 날. 밤하늘에서도 보이게 색을 입힌다
const SLEIGH = [
  'k.k........k.k..........',
  '.k..........k...........',
  'rKK........KKK......SS..',
  '.KKKKK.....KKKKKyyyywS..',
  '.KKKKK.....KKKKK.SSSSSS.',
  '.K...K.....K...K.SSSSSS.',
  '................yyyyyyyy',
];
const SLEIGH_C: Record<string, string> = { k: '#c08454', K: '#96603a', r: '#cc4a3c', S: '#cc4a3c', y: '#e8b84a', w: '#f6f2e8' };
/**
 * 시즌 동안 창 유리 안에만 눈이 내린다(창 앞 식물·물건에 가려진 곳은 그리지 않음).
 * 밤에는 가장 큰 창(해·달이 있는 창)으로 루돌프 썰매가 가끔 지나간다 — 평소 30초마다, 12월 24·25일은 12초마다.
 */
export function windowFx(ctx: CanvasRenderingContext2D, s: number, t: number, g: Glass, night: boolean, eve: boolean) {
  const fr = (i: number, n: number) => { const v = Math.sin(i * 91.7 + n * 47.3) * 43758.5453; return v - Math.floor(v); };
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < g.W && g.mask[y * g.W + x] === 1;
  const dot = (x: number, y: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(x * s, y * s, s, s); };
  g.wins.forEach((w, wi) => {
    const n = Math.max(4, Math.round((w.w * w.h) / 110));
    for (let i = 0; i < n; i++) {
      const k = i + wi * 97, sp = 5 + fr(k, 1) * 7;
      const y = Math.round(w.y + ((fr(k, 2) * w.h + t * sp) % w.h)), x = Math.round(w.x + fr(k, 3) * w.w + Math.sin(t * .7 + k) * 2);
      if (on(x, y)) dot(x, y, k % 4 ? '#f6f2e8' : '#c4e8f8');
    }
  });
  if (!night || g.moon < 0 || t < 0) return;
  const w = g.wins[g.moon], P = eve ? 12 : 30, D = Math.max(5, w.w / 14), ph = t % P;
  if (ph > D) return;
  const sw = SLEIGH[0].length, x0 = Math.round(w.x + w.w + 2 - ((w.w + sw + 4) * ph) / D), y0 = Math.round(w.y + w.h * 0.2 + Math.sin(ph * 3) * 1.5);
  SLEIGH.forEach((row, j) => {
    for (let i = 0; i < sw; i++) {
      const ch = row[i];
      if (ch !== '.' && on(x0 + i, y0 + j)) dot(x0 + i, y0 + j, SLEIGH_C[ch]);
    }
  });
  for (let k = 1; k <= 4; k++) {                                    // 반짝이 꼬리
    const tx = x0 + sw + k * 3, ty = y0 + 5 + ((k + Math.floor(t * 8)) % 2);
    if (on(tx, ty)) dot(tx, ty, k < 3 ? '#e8b84a' : 'rgba(232,184,74,0.5)');
  }
}

// ---------- 캐릭터 시즌 소품 ----------
/** 소품을 얹을 자리(캐릭터 프레임 위쪽 여백) */
export const ACC_PAD = 13;
const AC = { O: '#1b1626', red: '#cc4a3c', redD: '#96322c', white: '#f6f2e8', wallS: '#d2c2a2', green: '#5a9e5a', greenD: '#3a6e44', yellow: '#e8b84a', woodL: '#c08454', wood: '#96603a' };
const ANTLER = ['k..k', 'k.k.', '.kk.', '..k.', '..k.'];
/**
 * 그려진 캐릭터 프레임 위에 산타 모자·루돌프 머리띠·엘프 모자를 얹는다. 머리 꼭대기와 폭은 프레임 픽셀에서 찾으므로
 * 앞·뒤·옆·앉기 모든 프레임과 머리 모양에 맞는다(옆모습은 시트에서 오른쪽을 본다 → 모자 끝은 뒤쪽 = 왼쪽).
 */
export function drawAcc(x: CanvasRenderingContext2D, w: number, h: number, kind: AccKind, dir: 'front' | 'back' | 'side') {
  const d = x.getImageData(0, 0, w, h).data, a = (px: number, py: number) => px >= 0 && py >= 0 && px < w && py < h && d[(py * w + px) * 4 + 3] > 0;
  let top = -1;
  for (let y = 0; y < h && top < 0; y++) for (let i = 0; i < w; i++) if (a(i, y)) { top = y; break; }
  if (top < 0) return;
  // 모자는 머리 위쪽을 덮게 꼭대기에서 5줄 아래에 테를 두른다(머리띠는 꼭대기 바로 아래)
  const row = kind === 'rudolph' ? top + 3 : top + 5;
  let xL = -1, xR = -1;
  for (let i = 0; i < w; i++) if (a(i, row)) { if (xL < 0) xL = i; xR = i; }
  const cx = (xL + xR) / 2, hw = xR - xL;
  const px = new Map<number, string>(), key = (X: number, Y: number) => Y * 1000 + X;
  const put = (X: number, Y: number, c: string) => { X = Math.round(X); Y = Math.round(Y); if (X >= 0 && Y >= 0 && X < w && Y < h) px.set(key(X, Y), c); };
  let bandBottom = top + 3;
  const lean = dir === 'side' ? -1 : dir === 'back' ? -1 : 1;
  if (kind === 'santa' || kind === 'elf') {
    const santa = kind === 'santa', bt = top + 4;
    bandBottom = santa ? bt + 1 : bt;
    for (let X = xL - 1; X <= xR + 1; X++) {
      if (santa) { put(X, bt, AC.white); put(X, bt + 1, X > xL + hw * .66 ? AC.wallS : AC.white); }
      else put(X, bt, (X - xL) % 3 === 0 ? AC.white : AC.red);
    }
    const rows = santa ? 10 : 12, base = Math.round(hw * (santa ? 0.84 : 0.7)), body = santa ? AC.red : AC.green, dark = santa ? AC.redD : AC.greenD;
    let tipX = cx, tipY = bt - 1;
    for (let j = 0; j < rows; j++) {
      const f = santa ? Math.pow(1 - j / rows, 0.8) : 1 - j / rows;   // 산타 모자는 아래가 통통하게
      const wj = Math.max(santa ? 2 : 1, Math.round(base * f)), c = cx + lean * j * (santa ? 0.75 : 0.4), y = bt - 1 - j;
      for (let i = 0; i < wj; i++) { const X = c - wj / 2 + i + .5; put(X, y, i >= wj * .66 ? dark : body); }
      tipX = c; tipY = y;
    }
    if (santa) {                                         // 끝이 옆으로 늘어지고 흰 방울
      put(tipX + lean, tipY, AC.red); put(tipX + lean * 2, tipY + 1, AC.red);
      const bx = tipX + lean * 3, by = tipY + 2;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) put(bx + dx, by + dy, dx === 1 && dy === 1 ? AC.wallS : AC.white);
    } else {                                             // 끝이 살짝 말리고 금방울
      put(tipX + lean, tipY - 1, AC.green); put(tipX + lean * 2, tipY - 1, AC.green);
      put(tipX + lean * 3, tipY, AC.yellow); put(tipX + lean * 3, tipY + 1, AC.yellow);
    }
  } else {
    const by = top + 1;
    bandBottom = by;
    for (let X = xL + 1; X <= xR - 1; X++) put(X, by, AC.wood);
    const ant = (ax: number, mirror: boolean) => ANTLER.forEach((r, j) => {
      for (let i = 0; i < r.length; i++) if (r[i] === 'k') put(ax + (mirror ? -i : i), by - ANTLER.length + j, AC.woodL);
    });
    if (dir === 'side') ant(Math.round(cx) - 2, false);
    else { ant(xL + 1, false); ant(xR - 1, true); }
  }
  // 외곽선: 모자 둘레(얼굴·머리카락 위로는 긋지 않는다)
  const out: [number, number][] = [];
  for (const k of px.keys()) {
    const X = k % 1000, Y = Math.floor(k / 1000);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = X + dx, ny = Y + dy;
      if (px.has(key(nx, ny)) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (a(nx, ny) && ny > bandBottom - 2) continue;
      out.push([nx, ny]);
    }
  }
  for (const [k, c] of px) { x.fillStyle = c; x.fillRect(k % 1000, Math.floor(k / 1000), 1, 1); }
  x.fillStyle = AC.O;
  for (const [X, Y] of out) x.fillRect(X, Y, 1, 1);
}

// ---------- 창이 가려진 방의 시즌 장식 ----------
/** 천장 아래 가랜드(초록 장식 줄 + 꼬마전구). 고리마다 살짝 늘어진다. 전구 자리를 돌려준다(밤에 빛남) */
export function drawGarland(x: CanvasRenderingContext2D, gy: number, x0: number, x1: number): XY[] {
  const bulbs: XY[] = [], span = 44, sag = 4;
  const yAt = (px: number) => { const t = ((px - x0) % span) / span; return Math.round(gy + sag * (1 - (t * 2 - 1) ** 2)); };
  for (let px = x0; px <= x1; px++) {
    const y = yAt(px);
    x.fillStyle = '#3a6e44'; x.fillRect(px, y, 1, 2);
    x.fillStyle = (px * 7) % 5 === 0 ? '#9cc864' : '#5a9e5a'; x.fillRect(px, y + 1, 1, 1);
    if ((px - x0) % span === 0) { x.fillStyle = '#cc4a3c'; x.fillRect(px - 1, y - 1, 3, 2); x.fillStyle = '#96322c'; x.fillRect(px, y + 1, 1, 2); }   // 고리마다 작은 리본
    if ((px - x0) % 7 === 3) { x.fillStyle = '#1b1626'; x.fillRect(px, y + 2, 1, 1); bulbs.push([px, y + 3]); }
  }
  return bulbs;
}
const WREATH = [
  '....OOOOO....',
  '..OOgGgGgOO..',
  '.OgGrgGgGgGO.',
  '.OGgOOOOOgrO.',
  'OgGO.....OGgO',
  'OGrO.....OgGO',
  'OgGO.....OGrO',
  'OGgO.....OgGO',
  '.OgGO...OGgO.',
  '.OGgrOOOgGgO.',
  '..OOgRrRgOO..',
  '....RrOrR....',
  '...RO...OR...',
];
const WREATH_C: Record<string, string> = { O: '#1b1626', g: '#5a9e5a', G: '#3a6e44', r: '#cc4a3c', R: '#96322c' };
/** 벽에 거는 리스(가운데 = cx, cy) */
export function drawWreath(x: CanvasRenderingContext2D, cx: number, cy: number) {
  WREATH.forEach((row, j) => { for (let i = 0; i < row.length; i++) { const c = WREATH_C[row[i]]; if (c) { x.fillStyle = c; x.fillRect(cx - 6 + i, cy - 6 + j, 1, 1); } } });
}
/** 창 유리 가장자리 성에(보이는 유리에만). 모서리일수록 짙다 */
export function drawFrost(ctx: CanvasRenderingContext2D, s: number, g: Glass) {
  const on = (x: number, y: number) => g.mask[y * g.W + x] === 1;
  for (const w of g.wins) {
    for (let y = w.y; y < w.y + w.h; y++)
      for (let x = w.x; x < w.x + w.w; x++) {
        if (!on(x, y)) continue;
        const d = Math.min(x - w.x, w.x + w.w - 1 - x, y - w.y, w.y + w.h - 1 - y), corner = Math.min(x - w.x, w.x + w.w - 1 - x) + Math.min(y - w.y, w.y + w.h - 1 - y);
        const k = (x * 13 + y * 7) % 5;
        if (d === 0 || (d === 1 && k < 3) || (d === 2 && k === 0) || (corner < 6 && k < 2)) {
          ctx.fillStyle = d === 0 ? 'rgba(246,242,232,0.75)' : 'rgba(196,232,248,0.6)'; ctx.fillRect(x * s, y * s, s, s);
        }
      }
  }
}
