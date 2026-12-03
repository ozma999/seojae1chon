'use client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useLibrary } from '@/components/LibraryProvider';
import type { BookInfo } from '@/lib/books/nl';
import { normalizeIsbn } from '@/lib/books/isbn';
import type { AddMethod, LibraryEntry } from '@/lib/data/types';
import { GENRE_NAME } from '@/lib/room/logic';
import { missingVols } from '@/lib/books/series';
import { manualIsbn, setBase, setCount, splitSet } from '@/lib/books/custom';
import { editionKey, editionLabel, groupEditions } from '@/lib/books/editions';
import { BookSheet } from '@/components/BookSheet';
import { canUseCamera, getDetector } from '@/lib/books/barcode';
import { BulkScan, PasteBulk } from '@/components/BulkAdd';
import { PhotoScan } from '@/components/PhotoScan';


const RECENT_KEY = 'seojae-recent-search';
const looksLikeIsbn = (s: string) => /^[\d\s-]{10,17}[\dXx]?$/.test(s.trim()) && s.replace(/\D/g, '').length >= 10;

export default function AddPage() {
  const { lookup, add, addMany, remove, entries, say, profile, repo } = useLibrary();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<BookInfo[] | null>(null);
  const [byAuthor, setByAuthor] = useState<BookInfo[]>([]);     // 같은 말을 작가 이름으로 찾은 책(제목 결과와 겹치면 뺀다)
  const [searched, setSearched] = useState('');                 // 결과를 보여 주는 검색어
  const [method, setMethod] = useState<AddMethod>('search');
  const [scan, setScan] = useState(false);
  const [series, setSeries] = useState<BookInfo | null>(null);
  const [setBook, setSetBook] = useState<{ b: BookInfo; n: number } | null>(null);
  const [manual, setManual] = useState<string | null>(null);     // 직접 등록(처음 채울 제목)
  const [bulk, setBulk] = useState<'scan' | 'paste' | 'photo' | null>(null);
  const canScan = useSyncExternalStore(() => () => {}, canUseCamera, () => false);
  const seq = useRef(0);
  const lastQuery = useRef('');   // 바코드·찾기 버튼으로 이미 검색한 말은 자동완성이 다시 부르지 않게
  // 찾기·바코드로 검색했거나 책을 꽂은 뒤 검색창을 다시 누르면 비워 준다(이전 제목을 지울 필요 없게).
  // 자동완성만 뜬 상태(아직 치는 중)에서는 비우지 않는다
  const doneRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [edSel, setEdSel] = useState<Record<string, string>>({});   // 묶음마다 고른 판(isbn+형태)
  const [openEntry, setOpenEntry] = useState<LibraryEntry | null>(null);
  // 최근 검색어(이 기기에만, 5개)
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => { queueMicrotask(() => { try { setRecent(JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')); } catch { /* 없음 */ } }); }, []);
  const remember = (t: string) => setRecent((r) => { const n = [t, ...r.filter((x) => x !== t)].slice(0, 5); localStorage.setItem(RECENT_KEY, JSON.stringify(n)); return n; });

  /** 꽂은 뒤 알림에 [되돌리기] — 저장이 끝나면 그 항목을 지운다 */
  const undoable = (msg: string, saving: Promise<LibraryEntry[]>) => {
    say(msg, { label: '되돌리기', run: () => { saving.then((es) => Promise.all(es.map((e) => remove(e.id)))).then(() => say('되돌렸어요'), (e: Error) => say(`되돌리지 못했어요: ${e.message}`)); } });
  };
  // 기다리지 않는다: 화면에는 바로 '서재에 있음', 저장은 뒤에서(실패하면 되돌리고 알림)
  const addOne = (b: BookInfo, m: AddMethod = method) => {
    doneRef.current = true;
    const saving = add(b, m).then((e) => [e]);
    saving.catch((e: Error) => say(`『${b.title}』 저장 실패: ${e.message}`));
    undoable(`『${b.title}』 서재에 꽂았어요`, saving);
  };
  const addSome = (list: BookInfo[], label: string, m: AddMethod = method) => {
    doneRef.current = true;
    const saving = addMany(list, m === 'barcode' ? 'search' : m);
    saving.catch((e: Error) => say(`저장 실패: ${e.message}`));
    undoable(label, saving);
  };
  /** [추가]: 세트 상품 → 권수만큼, 시리즈 낱권 → 몇 권 꽂을지 묻기, 그 밖에 → 바로 */
  const pick = (b: BookInfo, m: AddMethod = method) => {
    const n = setCount(b.title);
    if (n) setSetBook({ b, n });
    else if (b.series) setSeries(b);
    else addOne(b, m);
  };
  // 세트를 권으로 나눠 꽂았으면 그 세트도 '서재에 있음'
  const entryOf = (b: BookInfo) => entries.find((e) => (e.isbn === b.isbn || e.setIsbn === b.isbn) && e.format === b.format);
  /** 검색(가장 마지막 요청의 결과만 보여준다). 제목과 작가를 함께 찾는다 */
  const find = async (text: string, m: AddMethod, quiet = false) => {
    const t = text.trim(), isbn = normalizeIsbn(t), my = ++seq.current;
    lastQuery.current = t;
    if (!t) { setResults(null); setByAuthor([]); return; }
    if (!isbn && looksLikeIsbn(t)) { if (!quiet) say('ISBN 숫자가 맞지 않아요. 책 뒷면의 13자리를 다시 확인해 주세요'); return; }
    setBusy(true);
    try {
      const [r, a] = await Promise.all([
        lookup(isbn ? { isbn } : { title: t }),
        !isbn && t.length >= 2 ? lookup({ author: t }).catch(() => [] as BookInfo[]) : Promise.resolve([] as BookInfo[]),
      ]);
      if (my !== seq.current) return;
      const seen = new Set(r.map((b) => b.isbn + b.format));
      setMethod(m); setResults(r); setSearched(t); setEdSel({});
      if (!quiet && !isbn) remember(t);
      // 바코드로 정확히 한 권: [추가]를 누르지 않아도 바로 꽂는다(알림의 되돌리기로 취소)
      if (m === 'barcode' && isbn && r.length === 1) {
        const b = r[0], had = entries.find((e) => e.isbn === b.isbn && e.format === b.format);
        if (had) { say('이미 서재에 있는 책이에요'); setOpenEntry(had); } else pick(b, 'barcode');
      }
      setByAuthor(a.filter((b) => !seen.has(b.isbn + b.format) && (b.author ?? '').replace(/\s/g, '').includes(t.replace(/\s/g, ''))).slice(0, 30));
    } catch (e) { if (my === seq.current && !quiet) say((e as Error).message); }
    finally { if (my === seq.current) setBusy(false); }
  };
  // 자동완성: 입력을 멈추고 0.35초 뒤 검색(제목 2글자 이상 또는 ISBN 13자리)
  useEffect(() => {
    const t = q.trim();
    if (!(normalizeIsbn(t) || (t.length >= 2 && !looksLikeIsbn(t))) || t === lastQuery.current) return;
    const id = setTimeout(() => find(t, 'search', true), 350);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  /** 결과 한 줄 = 같은 책의 판 묶음. 판이 여럿이면 아래 칩으로 골라서 꽂는다 */
  const row = (g: BookInfo[]) => {
    const key = editionKey(g[0]), b = g.find((x) => x.isbn + x.format === edSel[key]) ?? g[0], have = entryOf(b);
    return (
      <li key={key}>
        <Cover b={b} />
        <div className="rinfo">
          <b>{b.title}</b>
          <span className="muted small">{[b.author, b.publisher, b.pubDate?.slice(0, 4)].filter(Boolean).join(' · ')}</span>
          <span className="muted small">{b.pages ? `${b.pages}쪽` : '쪽수 모름'} · {b.format === 'ebook' ? '전자책' : '종이책'} · {GENRE_NAME[b.genre]}{b.genreSource === 'default' ? '(추정)' : ''}
            {setCount(b.title) ? ` · ${setCount(b.title)}권 세트` : b.series ? ` · ${b.series} ${b.vol}권` : ''}</span>
          {g.length > 1 && (
            <span className="edchips" role="group" aria-label="판 고르기">
              {g.map((x) => <button key={x.isbn + x.format} className="chip sm" aria-pressed={x === b} onClick={() => setEdSel((s) => ({ ...s, [key]: x.isbn + x.format }))}>{editionLabel(x)}</button>)}
            </span>
          )}
        </div>
        {have ? <button className="owned linkish small" onClick={() => setOpenEntry(have)}>✓ 서재에 있음</button> : (
          <button className="btn primary sm" onClick={() => pick(b)}>추가</button>
        )}
      </li>
    );
  };
  const none = results !== null && !results.length && !byAuthor.length && !busy;
  const nospace = searched.replace(/\s+/g, '');

  return (
    <div className="pad">
      <h1 className="h">책 추가</h1>
      <form className="row" onSubmit={(e) => { e.preventDefault(); doneRef.current = true; inputRef.current?.blur(); find(q, 'search'); }}>
        <div className="qbox">
          <input ref={inputRef} value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value.trim()) { setResults(null); setByAuthor([]); } }}
            onFocus={() => { if (doneRef.current) { doneRef.current = false; setQ(''); } }}
            placeholder={results?.length ? '새로 찾을 제목·작가 또는 ISBN' : '제목·작가 또는 ISBN 13자리'} aria-label="ISBN 또는 제목" inputMode="search" enterKeyHint="search" autoComplete="off" />
          {q && <button type="button" className="qclear" aria-label="검색어 지우기" onClick={() => { setQ(''); setResults(null); setByAuthor([]); doneRef.current = false; inputRef.current?.focus(); }}>×</button>}
        </div>
        <button className="btn primary" disabled={busy}>{busy ? '찾는 중' : '찾기'}</button>
      </form>
      {canScan ? (
        <button className="btn" onClick={() => setScan((s) => !s)}>{scan ? '카메라 닫기' : '바코드 찍기'}</button>
      ) : (
        <p className="muted small">이 브라우저에서는 카메라를 쓸 수 없어요. 제목을 치거나 책 뒷면의 ISBN 13자리를 입력해 주세요.</p>
      )}
      {scan && <Scanner onCode={(code) => { setScan(false); setQ(code); doneRef.current = true; find(code, 'barcode'); }} />}
      {busy && !results && <p className="muted small">찾는 중…</p>}
      {!q && !results && recent.length > 0 && (
        <div className="recentq">
          <span className="small muted">최근 검색</span>
          {recent.map((t) => <button key={t} className="chip sm" onClick={() => { setQ(t); doneRef.current = true; find(t, 'search'); }}>{t}</button>)}
          <button className="link small" onClick={() => { setRecent([]); localStorage.removeItem(RECENT_KEY); }}>지우기</button>
        </div>
      )}
      {results && results.length > 0 && (
        <>
          {byAuthor.length > 0 && <h2 className="rhead">제목에 &lsquo;{searched}&rsquo;</h2>}
          <ul className="results" aria-live="polite">{groupEditions(results).map(row)}</ul>
        </>
      )}
      {byAuthor.length > 0 && (
        <>
          <h2 className="rhead">작가 &lsquo;{searched}&rsquo;의 책</h2>
          <ul className="results">{groupEditions(byAuthor).map(row)}</ul>
        </>
      )}
      {none && (
        <div className="nores">
          <p><b>&lsquo;{searched}&rsquo; 검색 결과가 없어요</b></p>
          <ul className="small muted">
            <li>책 뒷면 바코드 아래 13자리 ISBN으로 찾으면 가장 정확해요.</li>
            <li>부제·권 번호를 빼고 짧게 찾아 보세요.</li>
          </ul>
          <div className="chiprow">
            {nospace !== searched && <button className="chip" onClick={() => { setQ(nospace); find(nospace, 'search'); }}>띄어쓰기 없이: {nospace}</button>}
            {searched.includes(' ') && <button className="chip" onClick={() => { const w = searched.split(/\s+/)[0]; setQ(w); find(w, 'search'); }}>앞 낱말만: {searched.split(/\s+/)[0]}</button>}
            <button className="chip primary" onClick={() => setManual(searched)}>직접 등록하기</button>
          </div>
        </div>
      )}
      <p className="muted small">도서 정보 제공: 카카오 · Google Books · 국립중앙도서관 · 찾는 책이 없으면 <button className="link inline" onClick={() => setManual(q.trim())}>직접 등록</button></p>
      <section className="card">
        <h2>한꺼번에 등록</h2>
        <p className="muted small">책이 많을 때는 모아서 한 번에 꽂아요.</p>
        <div className="bulkbtns">
          {profile?.cohort === 'founding' && <button className="btn" onClick={() => setBulk('photo')}><b>사진으로 등록</b><small>책장 사진을 AI가 읽어요 · 태초가족</small></button>}
          {canScan && <button className="btn" onClick={() => setBulk('scan')}><b>연속 바코드</b><small>책 뒷면을 차례로 찍기</small></button>}
          <button className="btn" onClick={() => setBulk('paste')}><b>텍스트 붙여넣기</b><small>책장 사진 글자·책 목록</small></button>
        </div>
      </section>
      {bulk === 'scan' && <BulkScan onClose={() => setBulk(null)} />}
      {bulk === 'paste' && <PasteBulk onClose={() => setBulk(null)} />}
      {bulk === 'photo' && <PhotoScan onClose={() => setBulk(null)} />}
      {series && <SeriesSheet book={series} method={method} onClose={() => setSeries(null)} onOne={() => { addOne(series); setSeries(null); }}
        onSearch={(text) => { setSeries(null); setQ(text); }} />}
      {setBook && <SetSheet book={setBook.b} n={setBook.n} repo={repo} onClose={() => setSetBook(null)}
        onVols={(list) => { setSetBook(null); addSome(list, `『${setBase(setBook.b.title)}』 ${list.length}권을 서재에 꽂았어요`); }}
        onOne={() => { addOne(setBook.b); setSetBook(null); }} />}
      {openEntry && <BookSheet entry={entries.find((e) => e.id === openEntry.id) ?? openEntry} onClose={() => setOpenEntry(null)} />}
      {manual !== null && <ManualSheet initial={manual} onClose={() => setManual(null)}
        onSave={(b) => { setManual(null); addOne(b, 'manual'); }} />}
    </div>
  );
}

/** 표지 미리보기(없으면 장르 색 책 모양) */
function Cover({ b }: { b: BookInfo }) {
  const [bad, setBad] = useState(false);
  const col = { lit: '#cc4a3c', sf: '#2c447e', manga: '#e8b84a', hum: '#3a6e44' }[b.genre];
  // eslint-disable-next-line @next/next/no-img-element -- 외부 표지 썸네일
  if (b.coverUrl && !bad) return <img className="rcover" src={b.coverUrl.replace(/^http:/, 'https:')} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} />;
  return <span className="rcover none" style={{ background: col }} aria-hidden><i /></span>;
}

/** 세트 상품: 권수만큼 꽂기(실제 낱권을 찾으면 그 책들, 못 찾으면 세트를 권으로 나눠서) */
function SetSheet({ book, n, repo, onClose, onVols, onOne }: { book: BookInfo; n: number; repo: ReturnType<typeof useLibrary>['repo']; onClose: () => void; onVols: (list: BookInfo[]) => void; onOne: () => void }) {
  const [busy, setBusy] = useState(false);
  const base = setBase(book.title);
  const go = async () => {
    setBusy(true);
    let list: BookInfo[] | null = null;
    try {
      const v = await repo.seriesVolumes(base, book.publisher);
      const pickV = new Map<number, BookInfo>();
      for (const x of v) if (x.vol && x.vol >= 1 && x.vol <= n && x.format === book.format && !pickV.has(x.vol)) pickV.set(x.vol, x);
      if (pickV.size === n) list = [...pickV.values()].sort((a, b) => (a.vol ?? 0) - (b.vol ?? 0));
    } catch { /* 못 찾으면 나눠서 */ }
    onVols(list ?? splitSet(book, n));
  };
  return (
    <div className="sheetbg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={`${base} 세트 추가`} onClick={(e) => e.stopPropagation()}>
        <button className="x" onClick={onClose} aria-label="닫기">×</button>
        <h3>{n}권짜리 세트예요</h3>
        <p className="muted small">{book.title}</p>
        <p className="small">세트 하나가 아니라 <b>{n}권</b>으로 서재에 꽂아요. 책장에도 {n}권이 꽂히고 권수에도 {n}권이 더해져요.</p>
        <button className="btn primary" disabled={busy} onClick={go}>{busy ? '권 목록 찾는 중…' : `${n}권으로 꽂기`}</button>
        <button className="btn ghost" disabled={busy} onClick={onOne}>세트 한 권으로 꽂기</button>
      </div>
    </div>
  );
}

/** 검색에 안 나오는 책: 제목·작가·쪽수만 넣어 직접 등록 */
function ManualSheet({ initial, onClose, onSave }: { initial: string; onClose: () => void; onSave: (b: BookInfo) => void }) {
  const [f, setF] = useState({ title: initial, author: '', pages: '', format: 'paper' as 'paper' | 'ebook', genre: 'lit' as BookInfo['genre'], series: '', vol: '' });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const title = f.title.trim(); if (!title) return;
    const author = f.author.trim() || null, pages = Math.min(9999, Math.max(0, parseInt(f.pages) || 0)) || null, vol = parseInt(f.vol) || null;
    onSave({ isbn: manualIsbn(title + (vol ? ` ${vol}` : ''), author), title, author, publisher: null, pubDate: null, pages, size: 'mid', heightMm: null, hardcover: false,
      format: f.format, series: f.series.trim() || null, vol: f.series.trim() ? vol : null, setIsbn: null, coverUrl: null, addCode: null, genre: f.genre, genreSource: 'default' });
  };
  return (
    <div className="sheetbg" onClick={onClose}>
      <form className="sheet" role="dialog" aria-modal="true" aria-label="직접 등록" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <button type="button" className="x" onClick={onClose} aria-label="닫기">×</button>
        <h3>직접 등록</h3>
        <p className="muted small">검색에 안 나오는 책(오래된 책·독립출판물 등)을 등록해요. 쪽수를 넣으면 책등 두께가 맞아요.</p>
        <label className="field">제목<input value={f.title} onChange={set('title')} required maxLength={200} autoFocus /></label>
        <label className="field">작가<input value={f.author} onChange={set('author')} maxLength={120} /></label>
        <div className="row2f">
          <label className="field">쪽수<input value={f.pages} onChange={set('pages')} inputMode="numeric" placeholder="예: 320" /></label>
          <label className="field">형태<select value={f.format} onChange={set('format')}><option value="paper">종이책</option><option value="ebook">전자책</option></select></label>
          <label className="field">장르<select value={f.genre} onChange={set('genre')}>{(Object.keys(GENRE_NAME) as BookInfo['genre'][]).map((g) => <option key={g} value={g}>{GENRE_NAME[g]}</option>)}</select></label>
        </div>
        <div className="row2f">
          <label className="field">시리즈(선택)<input value={f.series} onChange={set('series')} maxLength={120} /></label>
          <label className="field">권<input value={f.vol} onChange={set('vol')} inputMode="numeric" /></label>
        </div>
        <button className="btn primary" disabled={!f.title.trim()}>서재에 꽂기</button>
      </form>
    </div>
  );
}

/** 시리즈 책을 고르면: 이 권만 / 전체 / 일부 */
function SeriesSheet({ book, method, onClose, onOne, onSearch }: { book: BookInfo; method: AddMethod; onClose: () => void; onOne: () => void; onSearch: (text: string) => void }) {
  const { repo, addMany, entries, say } = useLibrary();
  const [vols, setVols] = useState<BookInfo[] | null>(null);
  const [mode, setMode] = useState<'ask' | 'pick'>('ask');
  const [pick, setPick] = useState<Set<string>>(new Set());
  const has = (b: BookInfo) => entries.some((e) => e.isbn === b.isbn);
  const load = async () => {
    const v = await repo.seriesVolumes(book.series!, book.publisher);
    const list = v.some((x) => x.isbn === book.isbn) ? v : [...v, book].sort((a, b) => (a.vol ?? 0) - (b.vol ?? 0));
    setVols(list);
    return list;
  };
  const addList = async (list: BookInfo[]) => {
    const todo = list.filter((b) => !has(b));
    if (!todo.length) { say('이미 모두 서재에 있어요'); onClose(); return; }
    // 창은 바로 닫고, 꽂기는 뒤에서(아래 작은 표시로 진행 중을 알림)
    onClose();
    addMany(todo, method === 'barcode' ? 'search' : method)
      .then((added) => say(`${book.series} ${added.length}권을 서재에 꽂았어요`), (e: Error) => say(`저장 실패: ${e.message}`));
  };
  const all = async () => { try { await addList(await load()); } catch (e) { say((e as Error).message); } };
  const some = async () => {
    setMode('pick');
    try { const l = await load(); setPick(new Set(l.filter((b) => !has(b) && b.isbn === book.isbn).map((b) => b.isbn))); } catch (e) { say((e as Error).message); }
  };
  const toggle = (isbn: string) => setPick((s) => { const n = new Set(s); if (n.has(isbn)) n.delete(isbn); else n.add(isbn); return n; });
  return (
    <div className="sheetbg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={`${book.series} 시리즈 추가`} onClick={(e) => e.stopPropagation()}>
        <button className="x" onClick={onClose} aria-label="닫기">×</button>
        <h3>&lsquo;{book.series}&rsquo; 시리즈예요</h3>
        <p className="muted small">{[book.author, book.publisher].filter(Boolean).join(' · ')}</p>
        {mode === 'ask' ? (
          <>
            <button className="btn primary" onClick={onOne}>{book.vol}권만 추가</button>
            <button className="btn" onClick={all}>시리즈 전체 추가</button>
            <button className="btn ghost" onClick={some}>일부 고르기</button>
          </>
        ) : !vols ? <p className="muted">권 목록을 불러오는 중…</p> : (
          <>
            <div className="chiprow">
              <button className="chip" onClick={() => setPick(new Set(vols.filter((b) => !has(b)).map((b) => b.isbn)))}>전체 선택</button>
              <button className="chip" onClick={() => setPick(new Set())}>선택 해제</button>
            </div>
            <ul className="vols">
              {vols.map((b) => (
                <li key={b.isbn}>
                  <label className={has(b) ? 'owned' : ''}>
                    <input type="checkbox" disabled={has(b)} checked={has(b) || pick.has(b.isbn)} onChange={() => toggle(b.isbn)} />
                    <span>{b.vol}권</span>{has(b) && <small>있음</small>}
                  </label>
                </li>
              ))}
            </ul>
            <p className="muted small">검색으로 찾은 {vols.length}권이에요.</p>
            {missingVols(vols.map((b) => b.vol ?? 0).filter(Boolean)).length > 0 && (
              <div className="gaps">
                <p className="small">찾지 못한 권 · 누르면 그 권만 다시 검색해요(바코드로 찍어도 돼요)</p>
                <div className="chiprow">
                  {missingVols(vols.map((b) => b.vol ?? 0).filter(Boolean)).slice(0, 30).map((v) => (
                    <button key={v} className="chip" onClick={() => onSearch(`${book.series} ${v}`)}>{v}권</button>
                  ))}
                </div>
              </div>
            )}
            <button className="btn primary" disabled={!pick.size} onClick={() => addList(vols.filter((b) => pick.has(b.isbn)))}>선택한 {pick.size}권 추가</button>
          </>
        )}
      </div>
    </div>
  );
}

function Scanner({ onCode }: { onCode: (isbn: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [msg, setMsg] = useState('책 뒷면 바코드를 화면 가운데에 맞춰 주세요');
  useEffect(() => {
    let stream: MediaStream | null = null, stop = false;
    (async () => {
      try {
        const det = await getDetector();   // 아이폰은 여기서 인식기(약 1MB)를 처음 한 번 받는다
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } });
        if (!video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        while (!stop) {
          const codes = await det.detect(video.current).catch(() => []);
          const isbn = codes.map((c) => normalizeIsbn(c.rawValue)).find((x) => x && /^97[89]/.test(x));
          if (isbn) return onCode(isbn);
          await new Promise((r) => setTimeout(r, 250));
        }
      } catch { setMsg('카메라를 쓸 수 없어요. 권한을 확인하거나 ISBN을 입력해 주세요'); }
    })();
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, [onCode]);
  return (
    <div className="scanner">
      <video ref={video} playsInline muted />
      <p className="small">{msg}</p>
    </div>
  );
}
