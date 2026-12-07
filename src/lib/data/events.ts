'use client';
// 같이 읽기 이벤트: 권별 만화 컷 + 한 줄 코멘트 + 댓글·대댓글 + 공감
import type { Who } from './types';
import { supabaseBrowser } from '../supabase/client';

export type ReactKind = 'lol' | 'sob' | 'love' | 'wtf';
export const REACTS: { k: ReactKind; e: string; name: string }[] = [
  { k: 'lol', e: '😆', name: '웃김' }, { k: 'sob', e: '😢', name: '울컥' }, { k: 'love', e: '❤️', name: '최애' }, { k: 'wtf', e: '😳', name: '어이없' },
];
export interface ReadEvent {
  id: string; slug: string; title: string; author: string | null; series: string | null; vols: number; coverUrl: string | null; blurb: string | null;
  startsAt: number; endsAt: number; members: number; posts: number;
  /** 참여했으면 어디까지 읽었는지(스포일러 기준) */
  me: { readVol: number } | null;
  faces: Who[];
}
export interface Cut {
  id: string; eventId: string; vol: number; page: number | null; url: string; path: string; w: number; h: number; caption: string;
  spoiler: boolean; hidden: boolean; createdAt: number; user: Who; edited?: boolean;
  reacts: Record<ReactKind, number>; mine: ReactKind | null; comments: number;
}
export interface CutComment { id: string; postId: string; parentId: string | null; user: Who; body: string; deleted: boolean; createdAt: number; edited?: boolean }
/** 수상: cuts = 명장면 수집가(컷을 가장 많이 올림) · likes = 공감 부자(공감을 가장 많이 받음) · talks = 이야기꾼(댓글을 가장 많이 씀). 부문마다 3등까지 */
export type AwardKind = 'cuts' | 'likes' | 'talks';
export const AWARDS: { k: AwardKind; name: string; unit: string; icon: string }[] = [
  { k: 'cuts', name: '명장면 수집가', unit: '장', icon: '🎞️' }, { k: 'likes', name: '공감 부자', unit: '공감', icon: '💗' }, { k: 'talks', name: '이야기꾼', unit: '댓글', icon: '💬' },
];
export interface Award { kind: AwardKind; user: Who; n: number }
export interface NewCut { eventId: string; vol: number; page: number | null; caption: string; spoiler: boolean; blob: Blob; w: number; h: number }
export interface CutEdit { vol: number; page: number | null; caption: string; spoiler: boolean }
export interface EventsRepo {
  me(): Promise<string>;
  isAdmin(): Promise<boolean>;
  list(): Promise<ReadEvent[]>;
  get(slug: string): Promise<ReadEvent | null>;
  join(eventId: string, readVol: number): Promise<void>;
  setReadVol(eventId: string, readVol: number): Promise<void>;
  volCounts(eventId: string): Promise<Record<number, number>>;
  cuts(eventId: string, vol: number): Promise<Cut[]>;
  addCut(c: NewCut): Promise<void>;
  deleteCut(c: Cut): Promise<void>;
  editCut(id: string, e: CutEdit): Promise<void>;
  comments(postId: string): Promise<CutComment[]>;
  addComment(postId: string, body: string, parentId: string | null): Promise<void>;
  deleteComment(id: string): Promise<void>;
  editComment(id: string, body: string): Promise<void>;
  react(postId: string, kind: ReactKind | null): Promise<void>;
  report(postId: string, reason?: string): Promise<void>;
  hide(postId: string, hidden: boolean): Promise<void>;
  awards(eventId: string): Promise<Award[]>;
}

