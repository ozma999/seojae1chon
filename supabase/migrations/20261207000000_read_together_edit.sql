-- 같이 읽기: 내 컷(권·쪽·한 줄·결정적 장면)과 내 댓글을 고칠 수 있게. 고치면 edited_at이 찍혀 '수정됨'으로 보인다
-- 20261204000000_read_together_awards.sql 다음에 실행. 여러 번 실행해도 괜찮다

alter table public.event_posts    add column if not exists edited_at timestamptz;
alter table public.event_comments add column if not exists edited_at timestamptz;

-- caption·page·spoiler는 이미 고칠 수 있다. 권(vol)과 댓글 본문을 더한다. edited_at은 트리거만 쓴다
grant update (vol) on public.event_posts to authenticated;
grant update (body) on public.event_comments to authenticated;

-- 컷: 글·쪽·권은 올린 사람만(관리자도 남의 글은 못 고침). 권은 책 권수 안에서
create or replace function public.event_post_edit_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  if (new.caption, new.page, new.vol) is distinct from (old.caption, old.page, old.vol) then
    if old.user_id is distinct from auth.uid() then raise exception '내가 올린 컷만 고칠 수 있어요'; end if;
    select vols into v from public.events where id = new.event_id;
    if new.vol > v then raise exception '이 책은 %권까지예요', v; end if;
  end if;
  if (new.caption, new.page, new.vol, new.spoiler) is distinct from (old.caption, old.page, old.vol, old.spoiler) then new.edited_at := now(); end if;
  return new;
end $$;
drop trigger if exists event_post_edit_guard on public.event_posts;
create trigger event_post_edit_guard before update on public.event_posts for each row execute function public.event_post_edit_guard();

-- 댓글: 본문은 쓴 사람만, 지운 댓글은 못 고치고 되살리지도 못한다
create or replace function public.event_comment_edit_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.deleted and not new.deleted then raise exception '지운 댓글은 되살릴 수 없어요'; end if;
  if new.body is distinct from old.body then
    if old.user_id is distinct from auth.uid() then raise exception '내 댓글만 고칠 수 있어요'; end if;
    if old.deleted then raise exception '지운 댓글은 고칠 수 없어요'; end if;
    new.edited_at := now();
  end if;
  return new;
end $$;
drop trigger if exists event_comment_edit_guard on public.event_comments;
create trigger event_comment_edit_guard before update on public.event_comments for each row execute function public.event_comment_edit_guard();
