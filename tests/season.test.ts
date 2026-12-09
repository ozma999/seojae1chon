import { describe, expect, it } from 'vitest';
import { accOf, clearKey, firstSaturday, freshMessage, giftsOf, isEve, mergeTree, nextStage, ornReason, seasonNow, stageOf, todayDone, treeOf, type Ornament } from '../src/lib/room/season';

// 서울 시각 → Date (UTC로 9시간 빼기)
const kst = (s: string) => new Date(Date.parse(s + '+09:00'));
const orn = (n: number, today = '2026-12-09'): Ornament[] => Array.from({ length: n }, (_, i) => ({ code: `x:${i}`, kind: 'red', day: today }));

describe('시즌 기간', () => {
  it('1월 첫 토요일', () => {
    expect(firstSaturday(2027)).toBe('2027-01-02');   // 1월 1일 금요일
    expect(firstSaturday(2028)).toBe('2028-01-01');   // 1월 1일이 토요일이면 그날
    expect(firstSaturday(2026)).toBe('2026-01-03');
  });
  it('12월은 받는 중, 1월 1일~첫 토요일은 끝난 뒤, 그다음 날부터 없음', () => {
    expect(seasonNow(kst('2026-11-30T23:59:00'))).toBeNull();
    expect(seasonNow(kst('2026-12-01T00:00:00'))).toMatchObject({ year: 2026, phase: 'earn', lastDay: '2027-01-02' });
    expect(seasonNow(kst('2026-12-31T23:59:00'))?.phase).toBe('earn');
    expect(seasonNow(kst('2027-01-01T00:00:00'))).toMatchObject({ year: 2026, phase: 'after' });
    expect(seasonNow(kst('2027-01-02T23:59:00'))?.phase).toBe('after');
    expect(seasonNow(kst('2027-01-03T00:00:00'))).toBeNull();
  });
  it('서울 날짜 기준(UTC 자정 전후에도 하루가 어긋나지 않음)', () => {
    expect(seasonNow(new Date('2026-11-30T15:00:00Z'))?.today).toBe('2026-12-01');   // 서울 12월 1일 0시
  });
});

describe('트리 단계', () => {
  it('3·7·15·25개 자리에 맞춘 단계', () => {
    expect([0, 3, 4, 7, 8, 15, 16, 40].map(stageOf)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    expect(nextStage(5)).toEqual({ stage: 2, left: 3 });
    expect(nextStage(16)).toBeNull();
  });
  it('선물 상자: 26개부터 4개마다, 최대 6', () => {
    expect([25, 26, 29, 30, 46, 100].map(giftsOf)).toEqual([0, 1, 1, 2, 6, 6]);
  });
  it('1월에 치우면 트리 없음, 그대로 두면 첫 토요일까지', () => {
    const jan1 = kst('2027-01-01T10:00:00');
    expect(treeOf(orn(10), {}, jan1)?.stage).toBe(2);
    expect(treeOf(orn(10), { [clearKey(2026)]: 'off' }, jan1)).toBeNull();
    expect(treeOf(orn(10), { [clearKey(2026)]: 'keep' }, jan1)?.stage).toBe(2);
    expect(treeOf(orn(10), { [clearKey(2026)]: 'keep' }, kst('2027-01-03T10:00:00'))).toBeNull();
    expect(treeOf(orn(10), {}, kst('2026-07-01T10:00:00'))).toBeNull();
  });
});

describe('미션·알림·소품', () => {
  it('오늘 받은 하루 미션', () => {
    const o: Ornament[] = [{ code: 'd:2026-12-09:checkin', kind: 'red', day: '2026-12-09' }, { code: 'd:2026-12-08:book', kind: 'book', day: '2026-12-08' }];
    expect([...todayDone(o, '2026-12-09')]).toEqual(['checkin']);
  });
  it('방금 받은 오너먼트 문구', () => {
    expect(freshMessage(orn(3))).toBeNull();
    expect(freshMessage([{ code: 'w:1', kind: 'gift', day: '', fresh: true }])).toContain('트리가 생겼어요');
    expect(freshMessage([{ code: 'a:books5', kind: 'snow', day: '', fresh: true }])).toContain('12월에 책 5권 꽂기');
    expect(freshMessage([{ code: 'd:2026-12-09:ilchon', kind: 'gold', day: '', fresh: true }])).toContain('금빛 구슬');
  });
  it('소품은 시즌에만, 모르는 값은 무시', () => {
    expect(accOf({ acc: 'santa' }, kst('2026-12-24T12:00:00'))).toBe('santa');
    expect(accOf({ acc: 'santa' }, kst('2027-02-01T12:00:00'))).toBeNull();
    expect(accOf({ acc: 'pirate' }, kst('2026-12-24T12:00:00'))).toBeNull();
  });
});

describe('일촌 선물·트리 목록·이브', () => {
  it('내 것과 선물을 날짜순으로(같은 날이면 내 것 먼저)', () => {
    const own: Ornament[] = [{ code: 'w:1', kind: 'gift', day: '2026-12-09' }, { code: 'd:2026-12-10:checkin', kind: 'red', day: '2026-12-10' }];
    const gifts: Ornament[] = [{ code: 'g:1', kind: 'heart', day: '2026-12-09', from: '새벽서가' }];
    expect(mergeTree(own, gifts)!.map((o) => o.code)).toEqual(['w:1', 'g:1', 'd:2026-12-10:checkin']);
    expect(mergeTree(null, gifts)).toBeNull();
  });
  it('받은 이유', () => {
    expect(ornReason({ code: 'g:1', kind: 'heart', day: '', from: '새벽서가' })).toBe('새벽서가님이 달아 줬어요');
    expect(ornReason({ code: 'd:2026-12-09:ilchon', kind: 'gold', day: '' })).toBe('일촌 서재 놀러 가기');
    expect(ornReason({ code: 'a:days7', kind: 'bell', day: '' })).toBe('서재 7일 들르기');
    expect(ornReason({ code: 'w:2', kind: 'red', day: '' })).toBe('시작 선물');
  });
  it('이브는 서울 12월 24·25일', () => {
    expect(isEve(kst('2026-12-24T00:10:00'))).toBe(true);
    expect(isEve(kst('2026-12-25T23:50:00'))).toBe(true);
    expect(isEve(kst('2026-12-26T00:10:00'))).toBe(false);
    expect(isEve(new Date('2026-12-23T15:30:00Z'))).toBe(true);   // 서울 24일 0시 30분
  });
});

describe('재검증', () => {
  it('오너먼트가 없으면 12월에도 트리 없음(받기 실패·마이그레이션 전)', () => {
    expect(treeOf([], {}, kst('2026-12-10T10:00:00'))).toBeNull();
    expect(treeOf(orn(2), {}, kst('2026-12-10T10:00:00'))?.stage).toBe(0);
  });
});
