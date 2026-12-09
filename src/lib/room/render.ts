'use client';
// 브라우저 전용: 방 그림을 캔버스에 합성한다(프로토타입 v0.6과 같은 순서).
import type { ArtLevel, ArtManifest, ItemId, RoomBook, RoomState, ThemeKey, Tod } from './types';
import { autoTheme, bragList, itemOn, pickLevel, pickedVar, themePicks, type Placed } from './logic';
import { autoTod } from './time';
import { EBOOK_MARK } from './look';
import { levelSlots, parseGarden, placeGarden, type GardenEntry, type PlantsData } from './garden';
import { kstDay, seasonNow, type AccKind } from './season';
import { ACC_PAD, buildTree, drawAcc, drawFrost, drawGarland, drawTreeLights, drawWreath, windowFx, type Glass, type XmasData } from './xmas';

export interface LoadedArt {
  art: ArtManifest;
  /** 식물 정원(public/art/plants.json). 못 받으면 null — 방은 식물 없이 그린다 */
  plants: PlantsData | null;
  /** 크리스마스 트리(public/art/xmas/xmas.json). 못 받으면 null — 트리 없이 그린다 */
  xmas: XmasData | null;
  img: (path: string) => HTMLImageElement;
  /** 필요한 그림만 받아 둔다(이미 받은 건 건너뜀) */
  need: (paths: Iterable<string>) => Promise<void>;
}
/**
 * 그림 목록(manifest)만 먼저 받고, 그림은 지금 방에 필요한 것만 그때그때 받는다.
 * (예전에는 모든 방·스타일·꾸미기 모양 340여 장을 처음에 한꺼번에 받았다)
 */
