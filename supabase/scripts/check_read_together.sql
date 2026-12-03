-- 같이 읽기 설정 점검: SQL Editor에 붙여 넣고 Run → 항목마다 ✅ / ❌
-- (아무것도 바꾸지 않는다. 읽기만)
with checks(n, item, ok, detail) as (
  select 1, '표 7개(events·참여·컷·댓글·공감·신고·관리자)',
    (select count(*) = 7 from information_schema.tables where table_schema = 'public'
       and table_name in ('events','event_members','event_posts','event_comments','event_reacts','event_reports','event_admins')),
    (select string_agg(table_name, ', ') from information_schema.tables where table_schema = 'public' and table_name like 'event%')
  union all select 2, '권한 규칙(RLS) 켜짐',
    (select bool_and(relrowsecurity) from pg_class where relname in ('events','event_members','event_posts','event_comments','event_reacts','event_reports','event_admins') and relnamespace = 'public'::regnamespace),
    (select count(*)::text || '개 정책' from pg_policies where schemaname = 'public' and tablename like 'event%')
  union all select 3, '관리자 지정(riotlunar@gmail.com)',
    exists (select 1 from public.event_admins a join auth.users u on u.id = a.user_id where lower(u.email) = 'riotlunar@gmail.com'),
    (select coalesce(string_agg(u.email, ', '), '없음 — riotlunar 계정으로 가입 후 첫 SQL을 다시 실행') from public.event_admins a join auth.users u on u.id = a.user_id)
  union all select 4, '「나나」 이벤트(21권 · 12.7 ~ 12.31)',
    exists (select 1 from public.events where slug = 'nana' and vols = 21
              and starts_at = '2026-12-07 00:00:00+09' and ends_at = '2026-12-31 23:59:59+09'),
    (select coalesce(title || ' · ' || vols || '권 · ' || to_char(starts_at at time zone 'Asia/Seoul', 'MM.DD HH24:MI') || ' ~ ' || to_char(ends_at at time zone 'Asia/Seoul', 'MM.DD HH24:MI'), '없음') from public.events where slug = 'nana')
  union all select 5, '컷 하루 50장 규칙',
    (select prosrc like '%>= 50%' from pg_proc where proname = 'event_post_guard'),
    (select case when prosrc like '%>= 50%' then '50장' when prosrc like '%>= 10%' then '아직 10장 — 두 번째 SQL을 실행' else '?' end from pg_proc where proname = 'event_post_guard')
  union all select 6, '답글 1단계·신고 3번 자동 숨김·숨김 보호',
    (select count(*) = 4 from pg_trigger where tgname in ('event_post_guard','event_comment_guard','event_report_hide','event_post_hide_guard')),
    (select string_agg(tgname, ', ') from pg_trigger where tgname like 'event%')
  union all select 7, '수상 집계 함수(명장면 수집가·공감 부자·이야기꾼)',
    exists (select 1 from pg_proc where proname = 'event_awards'), '함수 event_awards'
  union all select 8, '이미지 저장소(비공개 event-cuts)',
    exists (select 1 from storage.buckets where id = 'event-cuts' and not public),
    (select coalesce(case when public then '공개로 되어 있음 — 비공개로 바꿔 주세요' else '비공개 · 최대 ' || (file_size_limit / 1024) || 'KB' end, '없음') from storage.buckets where id = 'event-cuts')
  union all select 9, '저장소 권한(회원 보기·본인 폴더에만 올리기·지우기)',
    (select count(*) = 3 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'event_cuts_%'),
    (select coalesce(string_agg(policyname, ', '), '없음') from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'event_cuts_%')
  union all select 10, '로그인 회원 읽기 권한',
    has_table_privilege('authenticated', 'public.event_posts', 'select') and has_function_privilege('authenticated', 'public.event_awards(uuid)', 'execute'),
    '컷 읽기 · 수상 함수 실행'
)
select n as "번호", case when ok then '✅' else '❌' end as "결과", item as "항목", detail as "내용" from checks order by n;
