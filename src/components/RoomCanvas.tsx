'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createRenderer, loadArt, type ActorDraw, type Hit, type World } from '@/lib/room/render';
import type { RoomState } from '@/lib/room/types';
import { Sim, frameOf } from '@/lib/room/actors';
import { accOf, type AccKind } from '@/lib/room/season';

let artPromise: ReturnType<typeof loadArt> | null = null;
let rendererP: Promise<ReturnType<typeof createRenderer>> | null = null;
/** 한 번 만든 렌더러는 화면을 옮겨도 그대로(두 번째부터는 기다리지 않는다) */
let rendererNow: ReturnType<typeof createRenderer> | null = null;
export const getRenderer = () => (rendererP ??= (async () => (rendererNow = createRenderer(await (artPromise ??= loadArt()))))());
export type Renderer = Awaited<ReturnType<typeof getRenderer>>;

/** 그린 방은 상태가 같으면 다시 쓴다(서재 ↔ 책장 ↔ 꾸미기를 오갈 때 바로 보인다) */
const worldMemo = new Map<string, World>();
function stateKey(st: RoomState) {
  let h = 0;
  for (const b of st.books) { const s = b.id + (b.bragAt ?? '') + b.look.c1 + b.genre; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; }
  return [st.books.length, h, st.itemsOff.join(), st.hair, st.outfit, st.theme, st.tod, JSON.stringify(st.picks ?? {}), st.tree ? `${st.tree.stage}:${st.tree.kinds.length}:${st.tree.gifts}:${st.tree.kinds.join('')}` : ''].join('|');
}
/** 방 그림 미리 보기: 지난번에 그린 방을 기기에 작게 두고, 앱을 다시 열면 그림이 준비되는 동안 먼저 보여 준다 */
const SNAP = (k: string) => `seojae-snap-${k}`;

// ---- 걸어 다니는 캐릭터 시트(조합마다 한 장, 필요한 것만 불러온다) ----
interface ActorIndex { w: number; h: number; frames: Record<string, [number, number]>; sheets: string[][] }
let actorIndex: Promise<ActorIndex> | null = null;
const sheetCache = new Map<string, Promise<HTMLImageElement>>();
function loadSheet(path: string) {
  let p = sheetCache.get(path);
  if (!p) {
    p = new Promise((ok, bad) => { const im = new Image(); im.onload = () => ok(im); im.onerror = bad; im.src = `/art/${path}`; });
    sheetCache.set(path, p);
  }
  return p;
}

/** acc = 시즌 소품(산타 모자 등). 시즌 밖이면 accOf가 null을 준다 */
export interface CastMember { id: string; hair: number; outfit: number; acc?: AccKind | null }
// 방을 다시 그려도(책 추가·설정 변경) 캐릭터가 처음 자리로 돌아가지 않게, 레벨별 마지막 위치를 기억한다
const lastPos = new Map<string, { x: number; y: number }>();

/**
 * 방 그림. 캐릭터는 처음 몇 초 가만히 있다가 방 안을 돌아다닌다(소파에 앉기, 창문·화분·책장 바라보기).
 * cast가 두 명이면(일촌 방문) 가끔 서로 다가가 말풍선을 주고받는다. '동작 줄이기'를 켠 기기는 가만히 서 있다.
 */
