'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { bannerEvent, eventPhase, type ReadEvent } from '@/lib/data/events';
import { dday, md, useEvents } from './useEvents';

/** 서재(홈) 방 아래: 진행 중(또는 곧 시작) 같이 읽기 이벤트 배너. 닫으면 이 기기에서 오늘 하루 숨김 */
export function EventBanner() {
  const er = useEvents();
  const [ev, setEv] = useState<ReadEvent | null>(null);
  useEffect(() => {
    let alive = true;
    er.list().then((l) => {
      const e = bannerEvent(l);
      if (!alive || !e) return;
      if (localStorage.getItem('seojae-event-hide-' + e.id) === new Date().toDateString()) return;
      setEv(e);
    }, () => {});
    return () => { alive = false; };
  }, [er]);
  if (!ev) return null;
  const ph = eventPhase(ev), d = dday(ph === 'soon' ? ev.startsAt : ev.endsAt);
  const tag = ph === 'soon' ? `같이 읽기 · ${md(ev.startsAt)} 시작` : ph === 'live' ? `같이 읽기 · 진행 중 D-${Math.max(0, d)}` : '같이 읽기 · 끝 · 수상 발표';
  return (
    <div className="evban">
      <Link href={`/events/${ev.slug}`} className="evbanlink">
        <span className="evcv" aria-hidden>{ev.coverUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={ev.coverUrl} alt="" /> : <b>{(ev.series ?? ev.title).replace(/[「」]/g, '').slice(0, 4)}</b>}</span>
        <span className="evtx">
          <small>{tag}</small>
          <b>{ev.title}</b>
          <span>{ev.vols}권 · {ev.members}명 참여{ev.posts ? ` · 컷 ${ev.posts}장` : ''}</span>
          <i className="evgo">{ph === 'ended' ? '결과 보기' : ev.me ? '이어서 보기' : ph === 'soon' ? '미리 참여하기' : '참여하기'}</i>
        </span>
      </Link>
      <button className="evx" aria-label="오늘 하루 숨기기" onClick={() => { localStorage.setItem('seojae-event-hide-' + ev.id, new Date().toDateString()); setEv(null); }}>×</button>
    </div>
  );
}
