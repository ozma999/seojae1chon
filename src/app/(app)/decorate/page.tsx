'use client';
import { useEffect, useRef, useState } from 'react';
import { useLibrary } from '@/components/LibraryProvider';
import { getRenderer, type Renderer } from '@/components/RoomCanvas';
import { Garden } from '@/components/Garden';
import { HAIR_TH, OUTFIT_TH, THEME_KEYS, pickLevel, pickedTheme, pickedVar, themePicks } from '@/lib/room/logic';
import { treeSlot } from '@/lib/room/render';
import { levelSlots, parseGarden, placeGarden } from '@/lib/room/garden';
import { ACCS, seasonNow, type AccKind } from '@/lib/room/season';
import { ACC_PAD, drawAcc } from '@/lib/room/xmas';
import type { ItemId } from '@/lib/room/types';
import { Splash } from '@/components/Splash';

/** 꾸미기: 식물 정원 → 방 스타일 → 서재 아이템 → 머리 → 옷 → 서재 이름 */
export default function DecoratePage() {
  const { profile, entries, updateProfile, say } = useLibrary();
  const [r, setR] = useState<Renderer | null>(null);
  const [draft, setName] = useState<string | null>(null);
  useEffect(() => { getRenderer().then(setR); }, []);
  if (!profile || !r) return <Splash label="꾸미기를 여는 중" />;
  const n = entries.length, A = r.art.avatar, name = draft ?? profile.roomName;
  const save = (p: Parameters<typeof updateProfile>[0]) => updateProfile(p).catch((e: Error) => say(e.message));
  const toggle = (id: ItemId, on: boolean) =>
    save({ itemsOff: on ? profile.itemsOff.filter((x) => x !== id) : [...profile.itemsOff, id] });
  return (
    <div className="pad">
      <h1 className="h">꾸미기</h1>
      {seasonNow() && <XmasDeco r={r} />}
      <Garden r={r} />
      <h2 className="sub" id="style">방 스타일</h2>
      <div className="styles" role="group" aria-label="방 스타일">
        {[null, ...THEME_KEYS].map((k) => {
          const cur = pickedTheme(profile.picks), th = k ? r.art.themes[k] : null;
          return (
            <button key={k ?? 'auto'} className="style" aria-pressed={cur === k} onClick={() => save({ picks: { ...profile.picks, theme: k ?? '' } })}>
              {/* eslint-disable-next-line @next/next/no-img-element -- 작은 픽셀 미리보기 */}
              {k ? <img className="pix" src={`/art/${r.art.levels[1].bg[k]}`} alt="" /> : <span className="autoth">자동</span>}
              <small>{th ? <>{th.name}<span className="styled">{th.open ? '벽 없이 탁 트인' : `창밖 ${th.scene}`}</span></> : '자랑 책장 따라'}</small>
            </button>
          );
        })}
      </div>
      <h2 className="sub">서재 아이템</h2>
      <ul className="items">
        {r.art.itemdefs.map((d) => {
          const u = n >= d.th, on = u && !profile.itemsOff.includes(d.id);
          return (
            <li key={d.id} className={u ? '' : 'locked'}>
              <div className="itemrow">
                <span><b>{d.name}</b><small>{u ? `책 ${d.th.toLocaleString()}권 달성` : `책 ${d.th.toLocaleString()}권이면 생겨요`}</small></span>
                <input type="checkbox" className="sw" checked={on} disabled={!u} onChange={(e) => toggle(d.id, e.target.checked)} aria-label={`${d.name} 켜기`} />
              </div>
              {u && d.vars && <VarPicker r={r} id={d.id} picks={profile.picks} onPick={(k) => save({ picks: { ...profile.picks, [d.id]: k }, itemsOff: profile.itemsOff.filter((x) => x !== d.id) })} />}
            </li>
          );
        })}
      </ul>
      <h2 className="sub">머리</h2>
      <div className="chars">
        {A.hairs.map((h, i) => (
          <AvatarBtn key={h} r={r} hair={i} outfit={profile.outfit} label={n >= HAIR_TH[i] ? h.replace(' (v7)', '') : `${HAIR_TH[i]}권`}
            on={profile.hair === i} locked={n < HAIR_TH[i]} onClick={() => save({ hair: i })} />
        ))}
      </div>
      <h2 className="sub">옷</h2>
      <div className="chars">
        {A.outfits.map((o, i) => (
          <AvatarBtn key={o} r={r} hair={profile.hair} outfit={i} label={n >= OUTFIT_TH[i] ? o : `${OUTFIT_TH[i]}권`}
            on={profile.outfit === i} locked={n < OUTFIT_TH[i]} onClick={() => save({ outfit: i })} />
        ))}
      </div>
      <h2 className="sub">서재 이름</h2>
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (name.trim()) save({ roomName: name.trim().slice(0, 20) }).then(() => say('서재 이름을 바꿨어요')); }}>
        <input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} aria-label="서재 이름" />
        <button className="btn primary">저장</button>
      </form>
    </div>
  );
}