export function RoomCanvas({ state, onWorld, onPick, cast, lines, overlay, snapshot }: {
  state: RoomState;
  /** 미리 보기 저장 이름(예: 'me'). 주면 앱을 다시 열 때 지난번 방 그림을 먼저 보여 준다 */
  snapshot?: string;
  /** 방 그림 위에 얹는 버튼 등(예: 캐롤) */
  overlay?: React.ReactNode;
  onWorld?: (w: World, r: Renderer) => void;
  onPick?: (h: Hit) => void;
  cast?: CastMember[];
  /** 말풍선 문장 두 개(말 걸기, 대답)를 돌려주는 함수 */
  lines?: () => string[];
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [r, setR] = useState<Renderer | null>(rendererNow);
  const [err, setErr] = useState<string | null>(null);
  const [bubbles, setBubbles] = useState<{ id: string; text: string; x: number; y: number; tail: number }[]>([]);
  useEffect(() => { if (!r) getRenderer().then(setR, (e) => setErr(String(e))); }, [r]);
  // 필요한 그림을 받은 뒤 방을 그린다(상태가 바뀌는 동안 늦게 온 결과는 버린다). 같은 상태로 그린 적 있으면 바로
  const key = stateKey(state);
  const [drawn, setWorld] = useState<World | null>(null);
  const world = (r && worldMemo.get(key)) || drawn;
  useEffect(() => {
    if (!r || worldMemo.has(key)) return;
    let alive = true;
    r.prepare(state).then(() => {
      if (!alive) return;
      const w = r.renderWorld(state);
      worldMemo.set(key, w);
      if (worldMemo.size > 8) worldMemo.delete(worldMemo.keys().next().value!);
      setWorld(w);
    }, (e) => alive && setErr(String(e)));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r, key]);
  // 미리 보기: 처음 그리기 전엔 지난번 그림, 그린 뒤 잠시 있다가 지금 그림을 작게 저장
  const [snap] = useState<string | null>(() => { try { return snapshot && !worldMemo.get(key) ? localStorage.getItem(SNAP(snapshot)) : null; } catch { return null; } });
  useEffect(() => {
    if (!snapshot || !world || !ref.current) return;
    const t = setTimeout(() => {
      const cv = ref.current;
      if (!cv || !cv.width) return;
      const w = Math.min(cv.width, 480), h = Math.round(cv.height * (w / cv.width)), s = document.createElement('canvas');
      s.width = w; s.height = h;
      s.getContext('2d')!.drawImage(cv, 0, 0, w, h);
      try { localStorage.setItem(SNAP(snapshot), s.toDataURL('image/webp', 0.82)); } catch { /* 공간 부족이면 생략 */ }
    }, 1500);
    return () => clearTimeout(t);
  }, [snapshot, world]);
  useEffect(() => {
    if (r && world) onWorld?.(world, r);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r, world]);
  const myAcc = accOf(state.picks);
  const members = useMemo<CastMember[]>(() => cast ?? [{ id: 'me', hair: state.hair, outfit: state.outfit, acc: myAcc }], [cast, state.hair, state.outfit, myAcc]);
  const castKey = members.map((m) => `${m.id}:${m.hair}:${m.outfit}:${m.acc ?? ''}`).join(',');
  const linesRef = useRef(lines);
  useEffect(() => { linesRef.current = lines; }, [lines]);

  useEffect(() => {
    if (!r || !world || !ref.current) return;
    const cv = ref.current, L = world.level;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let alive = true, raf = 0, last = 0, breath: 0 | 1 = 0;
    let sim: Sim | null = null;
    let simKeys: string[] = [];
    let sheets: HTMLImageElement[] = [];
    let idx: ActorIndex | null = null;

    const size = () => {
      const cssW = cv.parentElement!.clientWidth, dpr = window.devicePixelRatio || 1;
      const cssH = Math.round(L.H * (cssW / L.W));
      cv.style.width = cssW + 'px'; cv.style.height = cssH + 'px';
      const iw = Math.round(cssW * dpr), ih = Math.round(cssH * dpr);
      if (cv.width !== iw) cv.width = iw;
      if (cv.height !== ih) cv.height = ih;
      return { iw, ih, cssW };
    };
    const actors = (): ActorDraw[] => {
      if (!sim || !idx) return members.map((m) => r.staticActors(world, m.hair, m.outfit, breath, m.acc ?? null)[0]).slice(0, 1);
      return sim.actors.map((a, i) => {
        const f = frameOf(a, sim!.now, !!sim!.bubble(a));
        const [start] = idx!.frames[f.name];
        const dir = f.name.startsWith('back') ? 'back' : f.name.startsWith('side') ? 'side' : 'front';
        return { src: r.actorFrame(world, sheets[i], idx!.w, idx!.h, start + f.k, a.x, a.y, members[i].acc ?? null, dir), x: Math.round(a.x), y: Math.round(a.y), flip: a.flip };
      });
    };
    const paint = () => {
      const { iw, ih, cssW } = size();
      const ctx = cv.getContext('2d')!;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, iw, ih);
      r.compositeFit(ctx, world, iw, ih, actors(), reduce ? -1 : sim ? sim.now : performance.now() / 1000);
      if (sim) {
        const k = cssW / L.W;
        // 말풍선은 화면 밖으로 나가지 않게 가운데 쪽으로 당기고, 꼬리만 말하는 사람 위에 둔다
        const half = Math.min(80, cssW * 0.24);
        const bs = sim.actors.map((a) => {
          const x = a.x * k, cx = Math.max(half + 4, Math.min(cssW - half - 4, x));
          return { id: a.id, text: sim!.bubble(a), x: cx, y: (a.y - 50) * k, tail: x - cx };
        }).filter((b) => b.text) as { id: string; text: string; x: number; y: number; tail: number }[];
        setBubbles((prev) => (prev.length === bs.length && prev.every((p, i) => p.text === bs[i].text && Math.abs(p.x - bs[i].x) < 1) ? prev : bs));
      }
    };
    const tick = (t: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(tick);
      if (document.hidden) { last = t; return; }
      const dt = last ? Math.min(0.25, (t - last) / 1000) : 0;
      if (dt < 0.12 && last) return;                       // 1초에 8번 정도만 다시 그린다(픽셀 느낌·배터리)
      last = t;
      sim?.step(dt);
      paint();
    };

    paint();
    if (reduce) {
      const id = window.setInterval(() => { breath = breath ? 0 : 1; paint(); }, 650);
      window.addEventListener('resize', paint);
      return () => { clearInterval(id); window.removeEventListener('resize', paint); };
    }
    (async () => {
      try {
        idx = await (actorIndex ??= fetch('/art/actor.json').then((x) => x.json()));
        sheets = await Promise.all(members.map((m) => loadSheet(idx!.sheets[m.hair]?.[m.outfit] ?? idx!.sheets[0][0])));
        if (!alive || !L.walk) return;
        const floor = { W: L.W, H: L.H, poly: L.walk.poly, blocks: world.blocks, poi: world.poi };
        const key = (m: CastMember) => `${m.id}:${world.li}:${L.W}`;
        const remembered = members.every((m) => lastPos.has(key(m)));
        // 크리스마스 트리가 방 가운데에 서 있으면 시작 자리를 옆으로 비켜 트리를 가리지 않는다
        const side = world.tree && Math.abs(L.foot[0] - L.W / 2) < world.tree.half + 8 ? world.tree.half + 16 - (L.foot[0] - L.W / 2) : 0;
        const starts = members.map((m, i) => lastPos.get(key(m)) ? { id: m.id, ...lastPos.get(key(m))! } : { id: m.id, x: L.foot[0] + side + (i ? 30 : 0), y: L.foot[1] + (i ? 6 : 0) });
        sim = new Sim(floor, starts, { lines: () => linesRef.current?.() ?? [], startIdle: remembered ? 1 : 5 });
        simKeys = members.map(key);
        raf = requestAnimationFrame(tick);
      } catch { /* 시트를 못 불러오면 예전처럼 가만히 서 있는다 */ }
    })();
    window.addEventListener('resize', paint);
    return () => {
      alive = false; cancelAnimationFrame(raf); window.removeEventListener('resize', paint); setBubbles([]);
      sim?.actors.forEach((a, i) => { const p = a.stand ?? [a.x, a.y]; if (simKeys[i]) lastPos.set(simKeys[i], { x: p[0], y: p[1] }); });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r, world, castKey]);

  const click = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!world || !onPick) return;
    const rect = e.currentTarget.getBoundingClientRect(), s = rect.width / world.level.W;
    const X = (e.clientX - rect.left) / s, Y = (e.clientY - rect.top) / s;
    for (let i = world.hits.length - 1; i >= 0; i--) {
      const h = world.hits[i];
      if (X >= h.x - 1 && X < h.x + h.w + 1 && Y >= h.y && Y < h.y + h.h) return onPick(h);
    }
  };
  if (err) return <p className="err">방 그림을 불러오지 못했어요. {err}</p>;
  return (
    <div className="roomwrap">
      {/* 그림이 준비되기 전엔 빈 캔버스(기본 300×150)가 자리를 차지하지 않게 숨긴다 */}
      <canvas ref={ref} onClick={click} className="room" style={world ? undefined : { display: 'none' }} aria-label="픽셀 서재. 책등을 누르면 책 정보가 열려요" />
      {world && overlay}
      {bubbles.map((b) => <div key={b.id} className="bubble" style={{ left: b.x, top: b.y, ['--tail' as string]: `${b.tail}px` }}>{b.text}</div>)}
      {!world && snap && (
        // eslint-disable-next-line @next/next/no-img-element -- 이 기기에 둔 지난번 방 그림(data URL)
        <img className="roomsnap" src={snap} alt="" />
      )}
      {!world && !snap && <div className="roomloading" aria-label="서재를 그리는 중"><span className="roomshimmer" /></div>}
    </div>
  );
}
