// 크리스마스 시즌 규칙(화면과 무관 — 방 그림·서재 화면·테스트에서 함께 쓴다)
//  · 12월 1일~31일: 트리가 자라고 오너먼트를 받는다(하루 최대 3개 + 업적)
//  · 1월 1일부터: 더 받지 않는다. 서재에서 '트리를 치울까요?'를 묻고, 그대로 두더라도
//    1월 첫 토요일까지만 보인다(그다음 날 사라짐). 창밖 눈·썰매·캐릭터 소품도 같은 기간.
//  · 날짜는 모두 서울 날짜(휴대폰 시간대가 달라도 하루가 어긋나지 않게)

export type OrnKind = 'red' | 'book' | 'gold' | 'berry' | 'cane' | 'bell' | 'bow' | 'snow' | 'house' | 'cookie' | 'heart' | 'bubble' | 'letter' | 'gift';
/** from = 일촌이 달아 준 오너먼트면 그 사람 서재 이름 */
export interface Ornament { code: string; kind: OrnKind; day: string; fresh?: boolean; from?: string }
export type AccKind = 'santa' | 'rudolph' | 'elf';

const KST = 9 * 3600e3;
/** 서울 날짜 'YYYY-MM-DD' */
export function kstDay(d: Date = new Date()) {
  return new Date(d.getTime() + KST).toISOString().slice(0, 10);
}
const ymd = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
/** 그해 1월의 첫 토요일 'YYYY-MM-DD' */
export function firstSaturday(year: number) {
  const dow = new Date(Date.UTC(year, 0, 1)).getUTCDay();   // 0 = 일요일
  return ymd(year, 1, 1 + ((6 - dow + 7) % 7));
}

export interface SeasonNow {
  /** 시즌 연도(그해 12월) */
  year: number;
  /** earn = 12월(오너먼트 받는 중) · after = 1월 1일~첫 토요일(받기 끝, 치우기 제안) */
  phase: 'earn' | 'after';
  today: string;
  /** 트리가 보이는 마지막 날(1월 첫 토요일) */
  lastDay: string;
}
/** 지금이 시즌이면 그 정보, 아니면 null */
export function seasonNow(d: Date = new Date()): SeasonNow | null {
  const today = kstDay(d), y = +today.slice(0, 4), m = +today.slice(5, 7);
  if (m === 12) return { year: y, phase: 'earn', today, lastDay: firstSaturday(y + 1) };
  if (m === 1) { const last = firstSaturday(y); return today <= last ? { year: y - 1, phase: 'after', today, lastDay: last } : null; }
  return null;
}

// ---------- 자라는 트리 ----------
/** 단계가 오르는 오너먼트 수: 작은 트리 → 중간 → 큰 트리 → 가장 큰 트리(꼭대기 별).
 *  단계마다 달 수 있는 자리(3·7·15·25개, art/xmas.py)에 맞췄다 — 서재만 매일 들러도 2주면 가장 큰 트리 */
export const STAGE_AT = [0, 4, 8, 16] as const;
export const stageOf = (n: number) => (n >= STAGE_AT[3] ? 3 : n >= STAGE_AT[2] ? 2 : n >= STAGE_AT[1] ? 1 : 0);
export const STAGE_NAME = ['작은 트리', '중간 트리', '큰 트리', '가장 큰 트리'];
/** 다음 단계까지 남은 개수(마지막 단계면 null) */
export function nextStage(n: number) {
  const s = stageOf(n);
  return s >= 3 ? null : { stage: s + 1, left: STAGE_AT[s + 1] - n };
}
/** 트리가 꽉 찬(25개) 다음부터는 4개마다 트리 밑 선물 상자가 하나씩(26개에 첫 상자, 최대 6개) */
export const giftsOf = (n: number) => (n < 26 ? 0 : Math.min(6, Math.floor((n - 26) / 4) + 1));

// ---------- 미션과 업적(서버 season_claim과 같은 목록·순서) ----------
export const DAILY_CAP = 3;
export const MISSIONS: { id: string; kind: OrnKind; name: string; how: string; href: string }[] = [
  { id: 'checkin', kind: 'red', name: '서재 들르기', how: '내 서재를 열면 받아요', href: '/room' },
  { id: 'book', kind: 'book', name: '책 꽂기', how: '책을 한 권 추가해요', href: '/add' },
  { id: 'ilchon', kind: 'gold', name: '일촌 서재 놀러 가기', how: '일촌 서재에 들러요', href: '/ilchon' },
  { id: 'together', kind: 'berry', name: '같이 읽기', how: '컷 올리기·댓글·공감 중 하나', href: '' },   // 진행 중 이벤트로(TreeCard)
  { id: 'guestbook', kind: 'cane', name: '방명록 남기기', how: '일촌 서재 방명록에 한 줄', href: '/ilchon' },
];
export const ACHIEVEMENTS: { code: string; kind: OrnKind; name: string }[] = [
  { code: 'a:days7', kind: 'bell', name: '서재 7일 들르기' },
  { code: 'a:days14', kind: 'bow', name: '서재 14일 들르기' },
  { code: 'a:books5', kind: 'snow', name: '12월에 책 5권 꽂기' },
  { code: 'a:visits3', kind: 'house', name: '일촌 서재 3곳 놀러 가기' },
  { code: 'a:cuts3', kind: 'cookie', name: '같이 읽기 컷 3장 올리기' },
  { code: 'a:reacts10', kind: 'heart', name: '컷에 공감 10번' },
  { code: 'a:talks5', kind: 'bubble', name: '컷에 댓글 5개' },
  { code: 'a:notes3', kind: 'letter', name: '방명록 3번 남기기' },
];
export const ORN_NAME: Record<OrnKind, string> = {
  red: '빨간 구슬', book: '꼬마 책', gold: '금빛 구슬', berry: '딸기', cane: '지팡이 사탕', bell: '종', bow: '리본', snow: '눈송이',
  house: '꼬마 집', cookie: '진저 쿠키', heart: '하트', bubble: '말풍선', letter: '편지', gift: '선물 구슬',
};
/** 오늘 받은 하루 미션(코드 'd:오늘:미션') */
export const todayDone = (orn: Ornament[], today: string) =>
  new Set(orn.filter((o) => o.code.startsWith(`d:${today}:`)).map((o) => o.code.slice(13)));