export async function loadArt(base = '/art'): Promise<LoadedArt> {
  const [art, plants, xmas]: [ArtManifest, PlantsData | null, XmasData | null] = await Promise.all([
    fetch(`${base}/manifest.json`).then((r) => r.json()),
    fetch(`${base}/plants.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    fetch(`${base}/xmas/xmas.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);
  // 예전 '화분' 아이템(50권)은 식물 정원으로 바뀌었다
  art.itemdefs = art.itemdefs.filter((d) => d.id !== 'plant');
  art.levels.forEach((L) => { L.items = L.items.filter((it) => it.id !== 'plant'); });
  const map = new Map<string, HTMLImageElement>(), pending = new Map<string, Promise<void>>();
  const one = (p: string) => {
    let pr = pending.get(p);
    if (!pr) {
      pr = new Promise<void>((ok, bad) => {
        const im = new Image();
        im.onload = () => { map.set(p, im); ok(); };
        im.onerror = () => { pending.delete(p); bad(new Error('art load failed: ' + p)); };
        im.src = `${base}/${p}`;
      });
      pending.set(p, pr);
    }
    return pr;
  };
  const need = async (paths: Iterable<string>) => { await Promise.all([...new Set(paths)].map(one)); };
  await need([art.avatar.img]);
  return { art, plants, xmas, img: (p) => map.get(p)!, need };
}

// ---------- 시간대 조명 ----------
type Tint = [number, number, number, number, number, number] | null;
// 밤(v0.7): 깜깜하지 않게 — 창밖과 살짝 푸른 벽으로 밤을 보이고, 바닥 나무색·책장 칸은 보이게
const ROOM_TINT: Record<Tod, Tint> = { 새벽: [.74, .72, .9, 8, 0, 28], 낮: null, 노을: [1, .8, .66, 22, 6, 0], 밤: [.74, .74, .86, 0, 0, 10] };
const ROOM_HALF: Record<Tod, Tint> = { 새벽: [.88, .86, .95, 4, 0, 12], 낮: null, 노을: [1, .88, .78, 12, 2, 0], 밤: [.9, .88, .9, 6, 4, 4] };
const ROOM_LIT: Record<Tod, Tint> = { 새벽: null, 낮: null, 노을: null, 밤: [1, .97, .9, 4, 2, 0] };
type Light = ArtLevel['lights'][number];

function makeShader(pal: [number, number, number][]) {
  const near = new Map<number, [number, number, number]>();
  const nearPal = (r: number, g: number, b: number) => {
    const k = (r << 16) | (g << 8) | b;
    let v = near.get(k);
    if (v) return v;
    let bd = 1e9;
    for (const p of pal) {
      const d = (r - p[0]) ** 2 + (g - p[1]) ** 2 + (b - p[2]) ** 2;
      if (d < bd) { bd = d; v = p; }
    }
    near.set(k, v!);
    return v!;
  };
  const caches = new Map<Tint, Map<number, [number, number, number]>>();
  const tint = (r: number, g: number, b: number, T: NonNullable<Tint>) => {
    let m = caches.get(T);
    if (!m) caches.set(T, (m = new Map()));
    const k = (r << 16) | (g << 8) | b;
    let v = m.get(k);
    if (!v) {
      v = nearPal(Math.min(255, r * T[0] + T[3]) | 0, Math.min(255, g * T[1] + T[4]) | 0, Math.min(255, b * T[2] + T[5]) | 0);
      m.set(k, v);
    }
    return v;
  };
  /** 조명 안쪽 → 중간 → 바깥 3단, 경계 한 줄은 체크무늬. 색은 32색으로 되돌린다 */
  return function shade(ctx: CanvasRenderingContext2D, w: number, h: number, tod: Tod, lights: Light[],
    skip: Uint8ClampedArray | null, ox = 0, oy = 0, maxBand = 2) {
    const T = ROOM_TINT[tod];
    if (!T) return;
    const im = ctx.getImageData(0, 0, w, h), d = im.data;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (!d[i + 3] || (skip && skip[i + 3])) continue;
        let q = 9;
        for (const l of lights) q = Math.min(q, ((x + ox - l.x) / l.rx) ** 2 + ((y + oy - l.y) / l.ry) ** 2);
        const ck = (x + y) & 1;
        const band = Math.min(maxBand, q < .5 || (q < .56 && ck) ? 0 : q < 1 || (q < 1.1 && ck) ? 1 : 2);
        const TT = band === 0 ? ROOM_LIT[tod] : band === 1 ? ROOM_HALF[tod] : T;
        if (!TT) continue;
        const P = tint(d[i], d[i + 1], d[i + 2], TT);
        d[i] = P[0]; d[i + 1] = P[1]; d[i + 2] = P[2];
      }
    ctx.putImageData(im, 0, 0);
  };
}

// ---------- 책 그리기 ----------
function px(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, col: string) {
  c.fillStyle = col; c.fillRect(x, y, w, h);
}
export function drawCover(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, b: RoomBook) {
  const L = b.look;
  px(c, x, y, w, h, L.c1); c.fillStyle = L.c2;
  if (L.pat === 'band') c.fillRect(x, y + Math.round(h * .58), w, Math.max(1, Math.round(h * .18)));
  else if (L.pat === 'circle') {
    const cx = w / 2, cy = h * .58, r = w * .3;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const dx = i + .5 - cx, dy = j + .5 - cy; if (dx * dx + dy * dy <= r * r) c.fillRect(x + i, y + j, 1, 1); }
  } else if (L.pat === 'split') { for (let j = 0; j < h; j++) { const len = Math.round(w * j / h); c.fillRect(x + w - len, y + j, len, 1); } }
  else if (L.pat === 'grid') { const s = Math.max(1, Math.round(w / 7)); for (let j = Math.round(h * .38); j < h - s; j += s * 2) for (let i = s; i < w - s; i += s * 2) c.fillRect(x + i, y + j, s, s); }
  else if (L.pat === 'stripe') { const s = Math.max(1, Math.round(w / 8)), t = Math.round(h * .32); for (let i = 0; i < w; i += s * 2) c.fillRect(x + i, y + t, s, h - t); }
  else if (L.pat === 'frame') { const m = Math.max(1, Math.round(w * .12)); c.fillRect(x + m, y + m, w - 2 * m, h - 2 * m); px(c, x + 2 * m, y + 2 * m, w - 4 * m, h - 4 * m, L.c1); }
  const tw = Math.max(2, Math.round(w * .62)), th = Math.max(1, Math.round(h * .07)), tx = x + Math.max(1, Math.round(w * .14)), ty = y + Math.max(1, Math.round(h * .1));
  px(c, tx, ty, tw, th, L.tc); px(c, tx, ty + th * 2, Math.max(1, Math.round(tw * .6)), Math.max(1, Math.round(th * .7)), L.tc);
  if (b.format === 'ebook') px(c, x, y + h - 1, w, 1, EBOOK_MARK);
}
function drawSpine(c: CanvasRenderingContext2D, p: Placed) {
  const { x, y, w, h, book: b } = p, L = b.look;
  px(c, x, y, w, h, L.c1); px(c, x, y + 2, w, 2, L.c2);
  const tx = x + Math.floor((w - 1) / 2), len = Math.min(h - 9, Math.max(3, b.title.length + 1)), skip = b.vol ? b.vol % 3 : 2;
  c.fillStyle = L.tc;
  for (let i = 0; i < len; i++) if (i % 3 !== skip) c.fillRect(tx, y + 5 + i, 1, 1);
  px(c, x, y + h - 3, w, 1, L.c2);
  if (b.format === 'ebook') { px(c, x, y, w, 1, EBOOK_MARK); px(c, x, y + h - 1, w, 1, EBOOK_MARK); }
  if (w >= 3) px(c, x + w - 1, y, 1, h, 'rgba(0,0,0,0.28)');
}

