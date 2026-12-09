'use client';
// 크리스마스 트리 오너먼트: 받기(내 서재를 열 때)와 남의 트리 보기
import { supabaseBrowser } from '../supabase/client';
import { isLive } from '../supabase/env';
import { freshMessage, kstDay, seasonNow, type Ornament, type OrnKind } from '../room/season';

export interface SeasonRepo {
  /** 오늘 한 일을 확인해 오너먼트를 받고, 이번 시즌 내 오너먼트 전부를 돌려준다(fresh = 방금 받음). 시즌이 아니면 [] */
  claim(): Promise<Ornament[]>;
  /** 다른 사람 트리(일촌 서재) */
  of(userId: string): Promise<Ornament[]>;
}
type Row = { code: string; kind: OrnKind; day: string; fresh?: boolean };
const toOrn = (r: Row): Ornament => ({ code: r.code, kind: r.kind, day: r.day, ...(r.fresh ? { fresh: true } : {}) });

export function liveSeason(): SeasonRepo {
  const sb = supabaseBrowser();
  return {
    async claim() {
      if (!seasonNow()) return [];
      const { data, error } = await sb.rpc('season_claim');
      if (error) return [];        // 마이그레이션 전이면 트리 없이
      return (data as Row[]).map(toOrn);
    },
    async of(userId) {
      const s = seasonNow();
      if (!s) return [];
      const { data, error } = await sb.from('season_ornaments').select('code,kind,day').eq('user_id', userId).eq('season', s.year).order('created_at').order('code');
      if (error) return [];
      return (data as Row[]).map(toOrn);
    },
  };
}

// 데모: 이 브라우저에만. 서재 들르기 + (오늘 책을 꽂았으면) 책 꽂기 + 시작 선물
const KEY = 'seojae-demo-season';
const KINDS: OrnKind[] = ['red', 'gold', 'berry', 'book', 'cane', 'bell', 'snow', 'heart', 'bow', 'cookie', 'house', 'letter', 'bubble', 'gift'];
export function demoSeason(): SeasonRepo {
  return {
    async claim() {
      const s = seasonNow();
      if (!s) return [];
      let list: Row[] = [];
      try { list = JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { /* 처음 */ }
      list = list.filter((o) => o.day.startsWith(String(s.year)) || o.day.startsWith(String(s.year + 1)));
      const have = new Set(list.map((o) => o.code)), fresh: Row[] = [];
      const add = (code: string, kind: OrnKind) => { if (!have.has(code)) { have.add(code); fresh.push({ code, kind, day: s.today }); } };
      if (s.phase === 'earn') {
        add('w:1', 'gift'); add('w:2', 'red');
        let entries: { addedAt: number }[] = [];
        try { entries = JSON.parse(localStorage.getItem('seojae-demo-v1') ?? '{}').entries ?? []; } catch { /* 없음 */ }
        const today = list.filter((o) => o.code.startsWith(`d:${s.today}:`)).length;
        const todo = [['checkin', 'red', true], ['book', 'book', entries.some((e) => kstDay(new Date(e.addedAt)) === s.today)]] as const;
        let n = today;
        for (const [m, k, ok] of todo) if (ok && n < 3 && !have.has(`d:${s.today}:${m}`)) { add(`d:${s.today}:${m}`, k); n++; }
      }
      list = [...list, ...fresh];
      localStorage.setItem(KEY, JSON.stringify(list));
      const freshCodes = new Set(fresh.map((f) => f.code));
      return list.map((o) => toOrn({ ...o, fresh: freshCodes.has(o.code) }));
    },
    async of(userId) {
      // 데모 친구: 정해진 개수만큼(새벽서가 11개 = 큰 트리, 만화방 주인 33개 = 가장 큰 트리 + 선물 2개)
      const n = userId === 'demo-friend-2' ? 33 : userId === 'demo-friend-1' ? 11 : 0, s = seasonNow();
      return s ? Array.from({ length: n }, (_, i) => ({ code: `x:${i}`, kind: KINDS[(i * 5) % KINDS.length], day: s.today })) : [];
    },
  };
}
export const seasonRepo = (): SeasonRepo => (isLive() ? liveSeason() : demoSeason());

/** 활동(책 추가·일촌 방문·방명록·같이 읽기) 직후 불러 오너먼트를 바로 받고 알린다. 잇단 호출은 한 번으로 묶는다 */
export const SEASON_EVENT = 'seojae:ornaments';
let pingT: ReturnType<typeof setTimeout> | undefined;
export function seasonPing(say: (m: string) => void, delay = 1200) {
  if (seasonNow()?.phase !== 'earn') return;
  clearTimeout(pingT);
  pingT = setTimeout(() => {
    seasonRepo().claim().then((o) => {
      const m = freshMessage(o); if (m) say(m);
      window.dispatchEvent(new CustomEvent<Ornament[]>(SEASON_EVENT, { detail: o }));   // 열려 있는 서재의 트리도 바로 자란다
    }, () => {});
  }, delay);
}
