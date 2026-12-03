-- 같이 읽기: 「나나」 기간 12.31까지 · 컷 하루 50장 · 끝나는 날 수상(명장면 수집가·공감 부자·이야기꾼)
-- 20261203000000_read_together.sql 다음에 실행. 여러 번 실행해도 괜찮다

update public.events set ends_at = '2026-12-31 23:59:59+09' where slug = 'nana';

create or replace function public.event_post_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  select vols into v from public.events where id = new.event_id;
  if new.vol > v then raise exception '이 책은 %권까지예요', v; end if;
  if not public.is_event_admin() then
    if (select count(*) from public.event_posts where user_id = new.user_id and created_at > now() - interval '1 day') >= 50 then
      raise exception '컷은 하루 50장까지 올릴 수 있어요';
    end if;
  end if;
  return new;
end $$;

-- 수상(진행 중엔 '지금 1위', 끝나면 '선정'): 숨긴 컷·지운 댓글·내 컷에 내가 단 공감은 빼고 센다.
-- 같은 수면 먼저 그 수에 도달한 사람(마지막 활동이 이른 사람)
create or replace function public.event_awards(p_event uuid)
returns table (kind text, user_id uuid, room_name text, hair int, outfit int, n int)
language sql stable security definer set search_path = public as $$
  with cuts as (
    select p.user_id u, count(*)::int n, max(p.created_at) last from public.event_posts p
    where p.event_id = p_event and not p.hidden group by p.user_id
  ), likes as (
    select p.user_id u, count(*)::int n, max(p.created_at) last from public.event_reacts r
    join public.event_posts p on p.id = r.post_id
    where p.event_id = p_event and not p.hidden and r.user_id <> p.user_id group by p.user_id
  ), talks as (
    select c.user_id u, count(*)::int n, max(c.created_at) last from public.event_comments c
    join public.event_posts p on p.id = c.post_id
    where p.event_id = p_event and not p.hidden and not c.deleted group by c.user_id
  ), ranked as (
    select 'cuts' k, u, n, row_number() over (order by n desc, last) rk from cuts
    union all select 'likes', u, n, row_number() over (order by n desc, last) from likes
    union all select 'talks', u, n, row_number() over (order by n desc, last) from talks
  )
  select r.k, r.u, pr.room_name, pr.hair, pr.outfit, r.n
  from ranked r join public.profiles pr on pr.id = r.u
  where r.rk <= 3 order by r.k, r.rk;
$$;
grant execute on function public.event_awards(uuid) to authenticated;