/** 모양 3가지(그림) + 색 칩. 큰 서재(Lv.3) 그림을 미리보기로 쓴다 */
function VarPicker({ r, id, picks, onPick }: { r: Renderer; id: ItemId; picks?: Record<string, string | number>; onPick: (key: string) => void }) {
  const vars = r.art.itemdefs.find((d) => d.id === id)!.vars!;
  const cur = pickedVar(r.art, id, themePicks(pickedTheme(picks), picks))!, shape = cur[0], color = cur.slice(1);
  const shapes = [...new Set(vars.map((v) => v.key[0]))];
  const colors = [...new Set(vars.map((v) => v.key.slice(1)))].filter(Boolean);
  const L = r.art.levels[2];
  const layer = (k: string) => L.items.filter((it) => it.id === id && it.var === k).sort((a, b) => b.base - a.base)[0];
  const nameOf = (k: string) => vars.find((v) => v.key === k)?.name.split(' · ') ?? [];
  const SW: Record<string, string> = { 파랑: '#3e6eb4', 빨강: '#cc4a3c', 초록: '#5a9e5a', 청록: '#3ea29a', 노랑: '#e8b84a', 크림: '#ecdeba' };
  return (
    <div className="vars">
      <div className="shapes" role="group" aria-label="모양">
        {shapes.map((s) => {
          const k = s + color, it = layer(k);
          return (
            <button key={s} className="shape" aria-pressed={s === shape} onClick={() => onPick(k)}>
              {/* eslint-disable-next-line @next/next/no-img-element -- 작은 픽셀 조각 */}
              {it && <img className="pix" src={`/art/${it.img}`} alt="" />}
              <small>{nameOf(k)[0]}</small>
            </button>
          );
        })}
      </div>
      {colors.length > 0 && (
        <div className="swatches" role="group" aria-label="색">
          {colors.map((c) => {
            const nm = nameOf(shape + c)[1];
            return <button key={c} className="sw-c" aria-pressed={c === color} aria-label={nm} title={nm} style={{ background: SW[nm] ?? '#ccc' }} onClick={() => onPick(shape + c)} />;
          })}
        </div>
      )}
    </div>
  );
}

function AvatarBtn({ r, hair, outfit, label, on, locked, onClick, acc }: {
  r: Renderer; hair: number; outfit: number; label: string; on: boolean; locked: boolean; onClick: () => void;
  /** 시즌 소품을 얹어 보여 줄 때(위에 여백) */
  acc?: AccKind | null;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const pad = acc !== undefined ? ACC_PAD : 0;
  useEffect(() => {
    const A = r.art.avatar, c = ref.current!.getContext('2d', { willReadFrequently: true })!;
    const im = new Image();
    im.onload = () => {
      c.clearRect(0, 0, A.w, A.h + pad); c.drawImage(im, outfit * 2 * A.w, hair * A.h, A.w, A.h, 0, pad, A.w, A.h);
      if (acc) drawAcc(c, A.w, A.h + pad, acc, 'front');
    };
    im.src = `/art/${A.img}`;
  }, [r, hair, outfit, acc, pad]);
  return (
    <button className="charbtn" aria-pressed={on} disabled={locked} onClick={onClick}>
      <canvas ref={ref} width={r.art.avatar.w} height={r.art.avatar.h + pad} />
      <span>{label}</span>
    </button>
  );
}

/** 12월~1월 첫 토요일: 캐릭터 시즌 소품 + 트리 자리 */
function XmasDeco({ r }: { r: Renderer }) {
  const { profile, roomBooks, updateProfile, say } = useLibrary();
  if (!profile) return null;
  const save = (picks: Record<string, string | number>, msg: string) => updateProfile({ picks: { ...profile.picks, ...picks } }).then(() => say(msg), (e: Error) => say(e.message));
  const cur = (profile.picks?.acc as AccKind | undefined) || null;
  const li = pickLevel(r.art, roomBooks).li, g = parseGarden(profile.picks);
  const floor = r.plants ? levelSlots(r.plants, li).filter((x) => x.kind === 'floor') : [];
  const ts = treeSlot(r.plants, li, profile.picks, g, r.art.levels[li].W);
  const planted = new Set(r.plants ? placeGarden(r.plants, li, g).map((d) => d.slot.key) : []);
  return (
    <>
      <h2 className="sub" id="xmas">🎄 크리스마스 꾸미기</h2>
      <p className="small muted">시즌 소품과 트리는 1월 첫 토요일까지 보여요. 일촌이 놀러 와도 그대로 보여요.</p>
      <div className="chars accs" role="group" aria-label="시즌 소품">
        <AvatarBtn r={r} hair={profile.hair} outfit={profile.outfit} label="없음" on={!cur} locked={false} acc={null} onClick={() => save({ acc: '' }, '소품을 벗었어요')} />
        {ACCS.map((a) => (
          <AvatarBtn key={a.id} r={r} hair={profile.hair} outfit={profile.outfit} label={a.name} on={cur === a.id} locked={false} acc={a.id}
            onClick={() => save({ acc: a.id }, `${a.name}를 썼어요`)} />
        ))}
      </div>
      {floor.length > 1 && ts && (
        <>
          <p className="small" style={{ margin: '12px 0 0' }}>트리 자리 <small className="muted">(식물이 있던 자리면 시즌 동안 식물이 잠시 쉬어요)</small></p>
          <div className="chiprow" role="group" aria-label="트리 자리">
            {floor.map((x, i) => (
              <button key={x.key} className="chip" aria-pressed={x.key === ts.key} onClick={() => save({ tree: x.key }, '트리를 옮겼어요')}>
                {x.x < (r.art.levels[li].W / 3) ? '왼쪽' : x.x > (r.art.levels[li].W * 2 / 3) ? '오른쪽' : '가운데'} {i + 1}{planted.has(x.key) ? ' · 식물' : ''}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
