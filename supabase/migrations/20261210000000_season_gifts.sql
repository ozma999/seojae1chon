-- 일촌 트리에 오너먼트 달아 주기
--  · 12월에, 일촌에게만, 하루 한 번(누구에게든 한 개). 받은 사람 트리에 달리고 단계 계산에도 들어간다
--  · 누가 달아 줬는지 트리에 이름이 남는다(누구나 읽기). 쓰기는 season_gift()로만

-- 앞 마이그레이션의 첫 판은 기존 공감을 실행 시각으로 채웠다: 그 판을 이미 돌렸다면 그 한 시각에 몰린 행을 '오래전'으로 되돌린다
update public.event_reacts set created_at = '2000-01-01'
where created_at = (select created_at from public.event_reacts where created_at > '2026-12-01 00:00+09'
                    group by created_at having count(*) > 1 order by count(*) desc limit 1);

create table if not exists public.season_gifts (
  id         bigserial primary key,
  giver      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  host       uuid not null references public.profiles (id) on delete cascade,
  season     int  not null,
  day        date not null,
  kind       text not null check (kind in ('red', 'gold', 'heart', 'snow', 'bell')),
  created_at timestamptz not null default now(),
  check (giver <> host),
  unique (giver, season, day)
);
create index if not exists season_gifts_host on public.season_gifts (host, season, created_at);
alter table public.season_gifts enable row level security;
drop policy if exists sg_read on public.season_gifts;
create policy sg_read on public.season_gifts for select to authenticated using (true);
grant select on public.season_gifts to authenticated;

create or replace function public.season_gift_at(p_host uuid, p_kind text, p_day date)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); n int;
begin
  if me is null then raise exception 'login required'; end if;
  if extract(month from p_day) <> 12 then raise exception '오너먼트는 12월에만 달아 줄 수 있어요'; end if;
  if p_host = me then raise exception '내 트리에는 달 수 없어요'; end if;
  if not public.is_ilchon(me, p_host) then raise exception '일촌 트리에만 달아 줄 수 있어요'; end if;
  insert into season_gifts (giver, host, season, day, kind) values (me, p_host, extract(year from p_day)::int, p_day, p_kind)
    on conflict (giver, season, day) do nothing;
  get diagnostics n = row_count;
  if n = 0 then raise exception '오늘은 이미 오너먼트를 달아 줬어요. 내일 또 달아 줄 수 있어요'; end if;
end $$;
revoke execute on function public.season_gift_at(uuid, text, date) from public, anon, authenticated;

create or replace function public.season_gift(p_host uuid, p_kind text)
returns void language sql security definer set search_path = public as $$
  select public.season_gift_at(p_host, p_kind, (now() at time zone 'Asia/Seoul')::date)
$$;
revoke execute on function public.season_gift(uuid, text) from public, anon;
grant execute on function public.season_gift(uuid, text) to authenticated;
