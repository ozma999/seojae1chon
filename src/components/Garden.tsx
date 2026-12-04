'use client';
import { useEffect, useMemo, useState } from 'react';
import { RoomCanvas, type Renderer } from './RoomCanvas';
import { useLibrary } from './LibraryProvider';
import type { World } from '@/lib/room/render';
import type { RoomState } from '@/lib/room/types';
import { pickedTheme } from '@/lib/room/logic';
import {
  canPlant, fits, hiddenEntries, levelSlots, nextPlant, parseGarden, placeGarden, serializeGarden, unlockedCount,
  type GardenEntry, type PlantCat, type PlantDef, type PlantDraw, type PlantsData, type Slot,
} from '@/lib/room/garden';

type Mode = { kind: 'idle' } | { kind: 'plant'; p: PlantDef } | { kind: 'sel'; e: GardenEntry } | { kind: 'move'; e: GardenEntry };
const same = (a: GardenEntry, b: GardenEntry) => a.s === b.s && a.p === b.p;
/** 받침에 맞춰 을/를 */
const eul = (w: string) => { const c = w.charCodeAt(w.length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '을' : '를'; };

/**
 * 식물 정원: 식물마다 '이 책 수부터' 기준이 있고, 넘으면 방의 빈자리에 몇 개든 심는다.
 *  · 심기: 아래에서 식물을 고르면 방 그림(화면 위에 붙어 있음)에 심을 자리(+)가 뜬다 → 누르면 끝
 *  · 옮기기·치우기: 방 그림에서 식물을 바로 누른다 → 테두리 + 아래 막대에서 고른다
 *  평소엔 방 그림 위에 아무 표시도 없다(선택지가 그림을 가리지 않게).
 */
export function Garden({ r }: { r: Renderer }) {
  const { profile, entries, roomBooks, updateProfile, say } = useLibrary();
  const data = r.plants;
  const [world, setWorld] = useState<World | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: 'idle' });
  const [cat, setCat] = useState<PlantCat>('S');
  const state: RoomState | null = useMemo(() => profile && {
    books: roomBooks, itemsOff: profile.itemsOff, hair: profile.hair, outfit: profile.outfit, theme: pickedTheme(profile.picks), tod: '낮', picks: profile.picks,
  }, [profile, roomBooks]);
  // 다른 곳을 누르면(탭 바꾸기 등) 고르던 것을 정리
  useEffect(() => { queueMicrotask(() => setMode((m) => (m.kind === 'sel' ? { kind: 'idle' } : m))); }, [cat]);
  if (!profile || !state) return null;
  if (!data) return <p className="muted small">식물 그림을 불러오지 못했어요.</p>;

  const n = entries.length, g = parseGarden(profile.picks);
  const li = world?.li ?? 0, L = world?.level, slots = levelSlots(data, li);
  const defOf = (id: string) => data.plants.find((p) => p.id === id);
  const shown = placeGarden(data, li, g);
  const entryOf = (d: PlantDraw) => g.find((e) => e.s === d.slot.key && e.p === d.plant.id)!;
  const taken = new Set(shown.map((d) => d.slot.key));
  const hidden = world ? hiddenEntries(data, li, g) : [];
  const unlocked = unlockedCount(data, n), next = nextPlant(data, n);
  const save = (next: GardenEntry[], msg: string) =>
    updateProfile({ picks: { ...profile.picks, garden: serializeGarden(next) } }).then(() => { say(msg); setMode({ kind: 'idle' }); }, (e: Error) => say(e.message));

  const moving = mode.kind === 'move' ? defOf(mode.e.p) ?? null : null;
  const target = mode.kind === 'plant' ? mode.p : moving;
  const marks = target ? slots.filter((s) => fits(target, s) && !taken.has(s.key)) : [];
  const selDraw = mode.kind === 'sel' ? shown.find((d) => same(entryOf(d), mode.e)) : mode.kind === 'move' ? shown.find((d) => same(entryOf(d), mode.e)) : undefined;
  const selDef = mode.kind === 'sel' || mode.kind === 'move' ? defOf(mode.e.p) : undefined;

  const tapSlot = (s: Slot) => {
    if (mode.kind === 'plant') save([...g, { p: mode.p.id, s: s.key }], `『${mode.p.name}』${eul(mode.p.name)} 심었어요`);
    else if (mode.kind === 'move') save(g.map((e) => (same(e, mode.e) ? { ...e, s: s.key } : e)), `『${selDef?.name ?? '식물'}』 자리를 옮겼어요`);
  };
  /** 방 그림을 눌렀을 때: 그 자리에 있는 식물 중 가장 작은 것(큰 나무보다 앞의 화분이 먼저) */
  const tapRoom = (ev: React.MouseEvent<HTMLDivElement>) => {
    if (!L || mode.kind === 'plant' || mode.kind === 'move') return;
    const rc = ev.currentTarget.getBoundingClientRect(), X = ((ev.clientX - rc.left) / rc.width) * L.W, Y = ((ev.clientY - rc.top) / rc.height) * L.H;
    const hit = shown.filter((d) => X >= d.x && X < d.x + d.plant.w && Y >= d.y && Y < d.y + d.plant.h)
      .sort((a, b) => a.plant.w * a.plant.h - b.plant.w * b.plant.h)[0];
    setMode(hit ? { kind: 'sel', e: entryOf(hit) } : { kind: 'idle' });
  };
  const remove = (e: GardenEntry) => { const d = defOf(e.p); save(g.filter((x) => !same(x, e)), `『${d?.name ?? '식물'}』${eul(d?.name ?? '식물')} 치웠어요`); };
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;

  return (
    <section className="garden" id="garden">
      <h2 className="shelfh">식물 정원</h2>
      <p className="gsum">심을 수 있는 식물 <b>{unlocked}</b>/{data.plants.length}종
        {next && <span className="muted small"> · 다음 『{next.name}』까지 {(next.unlock - n).toLocaleString()}권</span>}</p>
      <div className="gstick">
        <div className="gardenroom">
          <RoomCanvas state={state} onWorld={(w) => setWorld(w)} />
          {L && <div className="gtap" onClick={tapRoom} aria-hidden />}
          {L && selDraw && (
            <div className="gsel" style={{ left: pct(selDraw.x, L.W), top: pct(selDraw.y, L.H), width: pct(selDraw.plant.w, L.W), height: pct(selDraw.plant.h, L.H) }} />
          )}
          {L && marks.map((s) => {
            const y = s.kind === 'hang' ? s.y + (s.drop ?? 0) + 8 : s.kind === 'sym' && target?.slot === 'symTop' ? (s.top ?? 0) + 30 : s.y - 6;
            return (
              <button key={s.key} className={`gmark free ${s.kind}`} style={{ left: `clamp(16px, ${pct(s.x, L.W)}, calc(100% - 16px))`, top: `clamp(16px, ${pct(y, L.H)}, calc(100% - 16px))` }}
                aria-label={mode.kind === 'move' ? '여기로 옮기기' : '여기에 심기'} onClick={() => tapSlot(s)}>+</button>
            );
          })}
        </div>
        <div className="gbar" aria-live="polite">
          {mode.kind === 'idle' && <span className="muted small">{shown.length ? '방에 심은 식물을 누르면 옮기거나 치울 수 있어요.' : '아래에서 식물을 고르면 심을 자리(+)가 떠요.'}</span>}
          {target && <>
            <span className="gtitle">『{target.name}』 {mode.kind === 'move' ? '옮길' : '심을'} 자리(+)를 눌러요{marks.length === 0 ? ' — 빈자리가 없어요' : ''}</span>
            <button className="chip" onClick={() => setMode(mode.kind === 'move' ? { kind: 'sel', e: mode.e } : { kind: 'idle' })}>취소</button></>}
          {mode.kind === 'sel' && selDef && <>
            <span className="gtitle">『{selDef.name}』</span>
            <button className="chip" onClick={() => setMode({ kind: 'move', e: mode.e })}>옮기기</button>
            <button className="chip" onClick={() => remove(mode.e)}>치우기</button>
            <button className="chip" onClick={() => setMode({ kind: 'idle' })}>닫기</button></>}
        </div>
      </div>
      {hidden.length > 0 && (
        <div className="ghidden">
          <p className="small"><b>이 방엔 자리가 없는 식물 {hidden.length}개</b> <span className="muted">· 방이 넓어지면 다시 보여요.</span></p>
          <ul>
            {hidden.map((e) => {
              const d = defOf(e.p), room = !!d && slots.some((sl) => fits(d, sl) && !taken.has(sl.key));
              return (
                <li key={e.p + e.s}>
                  <span>{d?.name ?? '알 수 없는 식물'}</span>
                  {room && <button className="chip" onClick={() => setMode({ kind: 'move', e })}>빈자리로 옮기기</button>}
                  <button className="chip" onClick={() => remove(e)}>치우기</button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <div className="tabs3 gtabs" role="tablist">
        {data.cats.map((c) => <button key={c.id} role="tab" aria-selected={cat === c.id} onClick={() => setCat(c.id)}>{c.name}</button>)}
      </div>
      <PlantGrid data={data} cat={cat} books={n} g={g} li={li} sel={mode.kind === 'plant' ? mode.p.id : null}
        onPick={(p) => setMode((m) => (m.kind === 'plant' && m.p.id === p.id ? { kind: 'idle' } : { kind: 'plant', p }))} />
    </section>
  );
}

/** 미리보기 배율: 작은 식물은 정수 배로 키우고(또렷하게), 큰 식물은 칸에 맞게 줄인다 */
const thumbK = (p: PlantDef) => { const k = Math.min(72 / p.h, 96 / p.w); return k >= 1 ? Math.min(4, Math.floor(k)) : k; };

function PlantGrid({ data, cat, books, g, li, sel, onPick }: {
  data: PlantsData; cat: PlantCat; books: number; g: GardenEntry[]; li: number; sel: string | null; onPick: (p: PlantDef) => void;
}) {
  return (
    <ul className="pgrid">
      {data.plants.filter((p) => p.cat === cat).map((p) => {
        const c = canPlant(data, p, books, g, li), locked = books < p.unlock;
        return (
          <li key={p.id}>
            <button className={`pcard${locked ? ' locked' : ''}`} aria-pressed={sel === p.id} disabled={!c.ok} onClick={() => onPick(p)}>
              {/* eslint-disable-next-line @next/next/no-img-element -- 픽셀 식물 미리보기 */}
              <img className="pix" src={`/art/${p.img}`} alt="" width={p.w * thumbK(p)} height={p.h * thumbK(p)} />
              <b>{p.name}</b>
              <small>{c.ok ? (sel === p.id ? '자리를 골라요' : '심기') : c.why}</small>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
