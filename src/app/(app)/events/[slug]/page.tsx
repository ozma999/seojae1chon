'use client';
import Link from 'next/link';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { useLibrary } from '@/components/LibraryProvider';
import { Splash } from '@/components/Splash';
import { AvatarThumb } from '@/components/AvatarThumb';
import { ago } from '@/components/Guestbook';
import { dday, md, useEvents } from '@/components/events/useEvents';
import { AWARDS, REACTS, cutScore, eventPhase, type Award, type Cut, type CutComment, type ReactKind, type ReadEvent } from '@/lib/data/events';
import { cutBlob, loadPicked, sizeOf, type Crop } from '@/lib/cutimage';
import { seriesKey } from '@/lib/books/series';
import type { ForestBook } from '@/lib/data/types';

// slug는 요청 때 정해지므로 Suspense 안에서 읽는다(cacheComponents)
export default function EventPage() {
  return <Suspense fallback={<Splash label="같이 읽기를 여는 중" />}><EventView /></Suspense>;
}

function EventView() {
  const { slug } = useParams<{ slug: string }>();
  const { repo, say } = useLibrary();
  const er = useEvents();
  const [ev, setEv] = useState<ReadEvent | null | undefined>(undefined);
  const [admin, setAdmin] = useState(false);
  const [vol, setVol] = useState(1);
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [cuts, setCuts] = useState<Cut[] | null>(null);
  const [sort, setSort] = useState<'hot' | 'new'>('hot');
  const [open, setOpen] = useState<Cut | null>(null);
  const [upload, setUpload] = useState(false);
  const [join, setJoin] = useState(false);
  const [peek, setPeek] = useState<number | null>(null);          // 안 읽은 권을 그래도 볼지 묻는 중
  const [shown, setShown] = useState<Set<string>>(new Set());     // 가린 컷 중 펼친 것
  const [forest, setForest] = useState<ForestBook[]>([]);
  const [awards, setAwards] = useState<Award[]>([]);
  const first = useRef(true);

  const loadEv = useCallback(async () => {
    const e = await er.get(slug);
    setEv(e);
    if (e && first.current) { first.current = false; setVol(Math.min(e.vols, Math.max(1, e.me?.readVol || 1))); }
    if (e) { er.volCounts(e.id).then(setCounts, () => {}); er.awards(e.id).then(setAwards, () => {}); }
    return e;
  }, [er, slug]);
  useEffect(() => { queueMicrotask(() => { loadEv().catch((x: Error) => { setEv(null); say(x.message); }); er.isAdmin().then(setAdmin, () => {}); }); }, [loadEv, er, say]);
  const loadCuts = useCallback(() => { if (ev) er.cuts(ev.id, vol).then(setCuts, (x: Error) => say(x.message)); }, [er, ev, vol, say]);
  useEffect(() => { queueMicrotask(() => { setCuts(null); loadCuts(); }); }, [loadCuts]);
  // 도서관숲에 이 시리즈가 있으면 권별 대여 현황
  useEffect(() => {
    if (!ev?.series) return;
    const k = seriesKey(ev.series);
    repo.forest().then((f) => setForest((f?.books ?? []).filter((b) => b.series && seriesKey(b.series) === k)), () => {});
  }, [repo, ev?.series]);

  const sorted = useMemo(() => (cuts ? [...cuts].sort((a, b) => (sort === 'hot' ? cutScore(b) - cutScore(a) || b.createdAt - a.createdAt : b.createdAt - a.createdAt)) : null), [cuts, sort]);
  if (ev === undefined) return <Splash label="같이 읽기를 여는 중" />;
  if (ev === null) return <div className="pad"><h1 className="h">같이 읽기</h1><p className="muted">이벤트를 찾지 못했어요. 아직 준비 중이거나 주소가 바뀌었을 수 있어요.</p></div>;

  const ph = eventPhase(ev), member = !!ev.me, readVol = ev.me?.readVol ?? 0;
  const locked = (v: number) => member && v > readVol;
  const canPost = member && (ph === 'live' || admin);
  const pickVol = (v: number) => { if (locked(v) && v !== vol) setPeek(v); else { setPeek(null); setVol(v); } };
  const fv = forest.filter((b) => b.vol === vol), freeN = fv.reduce((a, b) => a + Math.max(0, b.copies - b.out.length), 0);
  const nextDue = fv.flatMap((b) => b.out).sort((a, b) => a.dueAt - b.dueAt)[0];
  const status = ph === 'soon' ? `${md(ev.startsAt)} 시작 · D-${dday(ev.startsAt)}` : ph === 'live' ? `진행 중 · ${md(ev.endsAt)}까지 D-${Math.max(0, dday(ev.endsAt))}` : `${md(ev.endsAt)}에 끝났어요`;

  return (
    <div className="event">
      <header className="evhead pad">
        <Link href="/room" className="back" aria-label="서재로">‹</Link>
        <div className="evcover" aria-hidden>{ev.coverUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={ev.coverUrl} alt="" /> : <b>{(ev.series ?? ev.title).replace(/[「」]/g, '')}</b>}</div>
        <div className="evmeta">
          <h1>{ev.title}</h1>
          <p className="small muted">{ev.author ? `${ev.author} · ` : ''}{ev.vols}권 · {status}</p>
          <div className="faces">
            {ev.faces.slice(0, 6).map((f) => <AvatarThumb key={f.id} hair={f.hair} outfit={f.outfit} scale={0.6} />)}
            <span className="small muted">{ev.members}명 참여 · 컷 {ev.posts}장</span>
          </div>
          {member ? (
            <p className="small evprog">나는 <b>{readVol ? `${readVol}권` : '아직 시작 전'}</b>까지 읽었어요 <button className="link inline" onClick={() => setJoin(true)}>바꾸기</button></p>
          ) : (
            <button className="btn primary sm" onClick={() => setJoin(true)}>{ph === 'soon' ? '미리 참여하기' : '참여하기'}</button>
          )}
        </div>
      </header>
      {ev.blurb && <p className="pad small evblurb">{ev.blurb}</p>}
      {(ph === 'ended' || awards.length > 0) && <Awards awards={awards} ended={ph === 'ended'} endsAt={ev.endsAt} />}
      {forest.length > 0 && (
        <Link href="/forest" className="evforest pad small">🌳 도서관숲 {vol}권 · {fv.length ? (freeN > 0 ? `대여 가능 ${freeN}권` : `대여 중${nextDue ? ` (${md(nextDue.dueAt)} 반납)` : ''}`) : '없어요'} · 전체 {forest.length}권</Link>
      )}
      <div className="voltabs" role="tablist" aria-label="권">
        {Array.from({ length: ev.vols }, (_, i) => i + 1).map((v) => (
          <button key={v} role="tab" aria-selected={v === vol} className={locked(v) ? 'locked' : ''} onClick={() => pickVol(v)}>
            {v}권{locked(v) ? ' 🔒' : counts[v] ? <small>{counts[v]}</small> : null}
          </button>
        ))}
      </div>
      {peek !== null && (
        <div className="peek pad small">
          <span>{peek}권은 아직 안 읽은 권이에요. 내용이 보일 수 있어요.</span>
          <button className="chip sm" onClick={() => { setVol(peek); setPeek(null); }}>그래도 보기</button>
          <button className="chip sm" onClick={() => setPeek(null)}>그만두기</button>
        </div>
      )}
      <div className="evsort pad small">
        <span role="group" aria-label="정렬">
          <button className={sort === 'hot' ? 'on' : ''} onClick={() => setSort('hot')}>인기</button> · <button className={sort === 'new' ? 'on' : ''} onClick={() => setSort('new')}>최신</button>
        </span>
        <span className="muted">{vol}권 컷 {cuts?.length ?? '–'}장</span>
      </div>
      {!sorted ? <p className="pad muted small">컷을 불러오는 중…</p> : sorted.length === 0 ? (
        <div className="pad evempty">
          <p><b>{vol}권의 첫 컷을 올려 주세요</b></p>
          <p className="small muted">재미있던 칸 하나를 잘라 올리고, 왜 좋았는지 한 줄을 달면 돼요.</p>
        </div>
      ) : (
        <div className="cutgrid pad">
          {sorted.map((c) => {
            const veil = c.spoiler && !shown.has(c.id);
            const top = REACTS.filter((r) => c.reacts[r.k] > 0).sort((a, b) => c.reacts[b.k] - c.reacts[a.k]).slice(0, 2);
            return (
              <button key={c.id} className={'cut' + (c.hidden ? ' hid' : '')} onClick={() => (veil ? setShown((s) => new Set(s).add(c.id)) : setOpen(c))}>
                {/* eslint-disable-next-line @next/next/no-img-element -- 회원만 보는 서명 주소 이미지 */}
                <img src={c.url} alt="" className={veil ? 'veil' : ''} style={{ aspectRatio: `${c.w} / ${c.h}` }} loading="lazy" draggable={false} onContextMenu={(e) => e.preventDefault()} />
                {veil && <span className="veiltx">결정적 장면 · 눌러서 보기</span>}
                <span className="cap">{c.caption}</span>
                <span className="cmeta">{c.user.roomName}{c.page ? ` · ${c.page}쪽` : ''}{top.map((r) => ` ${r.e}${c.reacts[r.k]}`).join('')}{c.comments ? ` 💬${c.comments}` : ''}{c.hidden ? ' · 숨김' : ''}</span>
              </button>
            );
          })}
        </div>
      )}
      <p className="pad small muted evnote">「{(ev.series ?? ev.title).replace(/[「」]/g, '')}」 컷은 감상을 나누기 위한 인용이에요. 회원만 볼 수 있고, 바깥으로 퍼 가지 말아 주세요.</p>
      {canPost ? <button className="evfab" onClick={() => setUpload(true)}>＋ 컷 올리기</button>
        : !member && ph !== 'ended' ? <button className="evfab" onClick={() => setJoin(true)}>참여하고 컷 올리기</button>
          : member && ph === 'soon' ? <span className="evfab off">{md(ev.startsAt)}부터 올릴 수 있어요</span> : null}

      {join && <JoinSheet ev={ev} onClose={() => setJoin(false)} onSave={async (v) => {
        try { if (member) await er.setReadVol(ev.id, v); else await er.join(ev.id, v); setJoin(false); say(member ? '읽은 권을 바꿨어요' : '참여했어요! 재미있던 컷을 올려 주세요'); const e = await loadEv(); if (e && !member) setVol(Math.min(e.vols, Math.max(1, v || 1))); }
        catch (x) { say((x as Error).message); }
      }} />}
      {upload && <UploadSheet ev={ev} vol={vol} onClose={() => setUpload(false)} onDone={(v) => { setUpload(false); say('컷을 올렸어요'); setVol(v); loadCuts(); loadEv(); }} />}
      {open && <CutSheet cut={open} admin={admin} onClose={() => setOpen(null)} onChanged={() => { loadCuts(); loadEv(); }} />}
    </div>
  );
}

