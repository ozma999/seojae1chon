'use client';
// 일촌 서재: 이 트리에 오너먼트 하나 달아 주기(12월, 하루 한 번 — 누구에게든 한 개)
import { useEffect, useState } from 'react';
import { seasonRepo } from '@/lib/data/season';
import { GIFT_KINDS, ORN_NAME, seasonNow, type OrnKind } from '@/lib/room/season';
import { OrnIcon } from './TreeCard';

export function GiftCard({ host, hostName, say, onGiven }: { host: string; hostName: string; say: (m: string) => void; onGiven: () => void }) {
  const [gave, setGave] = useState<{ host: string } | null | undefined>(undefined);
  const [pick, setPick] = useState<OrnKind>('red');
  const [busy, setBusy] = useState(false);
  useEffect(() => { seasonRepo().gaveToday().then(setGave, () => setGave(null)); }, []);
  if (seasonNow()?.phase !== 'earn' || gave === undefined) return null;
  const give = async () => {
    setBusy(true);
    try {
      await seasonRepo().give(host, pick);
      setGave({ host }); onGiven();
      say(`${hostName}님 트리에 ${ORN_NAME[pick]}를 달아 줬어요 🎄`);
    } catch (e) { say((e as Error).message); }
    setBusy(false);
  };
  return (
    <div className="treecard giftcard">
      <p className="treeh">🎁 {hostName}님 트리에 오너먼트 달아 주기</p>
      {gave ? (
        <p className="small">{gave.host === host ? `오늘은 ${hostName}님 트리에 달아 줬어요.` : '오늘은 다른 일촌 트리에 달아 줬어요.'} 내일 또 하나 달아 줄 수 있어요.</p>
      ) : (
        <>
          <p className="small muted">하루 한 번, 일촌 한 명에게 하나. 트리에 내 이름이 남아요.</p>
          <div className="giftpick" role="radiogroup" aria-label="달아 줄 오너먼트">
            {GIFT_KINDS.map((k) => (
              <button key={k} role="radio" aria-checked={pick === k} className="chip" onClick={() => setPick(k)}>
                <OrnIcon kind={k} size={2} /> {ORN_NAME[k]}
              </button>
            ))}
          </div>
          <button className="btn primary" disabled={busy} onClick={give}>{ORN_NAME[pick]} 달아 주기</button>
        </>
      )}
    </div>
  );
}
