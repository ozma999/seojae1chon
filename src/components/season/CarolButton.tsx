'use client';
// 방 그림 오른쪽 위 🎵: 누르면 캐롤 오르골(시즌 동안만). 큰 트리부터 종소리가 겹친다. 화면을 떠나면 멈춤
import { useEffect, useRef, useState } from 'react';
import { playCarols, type CarolPlayer } from '@/lib/room/carol';
import { seasonNow } from '@/lib/room/season';

export function CarolButton({ stage }: { stage: number }) {
  const p = useRef<CarolPlayer | null>(null);
  const [song, setSong] = useState<string | null>(null);
  useEffect(() => () => { p.current?.stop(); p.current = null; }, []);
  // 트리 단계가 바뀌면(종소리 켜짐) 다시 시작
  useEffect(() => {
    if (!p.current) return;
    p.current.stop();
    p.current = playCarols({ bell: stage >= 2, onSong: setSong });
  }, [stage]);
  if (!seasonNow()) return null;
  const toggle = () => {
    if (p.current) { p.current.stop(); p.current = null; setSong(null); return; }
    try { p.current = playCarols({ bell: stage >= 2, onSong: setSong }); } catch { /* 소리를 못 내는 기기 */ }
  };
  return (
    <button className="carol" aria-pressed={!!song} aria-label={song ? `캐롤 끄기 · 지금 ${song}` : '캐롤 오르골 켜기'} onClick={toggle}>
      <span aria-hidden>{song ? '🎵' : '🔇'}</span>{song && <small>{song}</small>}
    </button>
  );
}
