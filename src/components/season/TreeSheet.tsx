'use client';
// 트리를 누르면: 달린 오너먼트 목록(무엇을 해서 받았는지, 누가 달아 줬는지, 언제)
import { ORN_NAME, STAGE_NAME, ornReason, stageOf, type Ornament } from '@/lib/room/season';
import { OrnIcon } from './TreeCard';

export function TreeSheet({ orn, owner, onClose }: { orn: Ornament[]; owner: string; onClose: () => void }) {
  const list = [...orn].reverse(), gifts = orn.filter((o) => o.from).length;
  return (
    <div className="sheetbg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={`${owner}의 트리`} onClick={(e) => e.stopPropagation()}>
        <button className="x" onClick={onClose} aria-label="닫기">×</button>
        <h2 className="treeh">🎄 {owner}의 {STAGE_NAME[stageOf(orn.length)]}</h2>
        <p className="small muted">오너먼트 {orn.length}개{gifts ? ` · 일촌이 달아 준 ${gifts}개` : ''} · 최근 받은 순</p>
        <ul className="missions ornlist">
          {list.map((o) => (
            <li key={o.code}>
              <OrnIcon kind={o.kind} />
              <span><b>{ORN_NAME[o.kind]}</b><small>{ornReason(o)}</small></span>
              <small className="muted">{+o.day.slice(5, 7)}월 {+o.day.slice(8, 10)}일</small>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