/** 명장면 수집가·공감 부자·이야기꾼: 진행 중엔 '지금 1위'(2·3등까지), 끝나면 '선정' */
function Awards({ awards, ended, endsAt }: { awards: Award[]; ended: boolean; endsAt: number }) {
  const [more, setMore] = useState(false);
  return (
    <section className={'evawards pad' + (ended ? ' done' : '')}>
      <h2>{ended ? '🏆 같이 읽기 수상' : '🏆 지금 순위'} <small className="muted">{ended ? `${md(endsAt)} 마감 기준` : `${md(endsAt)} 마감 때 선정해요`}</small></h2>
      <ul>
        {AWARDS.map((a) => {
          const list = awards.filter((x) => x.kind === a.k), top = list[0];
          return (
            <li key={a.k}>
              <span className="aw">{a.icon} {a.name}</span>
              {top ? <Link href={`/walk/${top.user.id}`} className="awho"><AvatarThumb hair={top.user.hair} outfit={top.user.outfit} scale={0.6} /><b>{top.user.roomName}</b> <small>{top.n}{a.unit}</small></Link>
                : <span className="small muted">아직 없어요</span>}
              {more && list.slice(1).map((x, i) => <span key={x.user.id} className="small muted aw2">{i + 2}등 {x.user.roomName} {x.n}{a.unit}</span>)}
            </li>
          );
        })}
      </ul>
      {AWARDS.some((a) => awards.filter((y) => y.kind === a.k).length > 1) && <button className="link inline small" onClick={() => setMore((m) => !m)}>{more ? '접기' : '2·3등 보기'}</button>}
      <p className="small muted">명장면 수집가 = 컷을 가장 많이 올린 사람 · 공감 부자 = 공감을 가장 많이 받은 사람 · 이야기꾼 = 댓글을 가장 많이 단 사람</p>
    </section>
  );
}