// ---------- 방 합성 ----------
export interface Hit { book?: RoomBook; empty?: boolean; brag?: boolean; tree?: boolean; x: number; y: number; w: number; h: number }
/** 바닥 물건 한 개(시간대 그늘까지 입힌 조각). base = 바닥에 닿는 y(앞뒤 순서) */
export interface FloorPiece { id: string; c: HTMLCanvasElement; x: number; y: number; base: number; w: number }
/** 캐릭터 한 프레임: x,y = 발 위치(방 좌표) */
export interface ActorDraw { src: HTMLCanvasElement; x: number; y: number; flip?: boolean; base?: number }
export interface World {
  li: number; level: ArtLevel; theme: ThemeKey; tod: Tod;
  /** 벽·책·벽 물건(바닥 물건 제외) */
  back: HTMLCanvasElement; floor: FloorPiece[]; lights: Light[];
  /** 지금 켜진 바닥 물건 자리(캐릭터가 피해 간다) [x0,y0,x1,y1] */
  blocks: [number, number, number, number][];
  /** 들를 곳(물건이 켜져 있을 때만) */
  poi: NonNullable<ArtLevel['walk']>['poi'];
  /** 샹들리에 효과 자리(켜져 있을 때) */
  fx: { glow: [number, number][]; sparkle: [number, number][] } | null;
  hits: Hit[]; overflow: number; bragSlots: number;
  /** 크리스마스 트리 전구·별(방 좌표). 트리가 없으면 null */
  tree: { lights: [number, number][]; star: [number, number] | null } | null;
  /** 창 유리 자리(앞에 걸린 물건·식물은 뺌) — 창밖 눈·썰매용 */
  glass: Glass;
  /** 시즌 효과: 창밖 눈(12월~1월 첫 토요일), eve = 12월 24·25일 */
  season: { snow: boolean; eve: boolean };
  /** 창이 거의 가려진 방(유리 40% 미만이 보임)의 시즌 장식: 천장 가랜드 전구 자리 + 성에 */
  deco: { blocked: boolean; bulbs: [number, number][] };
}
/** 창 유리의 40% 넘게 가려지면 창 대신 방 안을 꾸민다 */
export const BLOCKED_BELOW = 0.4;
/** 트리를 놓을 바닥 자리: 꾸미기에서 고른 자리(picks.tree) → 식물이 없는 큰 자리 → 아무 빈자리 → 첫 자리 */
export function treeSlot(plants: PlantsData | null, li: number, picks: RoomState['picks'], garden: GardenEntry[], roomW = 0) {
  if (!plants) return null;
  const floor = levelSlots(plants, li).filter((x) => x.kind === 'floor');
  if (!floor.length) return null;
  const chosen = floor.find((x) => x.key === picks?.tree);
  if (chosen) return chosen;
  const used = new Set(placeGarden(plants, li, garden).map((g) => g.slot.key));
  // 방 가장자리에서 잘리지 않는 자리 먼저(가장 큰 트리 + 선물 폭 약 30px)
  const fitsIn = (x: { x: number }) => !roomW || (x.x >= 30 && x.x <= roomW - 30);
  const order = [...floor].sort((a, b) => Number(fitsIn(b)) - Number(fitsIn(a)) || Number(b.size === 'L') - Number(a.size === 'L'));
  return order.find((x) => !used.has(x.key)) ?? order[0];
}
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const ctx2d = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!;

