import { after, NextResponse, type NextRequest } from 'next/server';
import { supabaseServer, supabaseService } from '@/lib/supabase/server';
import { bookToRow, lookupBooks, upsertBooks, withPages } from '@/lib/books/store';
import { ENTRY_SELECT, rowToEntry, type Row } from '@/lib/data/live-shared';
import { normalizeIsbn } from '@/lib/books/isbn';
import { isCustomIsbn } from '@/lib/books/custom';

/**
 * 내 서재에 책 추가(한 권: {isbn}, 여러 권: {isbns}).
 * 실제 ISBN이 없는 책(세트를 권으로 나눈 책·직접 등록한 책)은 0으로 시작하는 자체 번호 + {books: [서지]}로 함께 보낸다.
 * 빠르게: 서지 캐시에 있으면 바로 꽂고, 쪽수 보충(구글)은 응답을 보낸 뒤(after) 한다.
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const raw: unknown[] = Array.isArray(body.isbns) ? body.isbns : [body.isbn];
  const isbns = [...new Set(raw.map((x) => normalizeIsbn(String(x ?? ''))).filter((x): x is string => !!x))].slice(0, 200);
  const method = ['barcode', 'photo', 'search', 'manual'].includes(body.method) ? body.method : 'search';
  const format = body.format === 'ebook' ? 'ebook' : 'paper';
  if (!isbns.length) return NextResponse.json({ error: 'ISBN 형식이 맞지 않아요' }, { status: 400 });
  const sb = await supabaseServer();
  const { data: claims } = await sb.auth.getClaims();   // 서명 확인만(인증 서버 왕복 없음)
  if (!claims?.claims?.sub) return NextResponse.json({ error: '로그인이 필요해요' }, { status: 401 });
  const svc = supabaseService();
  if (!svc) return NextResponse.json({ error: '서버 설정(SUPABASE_SERVICE_ROLE_KEY)이 없어요' }, { status: 500 });

  // 1) 서지 캐시에 없는 책만 찾아서 저장
  const { data: have } = await svc.from('books').select('isbn,pages').in('isbn', isbns);
  const cached = new Map((have ?? []).map((r) => [r.isbn as string, r.pages as number | null]));
  // 자체 번호 책: 보낸 서지를 다듬어 저장(이미 있으면 그대로 — 남이 만든 행을 덮어쓰지 않는다)
  const given = new Map<string, Record<string, unknown>>();
  for (const b of (Array.isArray(body.books) ? body.books : []).slice(0, 200)) if (b && typeof b.isbn === 'string' && isCustomIsbn(b.isbn)) given.set(b.isbn, b);
  const str = (v: unknown, n: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);
  const customRows = isbns.filter((i) => isCustomIsbn(i) && !cached.has(i) && given.has(i)).map((i) => {
    const b = given.get(i)!, pages = Number(b.pages), vol = Number(b.vol);
    return {
      isbn: i, title: str(b.title, 200) ?? '제목 없음', author: str(b.author, 120), publisher: str(b.publisher, 80), pub_date: str(b.pubDate, 10),
      pages: Number.isInteger(pages) && pages >= 1 && pages <= 9999 ? pages : null, format: b.format === 'ebook' ? 'ebook' : 'paper',
      series: str(b.series, 120), vol: Number.isInteger(vol) && vol > 0 && vol < 1000 ? vol : null,
      set_isbn: typeof b.setIsbn === 'string' && /^\d{13}$/.test(b.setIsbn) ? b.setIsbn : null,
      cover_url: typeof b.coverUrl === 'string' && /^https:\/\//.test(b.coverUrl) ? b.coverUrl.slice(0, 500) : null,
      genre: ['lit', 'sf', 'manga', 'hum'].includes(b.genre as string) ? b.genre : 'lit', genre_source: 'default', source: 'manual',
    };
  });
  if (customRows.length) {
    const { error: ce } = await svc.from('books').upsert(customRows, { onConflict: 'isbn', ignoreDuplicates: true });
    if (ce) return NextResponse.json({ error: ce.message }, { status: 400 });
    customRows.forEach((r) => cached.set(r.isbn, r.pages));
  }
  const missing = isbns.filter((i) => !cached.has(i) && !isCustomIsbn(i));
  for (const i of missing) {
    const { books } = await lookupBooks({ isbn: i }).catch(() => ({ books: [] }));
    const b = books.find((x) => x.isbn === i);
    if (b) { await upsertBooks(svc, [bookToRow(b)]); cached.set(i, b.pages); }
  }
  const ok = isbns.filter((i) => cached.has(i));
  if (!ok.length) return NextResponse.json({ error: '찾지 못한 책이에요' }, { status: 404 });

  // 2) 한 번에 꽂기(이미 있는 책은 건너뜀)
  const rows = ok.map((isbn) => ({ isbn, method, format, verified: method === 'barcode' || method === 'photo' }));
  const { data, error } = await sb.from('user_books')
    .upsert(rows, { onConflict: 'user_id,isbn,format', ignoreDuplicates: true })
    .select(ENTRY_SELECT);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  const entries = (data as unknown as Row[]).map(rowToEntry);
  if (isbns.length === 1 && !entries.length) return NextResponse.json({ error: '이미 서재에 있는 책이에요' }, { status: 409 });

  // 3) 응답 뒤: 쪽수 없는 책은 구글에서 채운다(책등 두께). 다음에 서재를 열면 반영
  const noPages = ok.filter((i) => !cached.get(i));
  if (noPages.length) {
    after(async () => {
      for (const i of noPages.slice(0, 60)) {
        const { data: row } = await svc.from('books').select('isbn,pages,cover_url,genre,genre_source').eq('isbn', i).single();
        if (!row || row.pages) continue;
        const f = await withPages({ isbn: i, pages: null, coverUrl: row.cover_url, genre: row.genre, genreSource: row.genre_source } as never);
        if (f.pages) await svc.from('books').update({ pages: f.pages, cover_url: row.cover_url ?? f.coverUrl }).eq('isbn', i);
      }
    });
  }
  return NextResponse.json({ entry: entries[0] ?? null, entries, skipped: isbns.length - entries.length });
}
