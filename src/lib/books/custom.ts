// 실제 ISBN이 없는 책: 세트를 권으로 나눈 책, 검색에 안 나와 직접 등록한 책.
// DB의 books.isbn은 13자리 숫자 + 검증 숫자를 요구하므로, 0으로 시작하는 '자체 번호'를 만든다
// (실제 ISBN은 978·979로 시작해서 겹치지 않는다).
import type { BookInfo } from './nl';

const check13 = (d12: string) => {
  const sum = [...d12].reduce((a, ch, i) => a + Number(ch) * (i % 2 ? 3 : 1), 0);
  return d12 + ((10 - (sum % 10)) % 10);
};
/** 0으로 시작하는 자체 번호인가 */
export const isCustomIsbn = (isbn: string) => /^0\d{12}$/.test(isbn);

function hash10(s: string) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (const ch of s) { const c = ch.codePointAt(0)!; h1 = Math.imul(h1 ^ c, 16777619) >>> 0; h2 = Math.imul(h2 + c, 2246822519) >>> 0; }
  return (String(h1 % 100000) .padStart(5, '0') + String(h2 % 100000).padStart(5, '0'));
}
const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();

/** 직접 등록한 책: 같은 제목·작가면 같은 번호(02 + 해시 10자리) */
export const manualIsbn = (title: string, author: string | null) => check13('02' + hash10(norm(title) + '|' + norm(author ?? '')));
/** 세트의 k권: 01 + 권(2자리) + 세트 ISBN 가운데 8자리 */
export const setVolIsbn = (setIsbn: string, k: number) => check13('01' + String(k % 100).padStart(2, '0') + setIsbn.replace(/\D/g, '').slice(4, 12).padStart(8, '0'));

/**
 * 세트 상품이면 권수: "해리 포터 세트 (전7권)", "슬램덩크 1-31권 박스세트", "토지 (20권 세트)", "삼국지 전10권"
 * 세트가 아니거나 권수를 모르면 null
 */
export function setCount(title: string): number | null {
  const t = title.replace(/\s+/g, ' ');
  const all = t.match(/전\s*(\d{1,3})\s*권/);
  if (all) return Number(all[1]) >= 2 ? Number(all[1]) : null;
  const range = t.match(/(\d{1,3})\s*[-~∼]\s*(\d{1,3})\s*권/);
  if (range && /세트|박스|set/i.test(t)) { const n = Number(range[2]) - Number(range[1]) + 1; return n >= 2 && n <= 200 ? n : null; }
  const nset = t.match(/(\d{1,3})\s*권\s*(세트|박스|set)/i);
  if (nset) return Number(nset[1]) >= 2 ? Number(nset[1]) : null;
  return null;
}
/** 세트 제목에서 시리즈 이름만: "해리 포터 세트 (전7권)" → "해리 포터" */
export const setBase = (title: string) =>
  title.replace(/[([](?:[^)\]]*?(?:세트|권|set)[^)\]]*?)[)\]]/gi, ' ')
    .replace(/(박스\s*)?세트|box\s*set|\bset\b/gi, ' ').replace(/전\s*\d+\s*권|\d+\s*[-~∼]\s*\d+\s*권|\d+\s*권/g, ' ')
    .replace(/[\s:·,-]+$/g, '').replace(/\s+/g, ' ').trim() || title;

/** 세트를 권으로 나눈 책들(실제 낱권을 찾지 못했을 때) */
export function splitSet(b: BookInfo, n: number): BookInfo[] {
  const base = setBase(b.title), pages = b.pages ? Math.max(1, Math.round(b.pages / n)) : null;
  return Array.from({ length: n }, (_, i) => ({
    ...b, isbn: setVolIsbn(b.isbn, i + 1), title: `${base} ${i + 1}`, series: base, vol: i + 1, pages, setIsbn: b.isbn,
  }));
}

/** 여러 권을 한꺼번에 꽂을 때: 세트 상품은 권수만큼 나눈다(연속 바코드·붙여넣기·사진 등록) */
export const expandSets = (list: BookInfo[]) => list.flatMap((b) => { const n = setCount(b.title); return n ? splitSet(b, n) : [b]; });