export function createRenderer(la: LoadedArt) {
  const { art, img, plants } = la;
  /** 창 유리 + (뚫린 방이면) 시간대별 바깥 풍경 한 장 — 둘 다 방 그늘을 받지 않고 그 시간대 그림으로 바뀐다 */
  const winsOf = (L: ArtLevel, theme: ThemeKey, tod: Tod) => [
    ...L.win.map((w) => ({ x: w.x, y: w.y, src: (w.img[theme] ?? w.img.attic)[tod] })),
    ...(L.sky?.[theme]?.[tod] ? [{ x: 0, y: 0, src: L.sky[theme]![tod]! }] : []),
  ];
  /** 뚫린 방(벽이 없는 스타일)에선 벽에 거는 물건(액자·창 커튼)을 걸 데가 없다 */
  const WALL_ONLY = new Set<ItemId>(['deco', 'valance']);
  /** 심은 식물(트리가 선 자리의 식물은 시즌 동안 쉰다 — 저장은 그대로) */
  const gardenOf = (li: number, st: RoomState) => {
    if (!plants) return [];
    const g = parseGarden(st.picks), ts = st.tree && la.xmas ? treeSlot(plants, li, st.picks, g, art.levels[li].W) : null;
    return placeGarden(plants, li, ts ? g.filter((e) => e.s !== ts.key) : g);
  };
  /** 이 상태의 방을 그리는 데 필요한 그림을 받아 둔다(renderWorld 전에 부른다) */
  async function prepare(st: RoomState) {
    const { li } = pickLevel(art, st.books), L = art.levels[li];
    const theme = st.theme ?? autoTheme(st.books), tod = st.tod ?? autoTod();
    const pk = themePicks(theme, st.picks);
    const on = (id: ItemId) => itemOn(art, id, st.books.length, st.itemsOff) && !(art.themes[theme]?.open && WALL_ONLY.has(id));
    const paths = [L.bg[theme] ?? L.bg.attic, ...winsOf(L, theme, tod).map((w) => w.src),
      ...L.items.filter((it) => on(it.id) && (!it.var || it.var === pickedVar(art, it.id, pk))).map((it) => it.img),
      ...gardenOf(li, st).map((g) => g.plant.img), ...(L.over?.[theme] ? [L.over[theme]!] : []),
      ...(st.tree && la.xmas ? [la.xmas.stages[st.tree.stage].img] : [])];
    await la.need(paths);
  }
  const shade = makeShader(art.pal);
  const avCache = new Map<string, HTMLCanvasElement>();

  function renderWorld(st: RoomState): World {
    const n = st.books.length;
    const { li, placed, overflow } = pickLevel(art, st.books);
    const L = art.levels[li];
    const theme = st.theme ?? autoTheme(st.books), tod = st.tod ?? autoTod();
    const pk = themePicks(theme, st.picks);
    const on = (id: ItemId) => itemOn(art, id, n, st.itemsOff) && !(art.themes[theme]?.open && WALL_ONLY.has(id));
    const vOk = (it: { id: ItemId; var?: string }) => !it.var || it.var === pickedVar(art, it.id, pk);
    const back = canvas(L.W, L.H), x = ctx2d(back);
    x.drawImage(img(L.bg[theme] ?? L.bg.attic), 0, 0);
    // 책: 배경의 책장 뒷판 색(70,44,32) 픽셀에만 그린다 → 사다리·계단이 책 앞에 남는다
    const bg = x.getImageData(0, 0, L.W, L.H), bc = canvas(L.W, L.H), bx = ctx2d(bc);
    placed.forEach((p) => drawSpine(bx, p));
    const bd = bx.getImageData(0, 0, L.W, L.H).data, gd = bg.data;
    for (let i = 0; i < gd.length; i += 4)
      if (bd[i + 3] && gd[i] === 70 && gd[i + 1] === 44 && gd[i + 2] === 32) { gd[i] = bd[i]; gd[i + 1] = bd[i + 1]; gd[i + 2] = bd[i + 2]; }
    x.putImageData(bg, 0, 0);
    // 창밖 풍경은 책 처리 뒤에
    const winImgs = winsOf(L, theme, tod).map((w) => ({ w, im: img(w.src) }));
    winImgs.forEach(({ w, im }) => x.drawImage(im, w.x, w.y));
    // 스타일 장식(책장 선반·꼭대기·기둥): 책 위에 얹힌다
    if (L.over?.[theme]) x.drawImage(img(L.over[theme]!), 0, 0);
    // 자랑 책장
    const hits: Hit[] = placed.map((p) => ({ book: p.book, x: p.x, y: p.y, w: p.w, h: p.h }));
    const bl = bragList(st.books);
    let k = 0, bragSlots = 0;
    for (const [x0, yb, cnt] of L.brag) {
      bragSlots += cnt;
      for (let j = 0; j < cnt; j++, k++) {
        const cx = x0 + j * 19, cy = yb - 21, b = bl[k];
        if (b) { px(x, cx, cy, 16, 21, '#1b1626'); drawCover(x, cx + 1, cy + 1, 14, 19, b); hits.push({ book: b, brag: true, x: cx, y: cy, w: 16, h: 21 }); }
        else { x.strokeStyle = 'rgba(0,0,0,0.35)'; x.lineWidth = 1; x.strokeRect(cx + .5, cy + .5, 15, 20); hits.push({ empty: true, x: cx, y: cy, w: 16, h: 21 }); }
      }
    }
    // 아이템: 벽 물건은 배경에, 바닥 물건은 한 개씩 따로(캐릭터와 앞뒤를 매번 정한다)
    const wallItems = L.items.filter((it) => on(it.id) && vOk(it) && it.kind === 'wall');
    wallItems.forEach((it) => x.drawImage(img(it.img), it.x, it.y));
    // 식물 정원: 벽·책장 위·천장·난간 식물은 배경에, 바닥 식물은 바닥 물건처럼 따로
    const garden = gardenOf(li, st), backPlants = garden.filter((g) => g.layer === 'back');
    backPlants.forEach((g) => {
      if (g.slot.drop) { x.fillStyle = '#6e432a'; x.fillRect(g.slot.x, g.slot.y, 1, g.slot.drop + 1); }   // 길게 내린 행잉 끈
      x.drawImage(img(g.plant.img), g.x, g.y);
    });
    const lights = L.lights.filter((l) => on(l.id) && (!l.shape || l.shape === pickedVar(art, l.id, pk)?.[0]));
    // 크리스마스 트리는 밤에 작은 조명처럼 둘레를 밝힌다(창이 가려진 방도 반짝이게)
    const ts = st.tree && la.xmas ? treeSlot(plants, li, st.picks, parseGarden(st.picks), L.W) : null;
    if (st.tree && la.xmas && ts) {
      const th = la.xmas.stages[st.tree.stage].h;
      lights.push({ id: 'lamp', x: ts.x, y: Math.round(ts.y - th * 0.45), rx: Math.round(14 + th * 0.55), ry: Math.round(10 + th * 0.4) });
    }
    const floorItems = L.items.filter((it) => on(it.id) && vOk(it) && it.kind === 'floor');
    const floor: FloorPiece[] = floorItems.map((it) => {
      const im = img(it.img), c = canvas(im.width, im.height), cx = ctx2d(c);
      cx.drawImage(im, 0, 0);
      if (tod !== '낮') shade(cx, im.width, im.height, tod, lights, null, it.x, it.y);
      return { id: it.id, c, x: it.x, y: it.y, base: it.base, w: im.width };
    });
    const plantFloor = garden.filter((g) => g.layer === 'floor');
    for (const g of plantFloor) {
      const im = img(g.plant.img), c = canvas(im.width, im.height), cx = ctx2d(c);
      cx.drawImage(im, 0, 0);
      if (tod !== '낮') shade(cx, im.width, im.height, tod, lights, null, g.x, g.y);
      floor.push({ id: 'plant:' + g.plant.id, c, x: g.x, y: g.y, base: g.base, w: im.width });
    }
    // 크리스마스 트리: 바닥 자리 하나에 선다(오너먼트까지 한 장으로 그린 뒤 시간대 그늘)
    let tree: World['tree'] = null, treeBlock: [number, number, number, number] | null = null, treePoi: World['poi'][number] | null = null;
    if (st.tree && la.xmas && ts) {
      const tp = buildTree(la.xmas, img(la.xmas.stages[st.tree.stage].img), st.tree), x0 = ts.x - tp.ax, y0 = ts.y - tp.ay;
      const cx = ctx2d(tp.c);
      if (tod !== '낮') shade(cx, tp.c.width, tp.c.height, tod, lights, null, x0, y0);
      floor.push({ id: 'tree', c: tp.c, x: x0, y: y0, base: ts.y, w: tp.c.width });
      tree = { lights: tp.lights.map(([a, b]) => [a + x0, b + y0]), star: tp.star ? [tp.star[0] + x0, tp.star[1] + y0] : null };
      const sw = la.xmas.stages[st.tree.stage].w;
      hits.push({ tree: true, x: Math.round(ts.x - sw / 2), y: y0, w: sw, h: tp.ay + 2 });   // 맨 뒤에 넣어 책보다 먼저 눌린다
      treeBlock = [ts.x - tp.wide - 2, ts.y - 6, ts.x + tp.wide + 2, ts.y + 3];
      const right = ts.x > L.W / 2;
      treePoi = { kind: 'plant', x: Math.round(ts.x + (right ? -tp.wide - 14 : tp.wide + 14)), y: ts.y, face: right ? 'right' : 'left' };
    }
    // 창 유리 자리(앞에 걸린 물건·식물은 뺌): 방의 시간 그늘에서 빼고, 창밖 눈·썰매도 여기에만
    const wm = canvas(L.W, L.H), wx = ctx2d(wm);
    winImgs.forEach(({ w, im }) => wx.drawImage(im, w.x, w.y));
    wx.globalCompositeOperation = 'destination-out';
    wallItems.forEach((it) => wx.drawImage(img(it.img), it.x, it.y));
    backPlants.forEach((g) => wx.drawImage(img(g.plant.img), g.x, g.y));   // 창 앞에 걸린 식물도 시간대 그늘을 받는다
    const wmd = wx.getImageData(0, 0, L.W, L.H).data;
    // 창이 가려졌나: 앞에 선 바닥 물건·식물·트리까지 빼고 보이는 유리가 40% 미만이면 방 안을 꾸민다
    const sn = seasonNow(), day = kstDay();
    let blocked = false, bulbs: [number, number][] = [];
    if (sn && !art.themes[theme]?.open) {
      let total = 0;
      for (const { im } of winImgs) {
        const d = ctx2d(canvas(im.width, im.height));
        d.drawImage(im, 0, 0);
        const a = d.getImageData(0, 0, im.width, im.height).data;
        for (let i = 3; i < a.length; i += 4) if (a[i]) total++;
      }
      floor.forEach((f) => wx.drawImage(f.c, f.x, f.y));
      const vis = wx.getImageData(0, 0, L.W, L.H).data;
      let seen = 0;
      for (let i = 3; i < vis.length; i += 4) if (vis[i]) seen++;
      blocked = !total || seen / total < BLOCKED_BELOW;
      if (blocked) {
        // 가랜드: 가장 큰 창 위 천장 선(위에서부터 내려오다 창 아래 벽 색을 처음 만나는 줄)
        const big = L.win.map((w, i) => ({ w, im: winImgs[i].im })).sort((a, b) => b.im.width * b.im.height - a.im.width * a.im.height)[0];
        let gy = Math.round(L.H * 0.06);
        if (big) {
          const cx = Math.round(big.w.x + big.im.width / 2), ry = Math.min(L.H - 1, big.w.y + big.im.height + 8), at = (yy: number) => (yy * L.W + cx) * 4;
          const ref = [gd[at(ry)], gd[at(ry) + 1], gd[at(ry) + 2]];
          for (let yy = 1; yy < big.w.y; yy++) {
            const i = at(yy);
            if (Math.abs(gd[i] - ref[0]) + Math.abs(gd[i + 1] - ref[1]) + Math.abs(gd[i + 2] - ref[2]) < 110) { gy = yy + 1; break; }
          }
        }
        bulbs = drawGarland(x, gy, Math.round(L.W * 0.05), Math.round(L.W * 0.95));
        // 리스: 식물이 없는 평평한 벽 자리
        // (벽 물건 — 창가 쿠션·액자 등 — 과 겹치는 자리는 건너뛴다)
        const wi = ctx2d(canvas(L.W, L.H));
        wallItems.forEach((it) => wi.drawImage(img(it.img), it.x, it.y));
        const clear = (sx: number, sy: number) => { const a = wi.getImageData(sx - 7, sy - 15, 15, 15).data; for (let i = 3; i < a.length; i += 4) if (a[i]) return false; return true; };
        const wallSlot = plants ? levelSlots(plants, li).find((sl) => sl.kind === 'wall' && !garden.some((g) => g.slot.key === sl.key) && clear(sl.x, sl.y)) : null;
        if (wallSlot) drawWreath(x, wallSlot.x, wallSlot.y - 8);
      }
    }
    if (tod !== '낮') shade(x, L.W, L.H, tod, lights, wmd);
    const mask = new Uint8Array(L.W * L.H);
    for (let i = 0; i < mask.length; i++) mask[i] = wmd[i * 4 + 3] ? 1 : 0;
    const wins = L.win.map((w) => { const im = img((w.img[theme] ?? w.img.attic)[tod]); return { x: w.x, y: w.y, w: im.width, h: im.height }; });
    const glass: Glass = { mask, W: L.W, wins, moon: wins.length ? wins.reduce((b, w, i) => (w.w * w.h > wins[b].w * wins[b].h ? i : b), 0) : -1 };
    const season = { snow: !!sn, eve: day.endsWith('-12-24') || day.endsWith('-12-25') };
    // 납작한 러그(base 0)는 밟고 지나간다
    const blocks = floor.filter((f) => f.base > 0 && !f.id.startsWith('plant:')).map((f) => [f.x - 3, f.base - 7, f.x + f.w + 3, f.base + 3] as [number, number, number, number]);
    // 바닥 식물은 화분 폭만큼만 막는다(잎은 위로 퍼져 있어 지나갈 수 있다)
    const grounded = plantFloor.filter((g) => g.slot.kind !== 'top');   // 책 더미 위 작은 화분은 길을 막지 않는다
    for (const g of grounded) {
      const half = (g.plant.foot ?? g.plant.w / 3) / 2 + 2, cx = g.slot.x;
      blocks.push([cx - half, g.base - 6, cx + half, g.base + 3]);
    }
    if (treeBlock) blocks.push(treeBlock);
    const need: Record<string, ItemId> = { sofa: 'chair' };
    const poi = (L.walk?.poi ?? []).filter((q) => q.kind !== 'plant' && (!need[q.kind] || on(need[q.kind])));
    // 바닥 식물 옆에 서서 바라보기
    for (const g of grounded) {
      const half = (g.plant.foot ?? 20) / 2, right = g.slot.x > L.W / 2;
      poi.push({ kind: 'plant', x: Math.round(g.slot.x + (right ? -half - 14 : half + 14)), y: g.base, face: right ? 'right' : 'left' });
    }
    if (treePoi) poi.push(treePoi, treePoi);   // 트리는 두 번 넣어 더 자주 들여다본다
    const fx = on('pendant') ? L.fx?.pendant?.[pickedVar(art, 'pendant', pk) ?? 'a'] ?? null : null;
    return { li, level: L, theme, tod, back, floor, lights, blocks, poi, fx, hits, overflow, bragSlots, tree, glass, season, deco: { blocked, bulbs } };
  }

  /** 예전 정면 캐릭터 시트(공유 카드·움직임 끔일 때). acc = 시즌 소품(위에 여백을 두고 얹는다) */
  function avatar(w: World, hair: number, outfit: number, breath: 0 | 1, acc: AccKind | null = null) {
    const A = art.avatar, sx = (outfit * 2 + breath) * A.w, sy = hair * A.h, pad = acc ? ACC_PAD : 0;
    const fx = w.level.foot[0] - A.w / 2, fy = w.level.foot[1] - A.h - pad + 1;
    const key = [sx, sy, w.tod, fx, fy, w.lights.map((l) => l.id).join(), acc].join('|');
    let c = avCache.get(key);
    if (!c) {
      c = canvas(A.w, A.h + pad);
      const x = ctx2d(c);
      x.drawImage(img(A.img), sx, sy, A.w, A.h, 0, pad, A.w, A.h);
      if (acc) drawAcc(x, A.w, A.h + pad, acc, 'front');
      shade(x, A.w, A.h + pad, w.tod, w.lights, null, fx, fy, 1); // 얼굴이 회색으로 죽지 않게 최소 중간 밝기
      if (avCache.size > 64) avCache.clear();
      avCache.set(key, c);
    }
    return c;
  }
  const staticActors = (w: World, hair: number, outfit: number, breath: 0 | 1, acc: AccKind | null = null): ActorDraw[] =>
    [{ src: avatar(w, hair, outfit, breath, acc), x: w.level.foot[0], y: w.level.foot[1] }];
  /** 걸어 다니는 캐릭터 프레임 한 장(시간대 그늘 입힘, 위치는 8px 단위로 캐시). acc = 시즌 소품, dir = 프레임 방향 */
  function actorFrame(w: World, sheet: HTMLImageElement, fw: number, fh: number, frame: number, x: number, y: number,
    acc: AccKind | null = null, dir: 'front' | 'back' | 'side' = 'front') {
    const gx = Math.round(x / 8) * 8, gy = Math.round(y / 8) * 8, pad = acc ? ACC_PAD : 0;
    const key = [sheet.src, frame, w.tod, gx, gy, w.lights.map((l) => l.id + l.x).join(), acc].join('|');
    let c = avCache.get(key);
    if (!c) {
      c = canvas(fw, fh + pad);
      const cx = ctx2d(c);
      cx.drawImage(sheet, frame * fw, 0, fw, fh, 0, pad, fw, fh);
      if (acc) drawAcc(cx, fw, fh + pad, acc, dir);
      if (w.tod !== '낮') shade(cx, fw, fh + pad, w.tod, w.lights, null, gx - fw / 2, gy - fh - pad + 1, 1);
      if (avCache.size > 400) avCache.clear();
      avCache.set(key, c);
    }
    return c;
  }

  /** 화면 캔버스에 방 + (바닥 물건·캐릭터를 발 위치 순서로) s배로 그린다 */
  function composite(ctx: CanvasRenderingContext2D, w: World, s: number, actors: ActorDraw[], t = -1) {
    const L = w.level;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(w.back, 0, 0, L.W * s, L.H * s);
    drawFx(ctx, w, s, t);
    type D = { base: number; draw: () => void };
    const night = w.tod !== '낮';
    const list: D[] = w.floor.map((f) => ({ base: f.base, draw: () => {
      ctx.drawImage(f.c, f.x * s, f.y * s, f.c.width * s, f.c.height * s);
      if (f.id === 'tree' && w.tree) drawTreeLights(ctx, s, t, night, w.tree.lights, w.tree.star);
    } }));
    for (const a of actors) list.push({ base: a.base ?? a.y, draw: () => {
      const fw = a.src.width, fh = a.src.height, dx = (a.x - fw / 2) * s, dy = (a.y - fh + 1) * s;
      if (a.flip) { ctx.save(); ctx.translate(dx + fw * s, dy); ctx.scale(-1, 1); ctx.drawImage(a.src, 0, 0, fw * s, fh * s); ctx.restore(); }
      else ctx.drawImage(a.src, dx, dy, fw * s, fh * s);
    } });
    // 같은 높이면 물건 먼저(캐릭터가 앞)
    list.sort((p, q) => p.base - q.base).forEach((d) => d.draw());
  }
  /**
   * 샹들리에 효과. 저녁·밤·새벽에는 촛불·전구 둘레가 은은하게 빛나고(촛불은 살짝 일렁임),
   * 크리스탈은 2.4초마다 구슬 두 개가 반짝인다. t < 0 이면(동작 줄이기) 일렁임·반짝임 없이 빛만.
   */
  function drawFx(ctx: CanvasRenderingContext2D, w: World, s: number, t: number) {
    if (w.season.snow) windowFx(ctx, s, t >= 0 ? t : 0, w.glass, w.tod === '밤' && t >= 0, w.season.eve);
    if (w.deco.blocked) { drawFrost(ctx, s, w.glass); drawTreeLights(ctx, s, t, w.tod !== '낮', w.deco.bulbs, null); }
    if (t >= 0) ambient(ctx, w, s, t);
    if (!w.fx) return;
    const dot = (x: number, y: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(x * s, y * s, s, s); };
    if (w.tod !== '낮') {
      w.fx.glow.forEach(([x, y], i) => {
        const dim = t >= 0 && Math.floor(t * 3 + i * 1.7) % 5 === 0;      // 가끔 한 번씩 작아지는 일렁임
        const r = dim ? 3 : 4;
        for (let dy = -r; dy <= r; dy++)
          for (let dx = -r; dx <= r; dx++) {
            const d = Math.abs(dx) + Math.abs(dy);
            if (!d || d > r) continue;
            if (d === 1) dot(x + dx, y + dy, 'rgba(255,236,170,0.85)');
            else if (d === 2 && (x + y + dx + dy) % 2 === 0) dot(x + dx, y + dy, 'rgba(242,196,107,0.6)');
            else if (d === 3 && (x + y + dx + dy) % 2 === 0) dot(x + dx, y + dy, 'rgba(242,196,107,0.4)');
            else if (d === 4 && (x + dx) % 2 === 0 && (y + dy) % 2 === 0) dot(x + dx, y + dy, 'rgba(242,196,107,0.25)');
          }
        dot(x, y, '#fff6d8');
      });
    }
    const sp = w.fx.sparkle;
    if (t >= 0 && sp.length) {
      const slot = Math.floor(t / 2.4), ph = t - slot * 2.4;
      if (ph < 0.4) {
        const peak = ph >= 0.12 && ph <= 0.28, arm = peak ? 3 : 2;
        for (let k = 0; k < 3; k++) {
          const [x, y] = sp[(slot * 7919 + k * 104729) % sp.length];
          dot(x, y, '#ffffff');
          for (let a = 1; a <= arm; a++) {
            const c = a === arm ? 'rgba(255,255,255,0.6)' : '#ffffff';
            dot(x - a, y, c); dot(x + a, y, c); dot(x, y - a, c); dot(x, y + a, c);
          }
          if (peak) for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) dot(x + dx, y + dy, 'rgba(255,255,255,0.7)');
        }
      }
    }
  }
  /**
   * 스타일 분위기 입자(동작 줄이기면 없음): 설원=내리는 눈, 수족관=올라가는 물방울, 숲속=낮엔 떨어지는 잎·저녁엔 반딧불,
   * 다락방·서고=낮에 햇빛 속 먼지, 우주정거장=반짝이는 별빛. 1초에 8번 그리는 틀에 맞춰 느리게.
   */
  function ambient(ctx: CanvasRenderingContext2D, w: World, s: number, t: number) {
    const L = w.level, W = L.W, H = L.H, k = W / 384;
    const fr = (i: number, n: number) => { const v = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; return v - Math.floor(v); };
    const dot = (x: number, y: number, c: string, z = 1) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x) * s, Math.round(y) * s, z * s, z * s); };
    const night = w.tod !== '낮';
    if (w.theme === 'snow') {
      for (let i = 0; i < 34 * k; i++) {
        const sp = 8 + fr(i, 1) * 10, y = (fr(i, 2) * H + t * sp) % H, x = fr(i, 3) * W + Math.sin(t * .8 + i) * 4;
        dot(x, y, i % 3 ? '#f6f2e8' : '#c4e8f8', i % 5 ? 1 : 2);
      }
    } else if (w.theme === 'aqua') {
      for (let i = 0; i < 16 * k; i++) {
        const sp = 6 + fr(i, 1) * 8, y = H - ((fr(i, 2) * H + t * sp) % H), x = fr(i, 3) * W + Math.sin(t * 1.3 + i) * 2;
        dot(x, y, 'rgba(196,232,248,0.85)'); dot(x + 1, y, 'rgba(196,232,248,0.6)'); dot(x, y - 1, 'rgba(255,255,255,0.9)');
      }
    } else if (w.theme === 'forest') {
      if (night) for (let i = 0; i < 14 * k; i++) {
        const x = fr(i, 1) * W + Math.sin(t * .5 + i) * 10, y = H * .35 + fr(i, 2) * H * .55 + Math.cos(t * .4 + i * 2) * 6;
        const on = Math.sin(t * 2 + i * 1.7) > -0.2;
        if (on) { dot(x, y, '#ffec78'); dot(x - 1, y, 'rgba(255,236,120,0.35)'); dot(x + 1, y, 'rgba(255,236,120,0.35)'); dot(x, y - 1, 'rgba(255,236,120,0.35)'); dot(x, y + 1, 'rgba(255,236,120,0.35)'); }
      } else for (let i = 0; i < 7 * k; i++) {
        const sp = 5 + fr(i, 1) * 5, y = (fr(i, 2) * H + t * sp) % H, x = fr(i, 3) * W + Math.sin(t * .9 + i) * 8;
        dot(x, y, i % 2 ? '#5a9e5a' : '#9cc864'); dot(x + (Math.sin(t + i) > 0 ? 1 : -1), y + 1, '#3a6e44');
      }
    } else if ((w.theme === 'attic' || w.theme === 'study') && !night) {
      for (let i = 0; i < 10 * k; i++) {
        const x = W * .25 + fr(i, 1) * W * .5 + Math.sin(t * .3 + i) * 6, y = H * .2 + fr(i, 2) * H * .5 + Math.cos(t * .25 + i) * 5;
        if (Math.sin(t * .7 + i * 3) > 0) dot(x, y, 'rgba(255,240,200,0.55)');
      }
    } else if (w.theme === 'space') {
      for (let i = 0; i < 6 * k; i++) {
        const ph = (t * .6 + fr(i, 1) * 5) % 5;
        if (ph < .6) { const x = fr(i, 2) * W, y = fr(i, 3) * H * .6; dot(x, y, '#c4e8f8'); if (ph > .2 && ph < .4) { dot(x - 1, y, 'rgba(196,232,248,0.6)'); dot(x + 1, y, 'rgba(196,232,248,0.6)'); dot(x, y - 1, 'rgba(196,232,248,0.6)'); dot(x, y + 1, 'rgba(196,232,248,0.6)'); } }
      }
    }
  }
  /**
   * 목표 크기(기기 픽셀)에 맞춰 그리기. 픽셀 그림을 1.5배·2.3배처럼 어중간한 배율로 늘리면
   * 1px 선이 어떤 곳은 1칸, 어떤 곳은 2칸이 되어 스탠드 봉·소파 윤곽이 깨져 보인다.
   * → 배율이 정수에 가까우면 그대로, 아니면 한 단계 큰 정수 배로 그린 뒤 부드럽게 줄인다(모든 선이 같은 굵기)
   */
  let off: HTMLCanvasElement | null = null;
  function compositeFit(ctx: CanvasRenderingContext2D, w: World, tw: number, th: number, actors: ActorDraw[], t = -1) {
    const L = w.level, sc = tw / L.W, k = Math.round(sc);
    if (k >= 1 && Math.abs(sc - k) < 0.08) { composite(ctx, w, sc, actors, t); return; }
    const K = Math.ceil(sc);
    off ??= document.createElement('canvas');
    if (off.width !== L.W * K || off.height !== L.H * K) { off.width = L.W * K; off.height = L.H * K; }
    const o = off.getContext('2d')!;
    o.clearRect(0, 0, off.width, off.height);
    composite(o, w, K, actors, t);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(off, 0, 0, tw, th);
    ctx.imageSmoothingEnabled = false;
  }
  return { art, plants, prepare, renderWorld, composite, compositeFit, staticActors, actorFrame };
}
