import { describe, expect, it } from 'vitest';
import { editionKey, groupEditions } from '../src/lib/books/editions';
import type { BookInfo } from '../src/lib/books/nl';

const B = (title: string, o: Partial<BookInfo> = {}) => ({ isbn: title, title, author: '한강', publisher: null, pubDate: null, format: 'paper', ...o }) as BookInfo;
describe('같은 책 여러 판 묶기', () => {
  it('판 표시·괄호·띄어쓰기는 무시하고 권 번호는 남긴다', () => {
    expect(editionKey(B('소년이 온다 (리커버 특별판)'))).toBe(editionKey(B('소년이온다')));
    expect(editionKey(B('채식주의자 개정판'))).toBe(editionKey(B('채식주의자')));
    expect(editionKey(B('원피스 1'))).not.toBe(editionKey(B('원피스 2')));
    expect(editionKey(B('흰', { author: '한강 저' }))).toBe(editionKey(B('흰')));
  });
  it('처음 나온 순서대로 묶고, 묶음 안은 종이책·최신 순', () => {
    const g = groupEditions([B('흰', { format: 'ebook', isbn: 'e' }), B('채식주의자'), B('흰 (양장)', { pubDate: '2018-04', isbn: 'p2' }), B('흰', { pubDate: '2016-05', isbn: 'p1' })]);
    expect(g.map((x) => x.map((b) => b.isbn))).toEqual([['p2', 'p1', 'e'], ['채식주의자']]);
  });
});
