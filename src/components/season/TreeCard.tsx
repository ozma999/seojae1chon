'use client';
// 서재 화면의 크리스마스 트리 카드: 트리 단계·오늘의 오너먼트(하루 3개)·업적, 1월엔 '트리를 치울까요?'
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  ACHIEVEMENTS, DAILY_CAP, MISSIONS, ORN_NAME, STAGE_AT, STAGE_NAME, clearKey, nextStage, seasonNow, stageOf, todayDone, type Ornament, type OrnKind,
} from '@/lib/room/season';
import type { XmasData } from '@/lib/room/xmas';
import { bannerEvent, eventPhase } from '@/lib/data/events';
import { useEvents } from '@/components/events/useEvents';

let xmasP: Promise<XmasData | null> | null = null;
const xmasData = () => (xmasP ??= fetch('/art/xmas/xmas.json').then((r): Promise<XmasData | null> | null => (r.ok ? r.json() : null)).catch(() => null));

/** 오너먼트 하나(도트 그대로 3배) */
export function OrnIcon({ kind, dim, size = 3 }: { kind: OrnKind; dim?: boolean; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let alive = true;
    xmasData().then((xd) => {
      const cv = ref.current;
      if (!alive || !xd || !cv) return;
      const rows: string[] = xd.orn[kind] ?? xd.orn.red, c = cv.getContext('2d')!;
      cv.width = 7; cv.height = 7; c.clearRect(0, 0, 7, 7);
      const ox = (7 - rows[0].length) >> 1, oy = (7 - rows.length) >> 1;
      rows.forEach((row, j) => [...row].forEach((ch, i) => {
        if (ch === '.') return;
        const p = xd.pal[ch]; c.fillStyle = `rgb(${p[0]},${p[1]},${p[2]})`; c.fillRect(ox + i, oy + j, 1, 1);
      }));
    });
    return () => { alive = false; };
  }, [kind]);
  return <canvas ref={ref} className={'orn' + (dim ? ' dim' : '')} style={{ width: 7 * size, height: 7 * size }} aria-hidden />;
}

const mdOf = (d: string) => `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일`;
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const dowOf = (d: string) => DOW[new Date(d + 'T00:00:00Z').getUTCDay()];

export function TreeCard({ orn, picks, onPick }: {
  orn: Ornament[] | null;
  picks?: Record<string, string | number>;
  /** picks 저장(치우기·그대로 두기) */
  onPick: (patch: Record<string, string>) => void;
}) {
  const [open, setOpen] = useState(false);
  // '같이 읽기' 미션은 지금 진행 중인 이벤트로 보낸다(없으면 버튼 없음)
  const er = useEvents();
  const [evHref, setEvHref] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    er.list().then((l) => { const e = bannerEvent(l); if (alive && e && eventPhase(e) === 'live') setEvHref(`/events/${e.slug}`); }, () => {});
    return () => { alive = false; };
  }, [er]);
  const s = seasonNow();
  if (!s || !orn?.length) return null;
  const n = orn.length, stage = stageOf(n), nx = nextStage(n);
  if (s.phase === 'after') {
    const ck = clearKey(s.year), v = picks?.[ck];
    if (v === 'off' || !n) return null;
    const last = `${mdOf(s.lastDay)}(${dowOf(s.lastDay)})`;
    return (
      <div className="treecard">
        <p className="treeh">🎄 메리 크리스마스였어요</p>
        {v === 'keep' ? (
          <p className="small">트리는 {last}까지 있다가 사라져요. <button className="link" onClick={() => onPick({ [ck]: 'off' })}>지금 치우기</button></p>
        ) : (
          <>
            <p className="small">오너먼트 {n}개로 꾸민 {STAGE_NAME[stage]}를 치울까요? 그대로 두면 {last}까지 있다가 사라져요.</p>
            <div className="chiprow">
              <button className="chip" aria-pressed onClick={() => onPick({ [ck]: 'off' })}>트리 치우기</button>
              <button className="chip" onClick={() => onPick({ [ck]: 'keep' })}>조금 더 둘래요</button>
            </div>
          </>
        )}
      </div>
    );
  }
  const done = todayDone(orn, s.today), got = done.size, have = new Set(orn.map((o) => o.code));
  return (
    <div className="treecard">
      <div className="treetop">
        <p className="treeh">🎄 {STAGE_NAME[stage]} <small>오너먼트 {n}개{orn.some((o) => o.from) ? ` · 일촌 선물 ${orn.filter((o) => o.from).length}` : ''}</small></p>
        <span className="small muted">12월 31일까지</span>
      </div>
      <div className="next">
        <span className="small">{nx ? <>{STAGE_NAME[nx.stage]}까지 <b className="acc">{nx.left}개</b></> : n < 26 ? <>꼭대기 별이 떴어요 · 트리가 꽉 차면 선물 상자가 쌓여요</> : <>선물 상자 쌓는 중 · 4개마다 하나씩</>}</span>
        <span className="prog"><i style={{ width: `${nx ? Math.min(100, ((n - STAGE_AT[stage]) / (STAGE_AT[nx.stage] - STAGE_AT[stage])) * 100) : 100}%` }} /></span>
      </div>
      <p className="small treeday">오늘의 오너먼트 <b>{Math.min(got, DAILY_CAP)}/{DAILY_CAP}</b>{got >= DAILY_CAP ? ' · 오늘 몫을 다 받았어요. 내일 또 만나요' : ' · 아래 중 아무거나 하면 받아요'}</p>
      <ul className="missions">
        {MISSIONS.map((m) => {
          const ok = done.has(m.id), closed = !ok && got >= DAILY_CAP, href = m.id === 'together' ? evHref : m.href;
          return (
            <li key={m.id} className={ok ? 'ok' : closed ? 'closed' : ''}>
              <OrnIcon kind={m.kind} dim={!ok} />
              <span><b>{m.name}</b><small>{ok ? '받았어요' : m.how}</small></span>
              {!ok && !closed && m.id !== 'checkin' && href && <Link href={href} className="chip">하러 가기</Link>}
              {ok && <i className="tick" aria-label="받음">✓</i>}
            </li>
          );
        })}
      </ul>
      <p className="small muted">방의 트리를 누르면 받은 오너먼트를 볼 수 있어요. 일촌 서재에 가면 그 트리에 하루 하나 달아 줄 수 있어요.</p>
      <button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>특별 오너먼트(업적) {ACHIEVEMENTS.filter((a) => have.has(a.code)).length}/{ACHIEVEMENTS.length} {open ? '접기' : '보기'}</button>
      {open && (
        <ul className="missions ach">
          {ACHIEVEMENTS.map((a) => (
            <li key={a.code} className={have.has(a.code) ? 'ok' : ''}>
              <OrnIcon kind={a.kind} dim={!have.has(a.code)} />
              <span><b>{a.name}</b><small>{ORN_NAME[a.kind]}{have.has(a.code) ? ' · 받았어요' : ''}</small></span>
              {have.has(a.code) && <i className="tick" aria-label="받음">✓</i>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