export type EventPhase = 'soon' | 'live' | 'ended';
export const eventPhase = (e: Pick<ReadEvent, 'startsAt' | 'endsAt'>, now = Date.now()): EventPhase => (now < e.startsAt ? 'soon' : now > e.endsAt ? 'ended' : 'live');
/** 진행 중 → 곧 시작 → 끝난 지 7일 안 순으로 배너 하나 */
export function bannerEvent(list: ReadEvent[], now = Date.now()) {
  const live = list.filter((e) => eventPhase(e, now) === 'live').sort((a, b) => a.endsAt - b.endsAt)[0];
  const soon = list.filter((e) => eventPhase(e, now) === 'soon' && e.startsAt - now < 14 * 864e5).sort((a, b) => a.startsAt - b.startsAt)[0];
  const recent = list.filter((e) => eventPhase(e, now) === 'ended' && now - e.endsAt < 7 * 864e5).sort((a, b) => b.endsAt - a.endsAt)[0];
  return live ?? soon ?? recent ?? null;
}
/** 컷 인기 점수: 공감 + 댓글×2 */
export const cutScore = (c: Cut) => Object.values(c.reacts).reduce((a, b) => a + b, 0) + c.comments * 2;
const emptyReacts = (): Record<ReactKind, number> => ({ lol: 0, sob: 0, love: 0, wtf: 0 });

// ---------------- 실서비스 ----------------
type R = Record<string, unknown>;
const who = (p: R | null | undefined): Who => ({ id: String(p?.id ?? ''), roomName: String(p?.room_name ?? '알 수 없음'), hair: Number(p?.hair ?? 0), outfit: Number(p?.outfit ?? 0) });
const toEvent = (r: R, me: R | undefined, faces: Who[]): ReadEvent => ({
  id: r.id as string, slug: r.slug as string, title: r.title as string, author: (r.author as string) ?? null, series: (r.series as string) ?? null,
  vols: r.vols as number, coverUrl: (r.cover_url as string) ?? null, blurb: (r.blurb as string) ?? null,
  startsAt: Date.parse(r.starts_at as string), endsAt: Date.parse(r.ends_at as string),
  members: ((r.event_members as { count: number }[] | undefined)?.[0]?.count) ?? 0, posts: ((r.event_posts as { count: number }[] | undefined)?.[0]?.count) ?? 0,
  me: me ? { readVol: me.read_vol as number } : null, faces,
});