/** 참여하기 / 읽은 권 바꾸기 */
function JoinSheet({ ev, onClose, onSave }: { ev: ReadEvent; onClose: () => void; onSave: (v: number) => void }) {
  const { entries } = useLibrary();
  // 이 시리즈를 서재에 꽂았으면 가진 권 중 마지막을 기본값으로
  const owned = ev.series ? Math.max(0, ...entries.filter((e) => e.series && seriesKey(e.series) === seriesKey(ev.series!)).map((e) => e.vol ?? 0)) : 0;
  const [v, setV] = useState(ev.me?.readVol ?? Math.min(ev.vols, owned));
  return (
    <div className="sheetbg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="어디까지 읽었어요" onClick={(e) => e.stopPropagation()}>
        <button className="x" onClick={onClose} aria-label="닫기">×</button>
        <h3>어디까지 읽었어요?</h3>
        <p className="small muted">고른 권보다 뒤의 컷은 잠가 둬요(스포일러 보호). 읽으면서 언제든 바꿀 수 있어요.</p>
        <div className="volpick">
          <button className={v === 0 ? 'on' : ''} onClick={() => setV(0)}>아직</button>
          {Array.from({ length: ev.vols }, (_, i) => i + 1).map((n) => <button key={n} className={v === n ? 'on' : ''} onClick={() => setV(n)}>{n}</button>)}
        </div>
        <button className="btn primary" onClick={() => onSave(v)}>{ev.me ? '저장' : v ? `${v}권까지 읽었어요 · 참여하기` : '처음부터 읽을게요 · 참여하기'}</button>
      </div>
    </div>
  );
}

