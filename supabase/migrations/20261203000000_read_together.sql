-- 같이 읽기 이벤트: 권별 만화 컷 + 한 줄 코멘트 + 댓글·대댓글 + 공감(웃김·울컥·최애·어이없)
-- Supabase → SQL Editor 에 통째로 붙여 넣고 Run (여러 번 실행해도 괜찮다)
-- 만들기·숨기기 = 관리자(riotlunar@gmail.com) / 보기 = 회원 전체 / 올리기 = 참여한 사람(기간 안)

create table if not exists public.event_admins (
  user_id uuid primary key references public.profiles (id) on delete cascade
);
insert into public.event_admins (user_id)
select u.id from auth.users u join public.profiles p on p.id = u.id where lower(u.email) = 'riotlunar@gmail.com'
on conflict do nothing;

create or replace function public.is_event_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.event_admins where user_id = auth.uid());
$$;

create table if not exists public.events (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  title      text not null check (char_length(title) between 1 and 60),
  author     text check (char_length(author) <= 60),
  series     text check (char_length(series) <= 80),          -- 도서관숲·내 서재와 맞춰 보는 시리즈 이름
  vols       int  not null default 1 check (vols between 1 and 200),
  cover_url  text check (char_length(cover_url) <= 500),
  blurb      text check (char_length(blurb) <= 200),
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create table if not exists public.event_members (
  event_id  uuid not null references public.events (id) on delete cascade,
  user_id   uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  read_vol  int  not null default 0 check (read_vol between 0 and 200),   -- 어디까지 읽었나(스포일러 기준)
  joined_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create table if not exists public.event_posts (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events (id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  vol        int  not null check (vol between 1 and 200),
  page       int  check (page between 1 and 2000),
  image_path text not null check (char_length(image_path) <= 200),
  w          int  not null check (w between 1 and 4000),
  h          int  not null check (h between 1 and 4000),
  caption    text not null check (char_length(caption) between 1 and 200),   -- 감상이 주가 되게: 한 줄은 꼭
  spoiler    boolean not null default false,
  hidden     boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists event_posts_vol on public.event_posts (event_id, vol, created_at desc);

create table if not exists public.event_comments (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.event_posts (id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  parent_id  uuid references public.event_comments (id) on delete cascade,    -- null = 댓글, 있으면 그 댓글의 답글(1단계)
  body       text not null check (char_length(body) between 1 and 300),
  deleted    boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists event_comments_post on public.event_comments (post_id, created_at);

create table if not exists public.event_reacts (
  post_id uuid not null references public.event_posts (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  kind    text not null check (kind in ('lol', 'sob', 'love', 'wtf')),      -- 웃김 · 울컥 · 최애 · 어이없
  primary key (post_id, user_id)
);

create table if not exists public.event_reports (
  post_id    uuid not null references public.event_posts (id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  reason     text check (char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

-- 규칙 확인: 기간 안 · 참여자 · 하루 10장 / 답글은 댓글에만(1단계) / 신고 3번이면 자동 숨김
create or replace function public.event_live(e uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.events where id = e and now() between starts_at and ends_at);
$$;
create or replace function public.event_member(e uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.event_members where event_id = e and user_id = auth.uid());
$$;
create or replace function public.event_post_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  select vols into v from public.events where id = new.event_id;
  if new.vol > v then raise exception '이 책은 %권까지예요', v; end if;
  if not public.is_event_admin() then
    if (select count(*) from public.event_posts where user_id = new.user_id and created_at > now() - interval '1 day') >= 10 then
      raise exception '컷은 하루 10장까지 올릴 수 있어요';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists event_post_guard on public.event_posts;
create trigger event_post_guard before insert on public.event_posts for each row execute function public.event_post_guard();

create or replace function public.event_comment_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.parent_id is not null and exists (select 1 from public.event_comments where id = new.parent_id and (parent_id is not null or post_id <> new.post_id)) then
    raise exception '답글에는 답글을 달 수 없어요(@이름으로 이어 써 주세요)';
  end if;
  if (select count(*) from public.event_comments where user_id = new.user_id and created_at > now() - interval '1 day') >= 100 then
    raise exception '댓글은 하루 100개까지예요';
  end if;
  return new;
end $$;
drop trigger if exists event_comment_guard on public.event_comments;
create trigger event_comment_guard before insert on public.event_comments for each row execute function public.event_comment_guard();

create or replace function public.event_report_hide() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.event_reports where post_id = new.post_id) >= 3 then
    update public.event_posts set hidden = true where id = new.post_id;
  end if;
  return new;
end $$;
drop trigger if exists event_report_hide on public.event_reports;
create trigger event_report_hide after insert on public.event_reports for each row execute function public.event_report_hide();

alter table public.event_admins enable row level security;
alter table public.events enable row level security;
alter table public.event_members enable row level security;
alter table public.event_posts enable row level security;
alter table public.event_comments enable row level security;
alter table public.event_reacts enable row level security;
alter table public.event_reports enable row level security;
do $$ declare t text; p text; begin
  for t, p in select * from (values ('event_admins','ea_read'),('events','ev_read'),('events','ev_write'),('events','ev_update'),('events','ev_delete'),
    ('event_members','em_read'),('event_members','em_join'),('event_members','em_update'),('event_members','em_leave'),
    ('event_posts','ep_read'),('event_posts','ep_write'),('event_posts','ep_update'),('event_posts','ep_delete'),
    ('event_comments','ec_read'),('event_comments','ec_write'),('event_comments','ec_update'),
    ('event_reacts','er_read'),('event_reacts','er_write'),('event_reacts','er_update'),('event_reacts','er_delete'),
    ('event_reports','ept_read'),('event_reports','ept_write')) v(t, p)
  loop execute format('drop policy if exists %I on public.%I', p, t); end loop;
end $$;
create policy ea_read   on public.event_admins for select to authenticated using (true);
create policy ev_read   on public.events for select to authenticated using (true);
create policy ev_write  on public.events for insert to authenticated with check (public.is_event_admin());
create policy ev_update on public.events for update to authenticated using (public.is_event_admin()) with check (public.is_event_admin());
create policy ev_delete on public.events for delete to authenticated using (public.is_event_admin());
create policy em_read   on public.event_members for select to authenticated using (true);
create policy em_join   on public.event_members for insert to authenticated with check (user_id = auth.uid());
create policy em_update on public.event_members for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy em_leave  on public.event_members for delete to authenticated using (user_id = auth.uid());
-- 숨긴 컷은 본인·관리자만 본다
create policy ep_read   on public.event_posts for select to authenticated using (not hidden or user_id = auth.uid() or public.is_event_admin());
create policy ep_write  on public.event_posts for insert to authenticated
  with check (user_id = auth.uid() and public.event_member(event_id) and (public.event_live(event_id) or public.is_event_admin()));
create policy ep_update on public.event_posts for update to authenticated
  using (user_id = auth.uid() or public.is_event_admin()) with check (user_id = auth.uid() or public.is_event_admin());
create policy ep_delete on public.event_posts for delete to authenticated using (user_id = auth.uid() or public.is_event_admin());
create policy ec_read   on public.event_comments for select to authenticated using (true);
create policy ec_write  on public.event_comments for insert to authenticated with check (user_id = auth.uid());
create policy ec_update on public.event_comments for update to authenticated using (user_id = auth.uid() or public.is_event_admin()) with check (true);
create policy er_read   on public.event_reacts for select to authenticated using (true);
create policy er_write  on public.event_reacts for insert to authenticated with check (user_id = auth.uid());
create policy er_update on public.event_reacts for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy er_delete on public.event_reacts for delete to authenticated using (user_id = auth.uid());
create policy ept_read  on public.event_reports for select to authenticated using (user_id = auth.uid() or public.is_event_admin());
create policy ept_write on public.event_reports for insert to authenticated with check (user_id = auth.uid());

grant select on public.event_admins, public.events, public.event_members, public.event_posts, public.event_comments, public.event_reacts, public.event_reports to authenticated;
grant insert (slug, title, author, series, vols, cover_url, blurb, starts_at, ends_at) on public.events to authenticated;
grant update (title, author, series, vols, cover_url, blurb, starts_at, ends_at) on public.events to authenticated;
grant delete on public.events to authenticated;
grant insert (event_id, read_vol) on public.event_members to authenticated;
grant update (read_vol) on public.event_members to authenticated;
grant delete on public.event_members to authenticated;
grant insert (event_id, vol, page, image_path, w, h, caption, spoiler) on public.event_posts to authenticated;
grant update (caption, page, spoiler, hidden) on public.event_posts to authenticated;
grant delete on public.event_posts to authenticated;
grant insert (post_id, parent_id, body) on public.event_comments to authenticated;
grant update (deleted) on public.event_comments to authenticated;
grant insert (post_id, kind) on public.event_reacts to authenticated;
grant update (kind) on public.event_reacts to authenticated;
grant delete on public.event_reacts to authenticated;
grant insert (post_id, reason) on public.event_reports to authenticated;
grant all on public.event_admins, public.events, public.event_members, public.event_posts, public.event_comments, public.event_reacts, public.event_reports to service_role;

-- 일반 회원이 숨김(hidden)을 바꾸지 못하게
create or replace function public.event_post_hide_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.hidden is distinct from old.hidden and not public.is_event_admin() then raise exception '숨기기는 관리자만 할 수 있어요'; end if;
  return new;
end $$;
drop trigger if exists event_post_hide_guard on public.event_posts;
create trigger event_post_hide_guard before update on public.event_posts for each row execute function public.event_post_hide_guard();

-- 컷 이미지: 비공개 저장소(회원만, 짧은 서명 주소로 본다). 경로 = 이벤트id/사용자id/파일
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('event-cuts', 'event-cuts', false, 1048576, array['image/webp', 'image/jpeg', 'image/png'])
    on conflict (id) do nothing;
    execute 'drop policy if exists event_cuts_read on storage.objects';
    execute 'drop policy if exists event_cuts_write on storage.objects';
    execute 'drop policy if exists event_cuts_delete on storage.objects';
    execute $p$create policy event_cuts_read on storage.objects for select to authenticated using (bucket_id = 'event-cuts')$p$;
    execute $p$create policy event_cuts_write on storage.objects for insert to authenticated
      with check (bucket_id = 'event-cuts' and (storage.foldername(name))[2] = auth.uid()::text)$p$;
    execute $p$create policy event_cuts_delete on storage.objects for delete to authenticated
      using (bucket_id = 'event-cuts' and ((storage.foldername(name))[2] = auth.uid()::text or public.is_event_admin()))$p$;
  end if;
end $$;

-- 첫 이벤트: 「나나」 같이 보기 · 12월 2주차부터 2주(12.7 월 ~ 12.20 일, 한국 시간)
insert into public.events (slug, title, author, series, vols, blurb, starts_at, ends_at)
values ('nana', '「나나」 같이 보기', '야자와 아이', '나나', 21,
        '두 나나의 이야기를 권별로 같이 읽어요. 재미있던 컷에 한 줄을 달아 주세요.',
        '2026-12-07 00:00:00+09', '2026-12-20 23:59:59+09')
on conflict (slug) do nothing;
