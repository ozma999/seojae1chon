'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { shelfTitle } from '@/lib/room/stats';
import type { BookInfo } from '@/lib/books/nl';
import type { AddMethod, LibraryEntry, Profile, Repo } from '@/lib/data/types';
import { demoRepo } from '@/lib/data/demo';
import { liveRepo } from '@/lib/data/live';
import { isLive } from '@/lib/supabase/env';
import { defaultLook } from '@/lib/room/look';
import type { ArtManifest, RoomBook, Tod } from '@/lib/room/types';
import { pickLevel } from '@/lib/room/logic';
import { expandSets } from '@/lib/books/custom';
import { seasonPing } from '@/lib/data/season';
import { supabaseBrowser } from '@/lib/supabase/client';

/**
 * 지난번에 받은 내 서재(프로필 + 책 목록)를 이 기기에 둔다. 다음에 열 때 먼저 그것으로 바로 그리고(0.1초 안),
 * 서버에서 새로 받으면 바꿔 끼운다. 로그인한 사람이 다르면 쓰지 않는다. (실서비스 모드만 — 데모는 원래 이 기기 저장)
 */
const CACHE_KEY = 'seojae-cache-v1';
interface Cached { uid: string; at: number; profile: Profile; entries: LibraryEntry[] }
const readCache = (): Cached | null => { try { return JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null'); } catch { return null; } };
const writeCache = (c: Cached) => { try { localStorage.setItem(CACHE_KEY, JSON.stringify(c)); } catch { /* 저장 공간이 모자라면 생략 */ } };

/** 서버 저장 전 화면에 먼저 보여줄 항목 */
const tempEntry = (b: BookInfo, method: AddMethod): LibraryEntry => ({
  ...b, id: `tmp-${b.isbn}-${b.format}`, userGenre: null, verified: method === 'barcode' || method === 'photo', method,
  comment: null, bragAt: null, bragText: null, look: null, addedAt: Date.now(),
});
export const toRoomBook = (e: LibraryEntry): RoomBook => ({
  id: e.id, title: e.title, pages: e.pages, hardcover: e.hardcover, size: e.size, format: e.format, genre: e.genre,
  series: e.series, vol: e.vol, look: e.look ?? defaultLook(e.isbn), bragAt: e.bragAt,
});

interface Ctx {
  mode: Repo['mode'];
  /** 서재산책·초대 등 화면별 호출용 */
  repo: Repo;
  ready: boolean;
  error: string | null;
  profile: Profile | null;
  entries: LibraryEntry[];
  roomBooks: RoomBook[];
  tod: Tod | null;
  /** 지금 방 단계의 자랑 책장 칸 수 */
  bragSlots: number;
  setTod: (t: Tod | null) => void;
  toast: string | null;
  /** 알림 옆 버튼(예: 되돌리기) */
  toastAction: { label: string; run: () => void } | null;
  /** 뒤에서 진행 중인 작업(시리즈 꽂기 등) */
  jobs: { id: number; label: string }[];
  say: (msg: string, action?: { label: string; run: () => void }) => void;
  reload: () => Promise<void>;
  lookup: Repo['lookup'];
  add: (b: BookInfo, method: AddMethod, format?: 'paper' | 'ebook') => Promise<LibraryEntry>;
  addMany: (books: BookInfo[], method: AddMethod) => Promise<LibraryEntry[]>;
  remove: (id: string) => Promise<void>;
  updateEntry: Repo['updateEntry'];
  updateProfile: Repo['updateProfile'];
  /** 새 소식: 읽지 않은 방명록 · 받은 일촌 신청 */
  news: { guest: number; requests: number; forest: number };
  refreshNews: () => void;
}
const LibraryCtx = createContext<Ctx | null>(null);
export const useLibrary = () => {
  const c = useContext(LibraryCtx);
  if (!c) throw new Error('LibraryProvider missing');
  return c;
};

export function LibraryProvider({ children }: { children: React.ReactNode }) {
  const repo = useMemo<Repo>(() => (isLive() ? liveRepo() : demoRepo()), []);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [entries, setEntries] = useState<LibraryEntry[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tod, setTod] = useState<Tod | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [toastAction, setToastAction] = useState<{ label: string; run: () => void } | null>(null);
  const [jobs, setJobs] = useState<{ id: number; label: string }[]>([]);
  const jobSeq = useRef(0);
  const [art, setArt] = useState<ArtManifest | null>(null);
  useEffect(() => { fetch('/art/manifest.json').then((r) => r.json()).then(setArt, () => {}); }, []);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const say = useCallback((m: string, action?: { label: string; run: () => void }) => {
    setToast(m); setToastAction(action ?? null);
    clearTimeout(timer.current);
    // 버튼이 있으면 누를 시간을 더 준다
    timer.current = setTimeout(() => { setToast(null); setToastAction(null); }, action ? 5000 : 2400);
  }, []);
  const reload = useCallback(async () => {
    try {
      const d = await repo.load();
      setProfile(d.profile);
      setEntries(d.entries);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReady(true);
    }
  }, [repo]);
  useEffect(() => {
    let alive = true, fresh = false;
    // 1) 이 기기에 둔 지난번 서재로 바로(세션의 사용자와 같을 때만)
    if (repo.mode === 'live') {
      const c = readCache();
      if (c) supabaseBrowser().auth.getSession().then(({ data }: { data: { session: { user: { id: string } } | null } }) => {
        if (alive && !fresh && data.session?.user.id === c.uid) { setProfile(c.profile); setEntries(c.entries); setReady(true); }
      }, () => {});
    }
    // 2) 서버에서 새로 받아 바꿔 끼운다
    repo.load().then(
      (d) => { if (alive) { fresh = true; setProfile(d.profile); setEntries(d.entries); setReady(true); } },
      (e: Error) => { if (alive) { fresh = true; if (!readCache()) setError(e.message); setReady(true); } },
    );
    return () => { alive = false; };
  }, [repo]);
  // 바뀔 때마다(책 추가·꾸미기 등) 기기에 둔 서재도 새로(조금 모아서)
  useEffect(() => {
    if (repo.mode !== 'live' || !ready || !profile) return;
    const t = setTimeout(() => writeCache({ uid: profile.id, at: Date.now(), profile, entries: entries.filter((e) => !e.id.startsWith('tmp')) }), 800);
    return () => clearTimeout(t);
  }, [repo.mode, ready, profile, entries]);

  // 장르를 모르는 책(카카오 결과 등)은 뒤에서 장르를 정해 달라고 한 번씩 부탁한다(규칙 → AI). 바뀌면 다시 읽는다
  const tried = useRef(new Set<string>());
  useEffect(() => {
    if (repo.mode !== 'live' || !ready) return;
    const isbns = entries.filter((e) => e.genreSource === 'default' && !e.userGenre && !e.id.startsWith('tmp') && !tried.current.has(e.isbn)).map((e) => e.isbn);
    if (!isbns.length) return;
    const t = setTimeout(() => {
      isbns.forEach((i) => tried.current.add(i));
      fetch('/api/books/classify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ isbns }) })
        .then((r) => r.json()).then((j: { updated?: number }) => { if (j.updated) reload(); }, () => {});
    }, 3000);
    return () => clearTimeout(t);
  }, [repo.mode, ready, entries, reload]);

  // 칭호가 바뀌면 서재산책 목록에 보이도록 저장(조용히, 실패해도 무시 — 마이그레이션 전일 수 있다)
  const title = useMemo(() => (ready && profile ? shelfTitle(entries.filter((e) => !e.id.startsWith('tmp'))) : null), [ready, profile, entries]);
  useEffect(() => {
    if (repo.mode !== 'live' || !title || !profile || profile.title === title) return;
    const t = setTimeout(() => { repo.updateProfile({ title }).then(() => setProfile((p) => p && { ...p, title }), () => {}); }, 2000);
    return () => clearTimeout(t);
  }, [repo, title, profile]);

  // 새 소식(2분마다, 화면이 보일 때만)
  const [news, setNews] = useState({ guest: 0, requests: 0, forest: 0 });
  const refreshNews = useCallback(() => {
    if (repo.mode !== 'live') return;
    Promise.all([repo.unreadGuestbook(), repo.ilchonRequests(), repo.forest().catch(() => null)]).then(([g, r, f]) => {
      // 도서관숲: 반납일이 내일까지인(또는 지난) 내 대여
      const soon = (f?.books ?? []).flatMap((b) => b.out).filter((l) => l.user.id === profile?.id && l.dueAt - Date.now() < 2 * 864e5).length;
      setNews({ guest: g, requests: r.length, forest: soon });
    }, () => {});
  }, [repo, profile?.id]);
  useEffect(() => {
    if (!ready) return;
    queueMicrotask(refreshNews);
    const id = setInterval(() => { if (!document.hidden) refreshNews(); }, 120000);
    return () => clearInterval(id);
  }, [ready, refreshNews]);

  const roomBooks = useMemo(() => entries.map(toRoomBook), [entries]);
  const value: Ctx = {
    mode: repo.mode, repo, ready, jobs, error, profile, entries, tod, setTod, toast, toastAction, say, reload, news, refreshNews,
    roomBooks,
    bragSlots: useMemo(() => (art ? art.levels[pickLevel(art, roomBooks).li].brag.reduce((a, b) => a + b[2], 0) : 3), [art, roomBooks]),
    lookup: repo.lookup,
    // 화면에는 바로 꽂고(임시 항목), 서버 저장은 뒤에서. 실패하면 되돌리고 알린다
    add: async (b, method, format) => {
      const tmp = tempEntry({ ...b, format: format ?? b.format }, method);
      setEntries((x) => [...x, tmp]);
      try {
        const e = await repo.add(b, { method, format });
        setEntries((x) => x.map((y) => (y.id === tmp.id ? e : y)));
        seasonPing(say, 2600);   // 12월: '책 꽂기' 오너먼트(꽂았어요 알림 뒤에)
        return e;
      } catch (err) {
        setEntries((x) => x.filter((y) => y.id !== tmp.id));
        throw err;
      }
    },
    addMany: async (input, method) => {
      const books = expandSets(input);   // 세트 상품은 권수만큼
      const temps = books.map((b) => tempEntry(b, method));
      setEntries((x) => [...x, ...temps.filter((t) => !x.some((y) => y.isbn === t.isbn && y.format === t.format))]);
      const id = ++jobSeq.current;
      setJobs((j) => [...j, { id, label: `${books.length}권 꽂는 중` }]);
      try {
        const es = await repo.addMany(books, { method });
        const tmpIds = new Set(temps.map((t) => t.id));
        setEntries((x) => [...x.filter((y) => !tmpIds.has(y.id) && !es.some((e) => e.id === y.id)), ...es]);
        if (es.length) seasonPing(say, 2600);
        return es;
      } catch (err) {
        const tmpIds = new Set(temps.map((t) => t.id));
        setEntries((x) => x.filter((y) => !tmpIds.has(y.id)));
        throw err;
      } finally {
        setJobs((j) => j.filter((x) => x.id !== id));
      }
    },
    remove: async (id) => { await repo.remove(id); setEntries((x) => x.filter((e) => e.id !== id)); },
    updateEntry: async (id, patch) => {
      await repo.updateEntry(id, patch);
      setEntries((x) => x.map((e) => (e.id === id ? { ...e, ...patch, genre: 'userGenre' in patch ? patch.userGenre ?? e.genre : e.genre } : e)));
    },
    updateProfile: async (patch) => {
      await repo.updateProfile(patch);
      setProfile((p) => (p ? { ...p, ...patch } : p));
    },
  };
  return <LibraryCtx.Provider value={value}>{children}</LibraryCtx.Provider>;
}