/** 컷 올리기: 사진 고르기 → 원하는 칸만 끌어서 자르기 → 한 줄 */
function UploadSheet({ ev, vol, onClose, onDone }: { ev: ReadEvent; vol: number; onClose: () => void; onDone: (v: number) => void }) {
  const er = useEvents();
  const { say } = useLibrary();
  const [im, setIm] = useState<ImageBitmap | HTMLImageElement | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [crop, setCrop] = useState<Crop | null>(null);
  const [v, setV] = useState(Math.min(vol, ev.vols));
  const [page, setPage] = useState('');
  const [cap, setCap] = useState('');
  const [spoiler, setSpoiler] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null), drag = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    try { const b = await loadPicked(f), s = sizeOf(b); setIm(b); setCrop({ x: 0, y: 0, w: s.w, h: s.h }); setPreview(URL.createObjectURL(f)); }
    catch { say('사진을 열지 못했어요'); }
  };
  const S = im ? sizeOf(im) : { w: 1, h: 1 };
  const toImg = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(); return { x: Math.max(0, Math.min(S.w, ((e.clientX - r.left) / r.width) * S.w)), y: Math.max(0, Math.min(S.h, ((e.clientY - r.top) / r.height) * S.h)) }; };
  const down = (e: React.PointerEvent) => { if (!im) return; (e.target as HTMLElement).setPointerCapture(e.pointerId); drag.current = toImg(e); };
  const move = (e: React.PointerEvent) => {
    if (!drag.current) return; const p = toImg(e), a = drag.current;
    setCrop({ x: Math.min(a.x, p.x), y: Math.min(a.y, p.y), w: Math.abs(p.x - a.x), h: Math.abs(p.y - a.y) });
  };
  const up = () => { drag.current = null; setCrop((c) => (c && (c.w < S.w * 0.05 || c.h < S.h * 0.05) ? { x: 0, y: 0, w: S.w, h: S.h } : c)); };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!im || !crop || !cap.trim()) return;
    setBusy(true);
    try {
      const out = await cutBlob(im, crop);
      await er.addCut({ eventId: ev.id, vol: v, page: parseInt(page) || null, caption: cap.trim(), spoiler, blob: out.blob, w: out.w, h: out.h });
      onDone(v);
    } catch (x) { say((x as Error).message); setBusy(false); }
  };
  const pct = (n: number, of: number) => `${(n / of) * 100}%`;
  return (
    <div className="sheetbg" onClick={onClose}>
      <form className="sheet upsheet" role="dialog" aria-modal="true" aria-label="컷 올리기" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <button type="button" className="x" onClick={onClose} aria-label="닫기">×</button>
        <h3>컷 올리기</h3>
        {!im ? (
          <label className="pickimg">
            <input type="file" accept="image/*" onChange={(e) => pick(e.target.files?.[0])} />
            <b>사진 고르기</b><small>책을 찍거나 앨범에서 골라요</small>
          </label>
        ) : (
          <>
            <p className="small muted">마음에 드는 칸만 남도록 사진 위를 끌어서 골라요. <button type="button" className="link inline" onClick={() => setCrop({ x: 0, y: 0, w: S.w, h: S.h })}>전체</button> · <label className="link inline">다른 사진<input type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} /></label></p>
            <div className="cropbox" ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
              style={{ aspectRatio: `${S.w} / ${S.h}`, width: `min(100%, calc(50dvh * ${(S.w / S.h).toFixed(4)}))` }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- 로컬 미리보기 */}
              <img src={preview!} alt="고른 사진" draggable={false} />
              {crop && <span className="croprect" style={{ left: pct(crop.x, S.w), top: pct(crop.y, S.h), width: pct(crop.w, S.w), height: pct(crop.h, S.h) }} />}
            </div>
          </>
        )}
        <div className="row2f">
          <label className="field">권<select value={v} onChange={(e) => setV(Number(e.target.value))}>{Array.from({ length: ev.vols }, (_, i) => <option key={i} value={i + 1}>{i + 1}권</option>)}</select></label>
          <label className="field">쪽(선택)<input value={page} onChange={(e) => setPage(e.target.value)} inputMode="numeric" placeholder="예: 42" /></label>
        </div>
        <label className="field">한 줄 코멘트<textarea value={cap} onChange={(e) => setCap(e.target.value)} maxLength={200} required placeholder="이 장면이 왜 좋았는지 한 줄" /></label>
        <label className="chkrow small"><input type="checkbox" checked={spoiler} onChange={(e) => setSpoiler(e.target.checked)} /> 결정적 장면이라 가리기(눌러야 보여요)</label>
        <button className="btn primary" disabled={!im || !cap.trim() || busy}>{busy ? '올리는 중…' : '올리기'}</button>
        <p className="small muted">한 번에 한 칸, 하루 50장까지 · 작품명·권·쪽은 자동으로 함께 표시돼요.</p>
      </form>
    </div>
  );
}

