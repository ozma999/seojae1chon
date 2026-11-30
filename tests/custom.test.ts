import { describe, expect, it } from 'vitest';
import { expandSets, isCustomIsbn, manualIsbn, setBase, setCount, setVolIsbn, splitSet } from '../src/lib/books/custom';
import { normalizeIsbn } from '../src/lib/books/isbn';
import type { BookInfo } from '../src/lib/books/nl';

describe('세트·직접 등록', () => {
  it('세트 권수를 읽는다', () => {
    expect(setCount('해리 포터 세트 (전7권)')).toBe(7);
    expect(setCount('슬램덩크 1-31권 박스세트')).toBe(31);
    expect(setCount('토지 (20권 세트)')).toBe(20);
    expect(setCount('삼국지 전10권')).toBe(10);
    expect(setCount('채식주의자')).toBeNull();
    expect(setCount('원피스 3권')).toBeNull();          // 낱권
    expect(setCount('세트 메뉴 이야기')).toBeNull();
  });
  it('세트 제목에서 시리즈 이름만 남긴다', () => {
    expect(setBase('해리 포터 세트 (전7권)')).toBe('해리 포터');
    expect(setBase('슬램덩크 1-31권 박스세트')).toBe('슬램덩크');
    expect(setBase('토지 (20권 세트)')).toBe('토지');
  });
  it('자체 번호는 0으로 시작하고 ISBN 검증을 통과한다', () => {
    const a = setVolIsbn('9788983920775', 3), m = manualIsbn('나만의 책', '나');
    for (const x of [a, m]) { expect(normalizeIsbn(x)).toBe(x); expect(isCustomIsbn(x)).toBe(true); }
    expect(setVolIsbn('9788983920775', 3)).not.toBe(setVolIsbn('9788983920775', 4));
    expect(manualIsbn('나만의 책', '나')).toBe(manualIsbn('나만의  책', '나'));
    expect(isCustomIsbn('9788983920775')).toBe(false);
  });
  it('세트를 권으로 나눈다', () => {
    const b = { isbn: '9788983920775', title: '해리 포터 세트 (전7권)', pages: 2800, series: null, vol: null } as BookInfo;
    const v = splitSet(b, 7);
    expect(v).toHaveLength(7);
    expect([v[0].title, v[6].vol, v[0].pages, v[0].series, new Set(v.map((x) => x.isbn)).size]).toEqual(['해리 포터 1', 7, 400, '해리 포터', 7]);
  });
  it('한꺼번에 꽂을 때 세트만 권수만큼 늘린다', () => {
    const set = { isbn: '9788983920775', title: '토지 (20권 세트)', pages: null } as BookInfo, one = { isbn: '9788954641630', title: '소년이 온다' } as BookInfo;
    expect(expandSets([set, one])).toHaveLength(21);
  });
});
