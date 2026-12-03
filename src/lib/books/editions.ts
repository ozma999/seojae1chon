// 같은 책의 여러 판(종이책·전자책·개정판·리커버·양장 등)을 한 줄로 묶는다
import type { BookInfo } from './nl';

const EDITION_WORDS = /(개정\s*증보\s*판|개정\s*판|증보\s*판|리커버(\s*에디션)?|특별\s*판|한정\s*판|기념\s*판|합본\s*판|보급\s*판|반?양장(본)?|무선(본)?|큰\s*글[자씨](책)?|전자책|ebook|e-book|에디션|edition)/gi;
/** 묶음 기준: 괄호·판 표시·띄어쓰기·문장부호를 뺀 제목 + 첫 작가(숫자는 남겨 권이 다른 책은 따로) */
export function editionKey(b: Pick<BookInfo, 'title' | 'author'>) {
  const t = b.title.replace(/[([{<〈《【].*?[)\]}>〉》】]/g, ' ').replace(EDITION_WORDS, ' ').replace(/[\s\p{P}\p{S}]+/gu, '').toLowerCase();
  const a = (b.author ?? '').split(/[,·|/]| 외| 저| 지음/)[0].replace(/[\s\p{P}]+/gu, '').toLowerCase();
  return t + '|' + a;
}
/** 처음 나온 순서를 지키며 묶는다. 묶음 안에서는 종이책 → 최신 출간 순 */
export function groupEditions(list: BookInfo[]): BookInfo[][] {
  const map = new Map<string, BookInfo[]>(), out: BookInfo[][] = [];
  for (const b of list) {
    const k = editionKey(b); let g = map.get(k);
    if (!g) { g = []; map.set(k, g); out.push(g); }
    g.push(b);
  }
  for (const g of out) g.sort((a, b) => (a.format === b.format ? 0 : a.format === 'paper' ? -1 : 1) || (b.pubDate ?? '').localeCompare(a.pubDate ?? ''));
  return out;
}
/** 판 이름표: "종이책 · 민음사 2019" */
export const editionLabel = (b: BookInfo) =>
  [b.format === 'ebook' ? '전자책' : '종이책', [b.publisher, b.pubDate?.slice(0, 4)].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