/** 컷 크게 보기 + 공감 + 댓글·대댓글 */
function CutSheet({ cut, admin, onClose, onChanged }: { cut: Cut; admin: boolean; onClose: () => void; onChanged: () => void }) {
  const er = useEvents();
  const { say } = useLibrary();
  const [c, setC] = useState(cut);
  const [me, setMe] = useState('');
  const [list, setList] = useState<CutComment[] | null>(null);
  const [body, setBody] = useState('');
  const [reply, setReply] = useState<CutComment | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const load = useCallback(() => er.comments(c.id).then(setList, (x: Error) => say(x.message)), [er, c.id, say]);
  useEffect(() => { queueMicrotask(() => { load(); er.me().then(setMe, () => {}); }); }, [load, er]);
  const react = async (k: ReactKind) => {
    const next = c.mine === k ? null : k, reacts = { ...c.reacts };
    if (c.mine) reacts[c.mine]--; if (next) reacts[next]++;
    setC({ ...c, mine: next, reacts });
    try { await er.react(c.id, next); onChanged(); } catch (x) { say((x as Error).message); setC(c); }
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = body.trim(); if (!t) return;
    try { await er.addComment(c.id, t, reply ? reply.parentId ?? reply.id : null); setBody(''); setReply(null); await load(); onChanged(); }
    catch (x) { say((x as Error).message); }
  };
  const startReply = (x: CutComment) => { setReply(x); if (x.parentId) setBody(`@${x.user.roomName} `); input.current?.focus(); };
  const tops = (list ?? []).filter((x) => !x.parentId);
  const kids = (id: string) => (list ?? []).filter((x) => x.parentId === id);
  const line = (x: CutComment) => (
    <div key={x.id} className={'ccm' + (x.parentId ? ' re' : '')}>
      <p><Link href={`/walk/${x.user.id}`}><b>{x.user.roomName}</b></Link> {x.deleted ? <span className="muted">지운 댓글이에요</span> : x.body}</p>
      <span className="small muted">{ago(x.createdAt)}
        {!x.deleted && <button className="link inline" onClick={() => startReply(x)}>답글</button>}
        {!x.deleted && (x.user.id === me || admin) && <button className="link inline" onClick={async () => { try { await er.deleteComment(x.id); await load(); } catch (y) { say((y as Error).message); } }}>지우기</button>}
      </span>
    </div>
  );
  return (
    <div className="sheetbg" onClick={onClose}>
      <div className="sheet cutsheet" role="dialog" aria-modal="true" aria-label="컷 보기" onClick={(e) => e.stopPropagation()}>
        <button className="x" onClick={onClose} aria-label="닫기">×</button>
        {/* eslint-disable-next-line @next/next/no-img-element -- 회원만 보는 서명 주소 이미지 */}
        <img className="cutbig" src={c.url} alt={`${c.vol}권 컷`} style={{ aspectRatio: `${c.w} / ${c.h}` }} draggable={false} onContextMenu={(e) => e.preventDefault()} />
        <p className="small cutwho"><Link href={`/walk/${c.user.id}`}><AvatarThumb hair={c.user.hair} outfit={c.user.outfit} scale={0.6} /><b>{c.user.roomName}</b></Link>
          <span className="muted">&nbsp;· {c.vol}권{c.page ? ` ${c.page}쪽` : ''} · {ago(c.createdAt)}</span></p>
        <p className="cutcap">{c.caption}</p>
        <div className="reacts" role="group" aria-label="공감">
          {REACTS.map((r) => <button key={r.k} className={c.mine === r.k ? 'on' : ''} aria-pressed={c.mine === r.k} onClick={() => react(r.k)}>{r.e} {r.name} {c.reacts[r.k] || ''}</button>)}
        </div>
        <div className="cutacts small">
          {c.user.id === me && <button className="link inline" onClick={async () => { if (!confirm('이 컷을 지울까요? 댓글도 함께 지워져요')) return; try { await er.deleteCut(c); say('지웠어요'); onChanged(); onClose(); } catch (x) { say((x as Error).message); } }}>컷 지우기</button>}
          {c.user.id !== me && <button className="link inline" onClick={async () => { try { await er.report(c.id); say('신고했어요. 관리자가 확인할게요'); } catch (x) { say((x as Error).message); } }}>신고</button>}
          {admin && <button className="link inline" onClick={async () => { try { await er.hide(c.id, !c.hidden); setC({ ...c, hidden: !c.hidden }); onChanged(); say(c.hidden ? '다시 보이게 했어요' : '숨겼어요'); } catch (x) { say((x as Error).message); } }}>{c.hidden ? '숨김 풀기' : '숨기기(관리자)'}</button>}
        </div>
        <h4 className="ccount">댓글 {list ? list.filter((x) => !x.deleted).length : ''}</h4>
        {!list ? <p className="small muted">불러오는 중…</p> : tops.length === 0 ? <p className="small muted">첫 댓글을 남겨 주세요.</p> : tops.map((t) => <div key={t.id}>{line(t)}{kids(t.id).map(line)}</div>)}
        <form className="ccform" onSubmit={send}>
          {reply && <p className="small replyto">↳ {reply.user.roomName}에게 답글 <button type="button" className="link inline" onClick={() => { setReply(null); setBody(''); }}>취소</button></p>}
          <textarea ref={input} value={body} onChange={(e) => setBody(e.target.value)} maxLength={300} placeholder={reply ? '답글 달기…' : '댓글 달기…'} rows={1} />
          <button className="btn primary sm" disabled={!body.trim()}>보내기</button>
        </form>
      </div>
    </div>
  );
}
