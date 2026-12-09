-- 크리스마스 시즌: 자라는 트리와 오너먼트
--  · 12월 한 달 동안 활동하면 오너먼트를 받는다(하루 최대 3개 + 한 번만 받는 업적 오너먼트)
--  · 받는 건 season_claim() 하나로만: 오늘 실제로 한 일(책 추가·일촌 서재 방문·같이 읽기·방명록)을 DB에서 확인해 지급
--  · 누구나 읽을 수 있다(일촌 서재에 가면 그 사람 트리가 보인다). 직접 쓰기·고치기는 못 한다
--  · 1월에는 더 받지 않고 지난 12월 것을 돌려준다(트리 치우기는 앱이 profiles.picks에 기억)

-- 공감에는 시각이 없었다: 오늘 공감했는지 알려고 추가. 기존 공감은 '오래전'으로 채운다
-- (지금 시각으로 채우면 마이그레이션한 날 예전 공감이 모두 '오늘 한 일'로 세어진다)
alter table public.event_reacts add column if not exists created_at timestamptz;
update public.event_reacts set created_at = '2000-01-01' where created_at is null;
alter table public.event_reacts alter column created_at set default now(), alter column created_at set not null;

create table if not exists public.season_ornaments (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  season     int  not null,                                      -- 그해 12월의 연도
  code       text not null check (char_length(code) <= 40),      -- d:날짜:미션 / a:업적 / w:시작 선물
  kind       text not null check (kind in ('red', 'book', 'gold', 'berry', 'cane', 'bell', 'bow', 'snow', 'house', 'cookie', 'heart', 'bubble', 'letter', 'gift')),
  day        date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, season, code)
);
create index if not exists season_ornaments_user on public.season_ornaments (user_id, season, created_at);
alter table public.season_ornaments enable row level security;
drop policy if exists so_read on public.season_ornaments;
create policy so_read on public.season_ornaments for select to authenticated using (true);
grant select on public.season_ornaments to authenticated;

-- 오늘(p_day)의 미션과 업적을 확인해 오너먼트를 지급하고, 이번 시즌 내 오너먼트 전부를 돌려준다.
-- fresh = 이번 호출에서 새로 받은 것. 날짜를 받는 쪽은 테스트용(앱에는 열지 않음).
create or replace function public.season_claim_at(p_day date)
returns table (code text, kind text, day date, fresh boolean)
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  s int; d0 date; d1 date;
  t0 timestamptz := now();          -- 이번 호출(트랜잭션)에서 넣은 행만 created_at = now()
  z constant text := 'Asia/Seoul';
  got int; n int; m record;
begin
  if me is null then raise exception 'login required'; end if;
  if extract(month from p_day) = 12 then
    s := extract(year from p_day)::int;
  elsif extract(month from p_day) = 1 then
    s := extract(year from p_day)::int - 1;      -- 1월: 지난 시즌 트리만 보여 준다(더 받지 않음)
  else
    return;
  end if;
  d0 := make_date(s, 12, 1); d1 := make_date(s, 12, 31);

  if p_day between d0 and d1 then
    -- 시작 선물: 처음 열면 두 개(빈 트리로 시작하지 않게)
    insert into season_ornaments as o (user_id, season, code, kind, day) values (me, s, 'w:1', 'gift', p_day), (me, s, 'w:2', 'red', p_day)
      on conflict do nothing;

    -- 하루 미션: 먼저 한 것부터 하루 3개까지(서재 들르기는 언제나 하나)
    select count(*) into got from season_ornaments o where o.user_id = me and o.season = s and o.code like 'd:' || p_day || ':%';
    for m in
      select * from (values
        (1, 'checkin',  'red',   true),
        (2, 'book',     'book',  exists (select 1 from user_books ub where ub.user_id = me and (ub.created_at at time zone z)::date = p_day)),
        (3, 'ilchon',   'gold',  exists (select 1 from visits v where v.visitor = me and v.day = p_day)),
        (4, 'together', 'berry', exists (select 1 from event_posts p where p.user_id = me and (p.created_at at time zone z)::date = p_day)
                              or exists (select 1 from event_comments c where c.user_id = me and not c.deleted and (c.created_at at time zone z)::date = p_day)
                              or exists (select 1 from event_reacts r where r.user_id = me and (r.created_at at time zone z)::date = p_day)),
        (5, 'guestbook','cane',  exists (select 1 from guestbook g where g.author = me and (g.created_at at time zone z)::date = p_day))
      ) as t (ord, mission, okind, done)
      where t.done order by t.ord
    loop
      exit when got >= 3;
      insert into season_ornaments (user_id, season, code, kind, day) values (me, s, 'd:' || p_day || ':' || m.mission, m.okind, p_day)
        on conflict do nothing;
      get diagnostics n = row_count;
      got := got + n;
    end loop;

    -- 업적(시즌에 한 번): 하루 3개와 따로
    for m in
      select * from (values
        ('a:days7',    'bell',   (select count(*) from season_ornaments o where o.user_id = me and o.season = s and o.code like 'd:%:checkin') >= 7),
        ('a:days14',   'bow',    (select count(*) from season_ornaments o where o.user_id = me and o.season = s and o.code like 'd:%:checkin') >= 14),
        ('a:books5',   'snow',   (select count(*) from user_books ub where ub.user_id = me and (ub.created_at at time zone z)::date between d0 and d1) >= 5),
        ('a:visits3',  'house',  (select count(distinct v.host) from visits v where v.visitor = me and v.day between d0 and d1) >= 3),
        ('a:cuts3',    'cookie', (select count(*) from event_posts p where p.user_id = me and (p.created_at at time zone z)::date between d0 and d1) >= 3),
        ('a:reacts10', 'heart',  (select count(*) from event_reacts r where r.user_id = me and (r.created_at at time zone z)::date between d0 and d1) >= 10),
        ('a:talks5',   'bubble', (select count(*) from event_comments c where c.user_id = me and not c.deleted and (c.created_at at time zone z)::date between d0 and d1) >= 5),
        ('a:notes3',   'letter', (select count(*) from guestbook g where g.author = me and (g.created_at at time zone z)::date between d0 and d1) >= 3)
      ) as t (acode, okind, done)
      where t.done
    loop
      insert into season_ornaments (user_id, season, code, kind, day) values (me, s, m.acode, m.okind, p_day) on conflict do nothing;
    end loop;
  end if;

  return query
    select o.code, o.kind, o.day, o.created_at >= t0
    from season_ornaments o where o.user_id = me and o.season = s
    order by o.created_at, o.code;
end $$;
revoke execute on function public.season_claim_at(date) from public, anon, authenticated;

create or replace function public.season_claim()
returns table (code text, kind text, day date, fresh boolean)
language sql security definer set search_path = public as $$
  select * from public.season_claim_at((now() at time zone 'Asia/Seoul')::date)
$$;
revoke execute on function public.season_claim() from public, anon;
grant execute on function public.season_claim() to authenticated;