/** 방에 그릴 트리(시즌이 아니거나 치웠으면 null). 오너먼트는 받은 순서대로 */
export interface TreeState { kinds: OrnKind[]; stage: number; gifts: number }
export function treeOf(orn: Ornament[] | null | undefined, picks: Record<string, string | number> | undefined, d: Date = new Date()): TreeState | null {
  const s = seasonNow(d);
  // 오너먼트가 없으면 트리도 없다(12월엔 처음 열면 시작 선물 2개가 오므로, 비어 있으면 아직 못 받았거나 1월에 12월 기록이 없는 것)
  if (!s || !orn?.length) return null;
  if (s.phase === 'after' && picks?.[clearKey(s.year)] === 'off') return null;
  return { kinds: orn.map((o) => o.kind), stage: stageOf(orn.length), gifts: giftsOf(orn.length) };
}
/** 1월 치우기 선택을 기억하는 picks 키: 'off' = 치움, 'keep' = 그대로 둠(첫 토요일까지) */
export const clearKey = (year: number) => `xmas${year}`;

// ---------- 캐릭터 시즌 소품 ----------
export const ACCS: { id: AccKind; name: string }[] = [
  { id: 'santa', name: '산타 모자' }, { id: 'rudolph', name: '루돌프 머리띠' }, { id: 'elf', name: '엘프 모자' },
];
/** 지금 보여 줄 소품(시즌 밖이면 없음). 저장: picks.acc */
export function accOf(picks: Record<string, string | number> | undefined, d: Date = new Date()): AccKind | null {
  const a = picks?.acc;
  return seasonNow(d) && ACCS.some((x) => x.id === a) ? (a as AccKind) : null;
}

/** 방금 받은 오너먼트 알림 문구(없으면 null) */
export function freshMessage(orn: Ornament[]): string | null {
  const f = orn.filter((o) => o.fresh);
  if (!f.length) return null;
  if (f.some((o) => o.code.startsWith('w:'))) return `크리스마스 트리가 생겼어요 🎄 오너먼트 ${f.length}개로 시작해요`;
  const ach = f.map((o) => ACHIEVEMENTS.find((a) => a.code === o.code)).filter(Boolean);
  const names = [...new Set(f.map((o) => ORN_NAME[o.kind]))].join('·');
  return ach.length ? `🎉 ${ach[0]!.name} 달성! 오너먼트 ${f.length}개(${names})` : `🎄 오너먼트 ${f.length}개를 받았어요 · ${names}`;
}

// ---------- 일촌 트리에 달아 주기 ----------
/** 달아 줄 수 있는 오너먼트(하루 한 번, 12월, 일촌에게만 — 서버 season_gift) */
export const GIFT_KINDS: OrnKind[] = ['red', 'gold', 'heart', 'snow', 'bell'];
/** 내 오너먼트 + 일촌이 달아 준 오너먼트를 날짜순으로(같은 날이면 내 것 먼저) */
export function mergeTree(own: Ornament[] | null, gifts: Ornament[] | null): Ornament[] | null {
  if (!own) return null;
  return [...own, ...(gifts ?? [])].map((o, i) => ({ o, i })).sort((a, b) => (a.o.day < b.o.day ? -1 : a.o.day > b.o.day ? 1 : a.i - b.i)).map((x) => x.o);
}
/** 이 오너먼트를 받은 이유(트리 눌러 보기) */
export function ornReason(o: Ornament): string {
  if (o.from) return `${o.from}님이 달아 줬어요`;
  if (o.code.startsWith('w:')) return '시작 선물';
  if (o.code.startsWith('a:')) return ACHIEVEMENTS.find((a) => a.code === o.code)?.name ?? '특별 오너먼트';
  if (o.code.startsWith('d:')) return MISSIONS.find((m) => m.id === o.code.slice(13))?.name ?? '오늘의 오너먼트';
  return '오너먼트';
}

// ---------- 크리스마스 이브 ----------
/** 12월 24·25일(서울) */
export const isEve = (d: Date = new Date()) => /-12-2[45]$/.test(kstDay(d));
/** 이브·크리스마스에 일촌 서재에서 주고받는 말(말 걸기, 대답) */
export const EVE_LINES: [string, string][] = [
  ['메리 크리스마스! 🎁 선물이야', '우와, 고마워! 나도 준비했어 🎄'],
  ['선물 교환하자! 🎁', '좋아! 하나, 둘, 셋 🎁'],
  ['오늘 밤 산타 썰매 봤어?', '창밖으로 지나가는 거 봤어! 🦌'],
  ['트리 진짜 예쁘다 🎄', '오너먼트 하나씩 모았어!'],
  ['캐롤 틀어 놓고 책 읽을래?', '좋지, 고요한 밤으로 🎵'],
];