export function liveEvents(): EventsRepo {
  const sb = supabaseBrowser();
  const uid = async () => { const { data } = await sb.auth.getUser(); if (!data.user) throw new Error('로그인이 필요해요'); return data.user.id; };
  const ok = <T,>(r: { data: T; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data; };
  const SEL = 'id,slug,title,author,series,vols,cover_url,blurb,starts_at,ends_at,event_members(count),event_posts(count)';
  const mine = async (ids: string[]) => {
    if (!ids.length) return new Map<string, R>();
    const me = await uid();
    const rows = ok(await sb.from('event_members').select('event_id,read_vol').eq('user_id', me).in('event_id', ids)) as R[];
    return new Map(rows.map((r) => [r.event_id as string, r]));
  };
  const sign = async (paths: string[]) => {
    if (!paths.length) return new Map<string, string>();
    const { data } = await sb.storage.from('event-cuts').createSignedUrls(paths, 3600);
    return new Map((data ?? []).map((d: { path: string | null; signedUrl: string }) => [d.path ?? '', d.signedUrl]));
  };
  // edited_at(고치기 마이그레이션) 전이면 그 칸 없이 다시 읽는다
  const withEdited = async (q: (cols: string) => PromiseLike<{ data: unknown; error: { message: string } | null }>, cols: string) => {
    const r = await q(cols + ',edited_at');
    return ok(r.error && /edited_at/.test(r.error.message) ? await q(cols) : r);
  };
  return {
    me: uid,
    async isAdmin() { const me = await uid(); const r = ok(await sb.from('event_admins').select('user_id').eq('user_id', me)) as R[]; return r.length > 0; },
    async list() {
      const rows = ok(await sb.from('events').select(SEL).order('starts_at', { ascending: false }).limit(30)) as R[];
      const m = await mine(rows.map((r) => r.id as string));
      return rows.map((r) => toEvent(r, m.get(r.id as string), []));
    },
    async get(slug) {
      const r = ok(await sb.from('events').select(SEL).eq('slug', slug).maybeSingle()) as R | null;
      if (!r) return null;
      const [m, faces] = await Promise.all([
        mine([r.id as string]),
        sb.from('event_members').select('user:profiles!event_members_user_id_fkey(id,room_name,hair,outfit)').eq('event_id', r.id).order('joined_at', { ascending: false }).limit(8),
      ]);
      return toEvent(r, m.get(r.id as string), ((faces.data ?? []) as R[]).map((x) => who(x.user as R)));
    },
    // upsert(INSERT … ON CONFLICT DO UPDATE)는 event_id 칸까지 고치려 해서 권한에 막힌다 → 넣어 보고, 이미 있으면 읽은 권만 고친다
    async join(eventId, readVol) {
      const r = await sb.from('event_members').insert({ event_id: eventId, read_vol: readVol });
      if (r.error?.code === '23505') { const me = await uid(); ok(await sb.from('event_members').update({ read_vol: readVol }).eq('event_id', eventId).eq('user_id', me)); }
      else if (r.error) throw new Error(r.error.message);
    },
    async setReadVol(eventId, readVol) { const me = await uid(); ok(await sb.from('event_members').update({ read_vol: readVol }).eq('event_id', eventId).eq('user_id', me)); },
    async volCounts(eventId) {
      const rows = ok(await sb.from('event_posts').select('vol').eq('event_id', eventId).eq('hidden', false).limit(5000)) as R[];
      const out: Record<number, number> = {};
      rows.forEach((r) => { out[r.vol as number] = (out[r.vol as number] ?? 0) + 1; });
      return out;
    },
    async cuts(eventId, vol) {
      const me = await uid();
      const rows = await withEdited((cols) => sb.from('event_posts').select(cols)
        .eq('event_id', eventId).eq('vol', vol).order('created_at', { ascending: false }).limit(200),
        'id,event_id,vol,page,image_path,w,h,caption,spoiler,hidden,created_at,user:profiles!event_posts_user_id_fkey(id,room_name,hair,outfit),event_reacts(kind,user_id),event_comments(count)') as R[];
      const urls = await sign(rows.map((r) => r.image_path as string));
      return rows.map((r): Cut => {
        const reacts = emptyReacts(), rs = r.event_reacts as { kind: ReactKind; user_id: string }[];
        rs.forEach((x) => { reacts[x.kind]++; });
        const my = rs.find((x) => x.user_id === me)?.kind ?? null;
        return {
          id: r.id as string, eventId: r.event_id as string, vol: r.vol as number, page: (r.page as number) ?? null, path: r.image_path as string,
          url: String(urls.get(r.image_path as string) ?? ''), w: r.w as number, h: r.h as number, caption: r.caption as string, spoiler: !!r.spoiler, hidden: !!r.hidden,
          createdAt: Date.parse(r.created_at as string), user: who(r.user as R), reacts, mine: my, edited: !!r.edited_at,
          comments: ((r.event_comments as { count: number }[])?.[0]?.count) ?? 0,
        };
      });
    },
    async addCut(c) {
      const me = await uid(), path = `${c.eventId}/${me}/${crypto.randomUUID()}.webp`;
      const up = await sb.storage.from('event-cuts').upload(path, c.blob, { contentType: c.blob.type || 'image/webp', upsert: false });
      if (up.error) throw new Error(up.error.message);
      const ins = await sb.from('event_posts').insert({ event_id: c.eventId, vol: c.vol, page: c.page, image_path: path, w: c.w, h: c.h, caption: c.caption, spoiler: c.spoiler });
      if (ins.error) { await sb.storage.from('event-cuts').remove([path]); throw new Error(ins.error.message); }
    },
    async deleteCut(c) { ok(await sb.from('event_posts').delete().eq('id', c.id)); await sb.storage.from('event-cuts').remove([c.path]); },
    async comments(postId) {
      const rows = await withEdited((cols) => sb.from('event_comments').select(cols).eq('post_id', postId).order('created_at').limit(500),
        'id,post_id,parent_id,body,deleted,created_at,user:profiles!event_comments_user_id_fkey(id,room_name,hair,outfit)') as R[];
      return rows.map((r) => ({ id: r.id as string, postId: r.post_id as string, parentId: (r.parent_id as string) ?? null, user: who(r.user as R),
        body: r.body as string, deleted: !!r.deleted, createdAt: Date.parse(r.created_at as string), edited: !!r.edited_at }));
    },
    async addComment(postId, body, parentId) { ok(await sb.from('event_comments').insert({ post_id: postId, body, parent_id: parentId })); },
    async deleteComment(id) { ok(await sb.from('event_comments').update({ deleted: true }).eq('id', id)); },
    async editCut(id, e) { ok(await sb.from('event_posts').update({ vol: e.vol, page: e.page, caption: e.caption, spoiler: e.spoiler }).eq('id', id)); },
    async editComment(id, body) { ok(await sb.from('event_comments').update({ body }).eq('id', id)); },
    async react(postId, kind) {
      const me = await uid();
      if (kind) {   // 위와 같은 이유로 upsert 대신: 넣어 보고, 이미 있으면 종류만 바꾼다
        const r = await sb.from('event_reacts').insert({ post_id: postId, kind });
        if (r.error?.code === '23505') ok(await sb.from('event_reacts').update({ kind }).eq('post_id', postId).eq('user_id', me));
        else if (r.error) throw new Error(r.error.message);
      }
      else ok(await sb.from('event_reacts').delete().eq('post_id', postId).eq('user_id', me));
    },
    async report(postId, reason) { const r = await sb.from('event_reports').insert({ post_id: postId, reason: reason ?? null }); if (r.error && r.error.code !== '23505') throw new Error(r.error.message); },
    async hide(postId, hidden) { ok(await sb.from('event_posts').update({ hidden }).eq('id', postId)); },
    async awards(eventId) {
      const rows = ok(await sb.rpc('event_awards', { p_event: eventId })) as R[];
      return (rows ?? []).map((r) => ({ kind: r.kind as AwardKind, n: r.n as number, user: { id: r.user_id as string, roomName: r.room_name as string, hair: r.hair as number, outfit: r.outfit as number } }));
    },
  };
}

// ---------------- 데모(이 브라우저에만) ----------------
const DKEY = 'seojae-demo-events';
interface DState {
  events: Omit<ReadEvent, 'members' | 'posts' | 'me' | 'faces'>[];
  members: { eventId: string; user: Who; readVol: number; at: number }[];
  posts: (Omit<Cut, 'reacts' | 'mine' | 'comments'>)[];
  comments: CutComment[];
  reacts: { postId: string; userId: string; kind: ReactKind }[];
}
const F1: Who = { id: 'demo-friend-1', roomName: '새벽서가', hair: 4, outfit: 4 }, F2: Who = { id: 'demo-friend-2', roomName: '만화방 주인', hair: 6, outfit: 2 };
/** 데모용 '만화 컷' 자리 그림(망점 + 말풍선) */
function sampleCut(label: string, hue: number) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="420"><defs><pattern id="d" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="1.6" fill="hsl(${hue},20%,70%)"/></pattern></defs>
<rect width="600" height="420" fill="#fff"/><rect width="600" height="420" fill="url(#d)"/><rect x="6" y="6" width="588" height="408" fill="none" stroke="#222" stroke-width="8"/>
<ellipse cx="420" cy="110" rx="140" ry="60" fill="#fff" stroke="#222" stroke-width="5"/><text x="420" y="120" font-size="30" text-anchor="middle" font-family="sans-serif">${label}</text>
<path d="M120 380 Q200 200 300 380" fill="hsl(${hue},40%,40%)" stroke="#222" stroke-width="5"/><circle cx="210" cy="190" r="70" fill="#fff" stroke="#222" stroke-width="6"/></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}
function dseed(): DState {
  const t = Date.now(), id = 'demo-nana';
  const base = { eventId: id, page: null, path: '', w: 600, h: 420, spoiler: false, hidden: false };
  return {
    events: [{ id, slug: 'nana', title: '「나나」 같이 보기', author: '야자와 아이', series: '나나', vols: 21, coverUrl: null,
      blurb: '두 나나의 이야기를 권별로 같이 읽어요. 재미있던 컷에 한 줄을 달아 주세요.', startsAt: t - 2 * 864e5, endsAt: t + 12 * 864e5 }],
    members: [{ eventId: id, user: F1, readVol: 8, at: t - 864e5 }, { eventId: id, user: F2, readVol: 21, at: t - 2 * 864e5 }],
    posts: [
      { ...base, id: 'p1', vol: 1, page: 42, url: sampleCut('707호!', 350), caption: '두 나나가 처음 같은 방을 쓰기로 하는 장면… 여기서 이미 울컥', createdAt: t - 5 * 36e5, user: F1 },
      { ...base, id: 'p2', vol: 1, url: sampleCut('렌?!', 210), caption: '렌 등장할 때 배경 톤 처리 미쳤다', createdAt: t - 3 * 36e5, user: F2 },
      { ...base, id: 'p3', vol: 2, url: sampleCut('하치~', 40), caption: '하치의 이 표정 ㅋㅋㅋ', createdAt: t - 2 * 36e5, user: F2 },
      { ...base, id: 'p4', vol: 1, url: sampleCut('…', 0), caption: '결정적 장면이라 가렸어요', spoiler: true, createdAt: t - 36e5, user: F1 },
    ],
    comments: [
      { id: 'c1', postId: 'p1', parentId: null, user: F2, body: '707호 처음 들어갈 때 그 설렘 ㅠㅠ', deleted: false, createdAt: t - 4 * 36e5 },
      { id: 'c2', postId: 'p1', parentId: 'c1', user: F1, body: '맞아요 그 창문 컷까지 같이 올릴 걸 그랬어요', deleted: false, createdAt: t - 3.5 * 36e5 },
    ],
    reacts: [{ postId: 'p1', userId: F2.id, kind: 'sob' }, { postId: 'p3', userId: F1.id, kind: 'lol' }, { postId: 'p2', userId: F1.id, kind: 'wtf' }],
  };
}
export function demoEvents(): EventsRepo {
  const read = (): DState => {
    try { const v = JSON.parse(localStorage.getItem(DKEY) ?? 'null'); if (v) return v; } catch { /* 새로 */ }
    const s = dseed(); localStorage.setItem(DKEY, JSON.stringify(s)); return s;   // 예시를 저장해 두어 다시 열어도 같게
  };
  const save = (f: (s: DState) => void) => { const s = read(); f(s); localStorage.setItem(DKEY, JSON.stringify(s)); };
  const meWho = (): Who => { try { const p = JSON.parse(localStorage.getItem('seojae-demo-v1') ?? '{}').profile; return { id: 'demo', roomName: p?.roomName ?? '나의 서재', hair: p?.hair ?? 1, outfit: p?.outfit ?? 0 }; } catch { return { id: 'demo', roomName: '나의 서재', hair: 1, outfit: 0 }; } };
  const full = (s: DState, e: DState['events'][number]): ReadEvent => {
    const ms = s.members.filter((m) => m.eventId === e.id), me = ms.find((m) => m.user.id === 'demo');
    return { ...e, members: ms.length, posts: s.posts.filter((p) => p.eventId === e.id && !p.hidden).length, me: me ? { readVol: me.readVol } : null,
      faces: ms.sort((a, b) => b.at - a.at).slice(0, 8).map((m) => m.user) };
  };
  return {
    async me() { return 'demo'; },
    async isAdmin() { return true; },     // 데모에선 숨기기도 해 볼 수 있게
    async list() { const s = read(); return s.events.map((e) => full(s, e)); },
    async get(slug) { const s = read(), e = s.events.find((x) => x.slug === slug); return e ? full(s, e) : null; },
    async join(eventId, readVol) { save((s) => { s.members = s.members.filter((m) => !(m.eventId === eventId && m.user.id === 'demo')); s.members.push({ eventId, user: meWho(), readVol, at: Date.now() }); }); },
    async setReadVol(eventId, readVol) { save((s) => { const m = s.members.find((x) => x.eventId === eventId && x.user.id === 'demo'); if (m) m.readVol = readVol; }); },
    async volCounts(eventId) { const out: Record<number, number> = {}; read().posts.filter((p) => p.eventId === eventId && !p.hidden).forEach((p) => { out[p.vol] = (out[p.vol] ?? 0) + 1; }); return out; },
    async cuts(eventId, vol) {
      const s = read();
      return s.posts.filter((p) => p.eventId === eventId && p.vol === vol && (!p.hidden || p.user.id === 'demo')).sort((a, b) => b.createdAt - a.createdAt).map((p): Cut => {
        const reacts = emptyReacts(), rs = s.reacts.filter((r) => r.postId === p.id);
        rs.forEach((r) => { reacts[r.kind]++; });
        const mine = rs.find((r) => r.userId === 'demo')?.kind ?? null;
        return { ...p, reacts, mine, comments: s.comments.filter((c) => c.postId === p.id).length };
      });
    },
    async addCut(c) {
      const url = await new Promise<string>((ok, bad) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.onerror = bad; fr.readAsDataURL(c.blob); });
      save((s) => { s.posts.push({ id: crypto.randomUUID(), eventId: c.eventId, vol: c.vol, page: c.page, url, path: '', w: c.w, h: c.h, caption: c.caption, spoiler: c.spoiler, hidden: false, createdAt: Date.now(), user: meWho() }); });
    },
    async deleteCut(c) { save((s) => { s.posts = s.posts.filter((p) => p.id !== c.id); s.comments = s.comments.filter((x) => x.postId !== c.id); }); },
    async comments(postId) { return read().comments.filter((c) => c.postId === postId).sort((a, b) => a.createdAt - b.createdAt); },
    async addComment(postId, body, parentId) {
      save((s) => {
        if (parentId && s.comments.find((c) => c.id === parentId)?.parentId) throw new Error('답글에는 답글을 달 수 없어요(@이름으로 이어 써 주세요)');
        s.comments.push({ id: crypto.randomUUID(), postId, parentId, user: meWho(), body, deleted: false, createdAt: Date.now() });
      });
    },
    async deleteComment(id) { save((s) => { const c = s.comments.find((x) => x.id === id); if (c) c.deleted = true; }); },
    async editCut(id, e) { save((s) => { const p = s.posts.find((x) => x.id === id); if (p) Object.assign(p, e, { edited: true }); }); },
    async editComment(id, body) { save((s) => { const c = s.comments.find((x) => x.id === id); if (c && !c.deleted) Object.assign(c, { body, edited: true }); }); },
    async react(postId, kind) { save((s) => { s.reacts = s.reacts.filter((r) => !(r.postId === postId && r.userId === 'demo')); if (kind) s.reacts.push({ postId, userId: 'demo', kind }); }); },
    async report() { /* 데모: 기록만 */ },
    async hide(postId, hidden) { save((s) => { const p = s.posts.find((x) => x.id === postId); if (p) p.hidden = hidden; }); },
    async awards(eventId) {
      const s = read(), posts = s.posts.filter((p) => p.eventId === eventId && !p.hidden), byId = new Map(posts.map((p) => [p.id, p]));
      const users = new Map<string, Who>(); const tally = () => new Map<string, { n: number; last: number }>();
      const T: Record<AwardKind, Map<string, { n: number; last: number }>> = { cuts: tally(), likes: tally(), talks: tally() };
      const bump = (k: AwardKind, u: Who, t: number) => { users.set(u.id, u); const x = T[k].get(u.id) ?? { n: 0, last: 0 }; T[k].set(u.id, { n: x.n + 1, last: Math.max(x.last, t) }); };
      posts.forEach((p) => bump('cuts', p.user, p.createdAt));
      s.reacts.forEach((r) => { const p = byId.get(r.postId); if (p && r.userId !== p.user.id) bump('likes', p.user, p.createdAt); });
      s.comments.forEach((c) => { if (byId.has(c.postId) && !c.deleted) bump('talks', c.user, c.createdAt); });
      return (['cuts', 'likes', 'talks'] as AwardKind[]).flatMap((k) => [...T[k]].sort((a, b) => b[1].n - a[1].n || a[1].last - b[1].last).slice(0, 3)
        .map(([id, v]) => ({ kind: k, n: v.n, user: users.get(id)! })));
    },
  };
}
