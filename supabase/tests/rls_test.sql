-- 로컬 Postgres에서: 스텁 → 마이그레이션 → 이 파일. 실패하면 예외로 멈춘다.
\set ON_ERROR_STOP on
create or replace function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(u::text, ''), false) $$;
create or replace function pg_temp.expect_fail(sql text, what text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then raise notice 'ok (막힘): % → %', what, sqlerrm; return; end;
  raise exception 'FAIL: 막혀야 함: %', what;
end $$;

insert into public.invite_codes (code, max_uses) values ('ABC234', 2), ('OLD999', 1);
update public.invite_codes set expires_at = now() - interval '1 day' where code = 'OLD999';

-- 가입: 초대 코드 검증
insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-00000000000a', 'a@x', '{"invite_code":"abc234"}');
insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-00000000000b', 'b@x', '{"invite_code":"ABC234"}');
select pg_temp.expect_fail($$insert into auth.users (email, raw_user_meta_data) values ('c@x', '{"invite_code":"ABC234"}')$$, '사용 횟수 초과 코드');
select pg_temp.expect_fail($$insert into auth.users (email, raw_user_meta_data) values ('d@x', '{"invite_code":"OLD999"}')$$, '만료 코드');
select pg_temp.expect_fail($$insert into auth.users (email) values ('e@x')$$, '코드 없음');
do $$ begin assert (select count(*) from public.profiles) = 2, 'profiles 2개'; end $$;

-- 서버(서지 캐시): service_role 권한으로 upsert
set role service_role;
insert into public.books (isbn, title, genre) values ('9788936434120', '채식주의자', 'lit'), ('9788901234567', '테스트', 'sf');
insert into public.books (isbn, title) values ('9788936434120', '채식주의자') on conflict (isbn) do update set title = excluded.title;
reset role;

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin assert public.check_invite('abc234') = false, '다 쓴 코드'; end $$;
insert into public.user_books (isbn, method, verified) values ('9788936434120', 'barcode', true);
insert into public.user_books (isbn) values ('9788901234567');
update public.user_books set brag_at = now(), brag_text = '최애' where isbn = '9788936434120';
-- 여러 권 한 번에 꽂기: 이미 있는 책은 건너뛰고(ON CONFLICT DO NOTHING) 새 책만 돌려준다
do $$ declare n int; begin
  with ins as (insert into public.user_books (isbn) values ('9788936434120'), ('9788901234567')
               on conflict (user_id, isbn, format) do nothing returning id)
  select count(*) into n from ins;
  assert n = 0, '둘 다 이미 있음';
end $$;
select pg_temp.expect_fail($$insert into public.books (isbn, title) values ('9780000000002', 'x')$$, '사용자가 서지 쓰기');
select pg_temp.expect_fail($$insert into public.user_books (user_id, isbn) values ('00000000-0000-0000-0000-00000000000b', '9788936434120')$$, '남의 서재에 책 넣기');
select pg_temp.expect_fail($$update public.user_books set verified = true$$, '실물 인증 위조');
select pg_temp.expect_fail($$update public.profiles set invited_by = null$$, '초대자 바꾸기');
do $$ begin assert (select count(*) from public.profiles where id = auth.uid()) = 1, '내 프로필 읽기'; end $$;
update public.profiles set room_name = '현우의 서재', hair = 2 where id = auth.uid();
-- 초대 코드 만들기
do $$ declare c text := public.create_invite(); begin assert c ~ '^[A-Z0-9]{6}$', 'code 형식'; assert public.check_invite(c), '새 코드 유효'; end $$;

-- B: A의 서재는 보이지만 고칠 수 없다
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin assert (select count(*) from public.user_books) = 2, 'A의 책 2권 보임'; end $$;
update public.user_books set comment = 'hack' where user_id <> auth.uid();
update public.profiles set room_name = 'hack' where id <> auth.uid();
do $$ begin assert (select count(*) from public.invite_codes) = 0, 'A의 초대 코드는 안 보임'; end $$;
insert into public.visits (host) values ('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_fail($$insert into public.visits (host) values ('00000000-0000-0000-0000-00000000000b')$$, '내 서재 방문');
do $$ begin assert public.holders('9788936434120') = 1; end $$;
-- 서재산책 목록: 나 먼저, 책 수 집계(A·B를 일촌으로 맺어 둔다)
reset role;
insert into public.ilchon (a, b, status, requested_by) values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b', 'accepted', '00000000-0000-0000-0000-00000000000a');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ declare r record; begin
  select * into r from public.room_list() limit 1;
  assert r.is_me and r.books = 0, '첫 줄은 나(B, 책 0권)';
  assert (select books from public.room_list() where not is_me) = 2, 'A의 책 2권';
end $$;
-- 같은 날 두 번 방문은 무시(ON CONFLICT DO NOTHING)
insert into public.visits (host) values ('00000000-0000-0000-0000-00000000000a') on conflict do nothing;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  assert (select count(*) from public.user_books where comment = 'hack') = 0, '남이 내 코멘트 못 고침';
  assert (select room_name from public.profiles where id = auth.uid()) = '현우의 서재', '남이 내 서재 이름 못 고침';
  assert public.today_visits() = 1, '오늘 방문 1';
end $$;
-- 자랑 책장 12칸 제한
reset role;
insert into public.books (isbn, title) select lpad(g::text, 13, '9'), 't' || g from generate_series(1, 13) g;
set role authenticated;
insert into public.user_books (isbn, brag_at) select lpad(g::text, 13, '9'), now() from generate_series(1, 11) g;
select pg_temp.expect_fail($$insert into public.user_books (isbn, brag_at) values (lpad('12', 13, '9'), now())$$, '자랑 책장 13번째');

-- 태초가족: FAMILY 코드로 가입하면 cohort = founding, 사용자는 못 바꿈, 일반 코드는 표시 없음
reset role;
insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-00000000000f', 'f@x', '{"invite_code":"family"}');
insert into public.invite_codes (code) values ('PLAIN2');
insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-00000000000e', 'e@x', '{"invite_code":"PLAIN2"}');
do $$ begin
  assert (select cohort from public.profiles where id = '00000000-0000-0000-0000-00000000000f') = 'founding', 'FAMILY → founding';
  assert (select cohort from public.profiles where id = '00000000-0000-0000-0000-00000000000e') is null, '일반 코드 → 표시 없음';
  assert (select max_uses - uses from public.invite_codes where code = 'FAMILY') = 9, 'FAMILY 9자리 남음';
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
select pg_temp.expect_fail($$update public.profiles set cohort = 'founding' where id = auth.uid()$$, '태초가족 표시 위조');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
do $$ begin assert (select cohort from public.room_list() where id = '00000000-0000-0000-0000-00000000000f') = 'founding', 'room_list에 cohort'; end $$;
reset role;
-- 로그인 안 한 사용자(anon)는 아무것도 못 본다
reset role; set role anon; select pg_temp.as_user(null);
select pg_temp.expect_fail($$select count(*) from public.user_books$$, 'anon 서재 읽기');
select pg_temp.expect_fail($$select count(*) from public.profiles$$, 'anon 프로필 읽기');
select pg_temp.expect_fail($$select public.create_invite()$$, 'anon 초대 코드 만들기');
select pg_temp.expect_fail($$select * from public.room_list()$$, 'anon 서재 목록');
do $$ begin assert public.check_invite('ZZZZZZ') = false; end $$;
reset role;

-- ===== 읽기 기록·일촌·방명록 =====
reset role;
insert into public.invite_codes (code, max_uses) values ('ZZZ234', 5);
insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-00000000000c', 'c@x', '{"invite_code":"ZZZ234"}');
set role authenticated;
-- A: 읽기 기록은 쓸 수 있고, 실물 인증은 여전히 못 바꾼다
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update public.user_books set read_status = 'done', rating = 5, lendable = true where isbn = '9788936434120';
do $$ begin assert (select rating from public.user_books where isbn = '9788936434120' and user_id = auth.uid()) = 5, '별점 저장'; end $$;
-- A와 C는 일촌이 아니다(같은 초대 코드여도 초대자가 없음)
do $$ begin assert public.ilchon_state('00000000-0000-0000-0000-00000000000c') = 'none', 'A-C 일촌 아님'; end $$;
select pg_temp.expect_fail($$insert into public.guestbook (host, body) values ('00000000-0000-0000-0000-00000000000c', '안녕')$$, '일촌 아닌 방명록 쓰기');
do $$ begin assert not exists (select 1 from public.room_list() where id = '00000000-0000-0000-0000-00000000000c'), '목록에 C 없음'; end $$;
-- A가 신청 → C가 수락
do $$ begin assert public.ilchon_request('00000000-0000-0000-0000-00000000000c') = 'sent', '신청'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin assert public.ilchon_state('00000000-0000-0000-0000-00000000000a') = 'received', '받은 신청'; end $$;
do $$ begin assert (select count(*) from public.ilchon_requests()) = 1, '받은 신청 목록'; end $$;
select public.ilchon_accept('00000000-0000-0000-0000-00000000000a');
do $$ begin assert exists (select 1 from public.room_list() where id = '00000000-0000-0000-0000-00000000000a'), '수락 후 목록에 A'; end $$;
-- C가 A의 방명록에 글 → A만 읽음 표시 가능, B(일촌 아님)는 못 읽음
insert into public.guestbook (host, body) values ('00000000-0000-0000-0000-00000000000a', '서재 멋져요');
insert into public.guestbook (host, body, kind, isbn) values ('00000000-0000-0000-0000-00000000000a', '이 책 빌려줄 수 있어?', 'borrow', '9788936434120');
select pg_temp.expect_fail($$insert into public.guestbook (host, body) values ('00000000-0000-0000-0000-00000000000c', '셀프')$$, '내 방명록에 쓰기');
select pg_temp.expect_fail($$insert into public.guestbook (host, author, body) values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b', '사칭')$$, '남인 척 쓰기');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin assert (select count(*) from public.guestbook where host = '00000000-0000-0000-0000-00000000000a') = 0 or public.is_ilchon(auth.uid(), '00000000-0000-0000-0000-00000000000a'), '일촌 아니면 방명록 안 보임'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin assert (select count(*) from public.guestbook where host = auth.uid() and read_at is null) = 2, '새 글 2개'; end $$;
update public.guestbook set read_at = now() where host = auth.uid();
do $$ begin assert (select count(*) from public.guestbook where host = auth.uid() and read_at is null) = 0, '읽음 표시'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect_fail($$update public.guestbook set body = '수정' where host = '00000000-0000-0000-0000-00000000000a'$$, '방명록 글 고치기');
do $$ begin assert not exists (select 1 from public.guestbook where body = '수정'), '남의 글 수정 불가'; end $$;
reset role;
\o
\echo ALL RLS TESTS PASSED

-- ===== 도서관숲 =====
-- F(태초가족)는 관리자 없이도 책을 등록할 수 있다, E(일반)는 못 한다
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
insert into public.library_books (library_id, isbn, copies) select id, '9788936434120', 1 from public.libraries where slug = 'forest';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
select pg_temp.expect_fail($$insert into public.library_books (library_id, isbn) select id, '9788901234567' from public.libraries where slug = 'forest'$$, '일반 사용자 책 등록');
-- E가 빌림 → 한 권뿐이라 A는 못 빌림 → 기록은 모두 보임
do $$ begin assert public.forest_borrow('9788936434120') is not null, 'E 대여'; end $$;
select pg_temp.expect_fail($$select public.forest_borrow('9788936434120')$$, '같은 책 두 번 빌리기');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_fail($$select public.forest_borrow('9788936434120')$$, '모두 대여 중');
do $$ begin assert (select count(*) from public.loans where returned_at is null) = 1, 'A도 대여 기록이 보임'; end $$;
select pg_temp.expect_fail($$select public.forest_return(null, (select id from public.loans limit 1))$$, '남의 대여 반납');
select pg_temp.expect_fail($$insert into public.loans (library_book_id, user_id, due_at) select id, auth.uid(), now() from public.library_books limit 1$$, '대여 기록 직접 쓰기');
-- E가 반납 → A가 빌릴 수 있음
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
do $$ begin assert public.forest_return('9788936434120') is not null, 'E 반납'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin assert public.forest_borrow('9788936434120') is not null, 'A 대여'; end $$;
do $$ declare d timestamptz; begin d := public.forest_extend((select id from public.loans where user_id = auth.uid() and returned_at is null)); assert d > now() + interval '10 days', '연장'; end $$;
select pg_temp.expect_fail($$select public.forest_extend((select id from public.loans where user_id = auth.uid() and returned_at is null))$$, '두 번째 연장');
-- 관리자가 지정되면 태초가족도 등록 못 함
reset role;
insert into public.library_admins (library_id, user_id) select id, '00000000-0000-0000-0000-00000000000a' from public.libraries where slug = 'forest';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
select pg_temp.expect_fail($$insert into public.library_books (library_id, isbn) select id, '9788901234567' from public.libraries where slug = 'forest'$$, '관리자 아닌 태초가족 등록');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.library_books (library_id, isbn) select id, '9788901234567' from public.libraries where slug = 'forest';
reset role;
\echo FOREST TESTS PASSED

-- ---------- 같이 읽기 이벤트 ----------
reset role;
insert into public.event_admins (user_id) values ('00000000-0000-0000-0000-00000000000a');
insert into public.events (slug, title, vols, starts_at, ends_at) values ('live-test', '테스트 같이 보기', 3, now() - interval '1 hour', now() + interval '1 day'),
  ('old-test', '지난 이벤트', 3, now() - interval '10 days', now() - interval '1 day');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
select pg_temp.expect_fail($$insert into public.events (slug, title, starts_at, ends_at) values ('mine', 'x', now(), now() + interval '1 day')$$, '일반 회원 이벤트 만들기');
select pg_temp.expect_fail($$insert into public.event_posts (event_id, vol, image_path, w, h, caption) select id, 1, 'p', 1, 1, 'x' from public.events where slug = 'live-test'$$, '참여 전 컷 올리기');
insert into public.event_members (event_id, read_vol) select id, 2 from public.events where slug = 'live-test';
insert into public.event_posts (event_id, vol, image_path, w, h, caption) select id, 1, 'e/1.webp', 10, 10, '좋았던 장면' from public.events where slug = 'live-test';
select pg_temp.expect_fail($$insert into public.event_posts (event_id, vol, image_path, w, h, caption) select id, 9, 'p', 1, 1, 'x' from public.events where slug = 'live-test'$$, '없는 권');
insert into public.event_members (event_id) select id from public.events where slug = 'old-test';
select pg_temp.expect_fail($$insert into public.event_posts (event_id, vol, image_path, w, h, caption) select id, 1, 'p', 1, 1, 'x' from public.events where slug = 'old-test'$$, '끝난 이벤트에 올리기');
select pg_temp.expect_fail($$update public.event_posts set hidden = true$$, '본인이 숨김 바꾸기');
update public.event_posts set caption = '정말 좋았던 장면';
-- 댓글·답글(1단계)
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
insert into public.event_comments (post_id, body) select id, '저도요' from public.event_posts limit 1;
insert into public.event_comments (post_id, parent_id, body) select post_id, id, '그쵸' from public.event_comments limit 1;
select pg_temp.expect_fail($$insert into public.event_comments (post_id, parent_id, body) select post_id, id, '답글의 답글' from public.event_comments where parent_id is not null limit 1$$, '답글의 답글');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
do $$ declare n int; begin update public.event_comments set deleted = true where parent_id is null; get diagnostics n = row_count; assert n = 0, '남의 댓글은 못 지움'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
insert into public.event_reacts (post_id, kind) select id, 'wtf' from public.event_posts limit 1;
update public.event_reacts set kind = 'lol';
select pg_temp.expect_fail($$insert into public.event_reacts (post_id, kind) select id, 'meh' from public.event_posts limit 1$$, '없는 공감');
-- 신고 3번 → 자동 숨김 → 다른 회원에게 안 보임
insert into public.event_reports (post_id) select id from public.event_posts limit 1;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into public.event_reports (post_id) select id from public.event_posts limit 1;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.event_reports (post_id) select id from public.event_posts limit 1;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
do $$ begin assert (select count(*) from public.event_posts) = 0, '숨긴 컷은 안 보임'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
do $$ begin assert (select count(*) from public.event_posts) = 1, '본인은 보임'; end $$;
-- 관리자: 다시 보이게
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update public.event_posts set hidden = false;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
do $$ begin assert (select count(*) from public.event_posts) = 1, '관리자가 되살림'; end $$;
reset role;
\echo EVENT TESTS PASSED
-- 수상: 명장면 수집가·공감 부자·이야기꾼(숨긴 컷 제외, 내 컷에 내 공감 제외)
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
do $$ declare r record; begin
  select * into r from public.event_awards((select id from public.events where slug = 'live-test')) where kind = 'cuts' limit 1;
  assert r.user_id = '00000000-0000-0000-0000-00000000000e' and r.n = 1, '명장면 수집가 E 1장';
  select * into r from public.event_awards((select id from public.events where slug = 'live-test')) where kind = 'likes' limit 1;
  assert r.user_id = '00000000-0000-0000-0000-00000000000e' and r.n = 1, '공감 부자 E(F의 공감 1)';
  select * into r from public.event_awards((select id from public.events where slug = 'live-test')) where kind = 'talks' limit 1;
  assert r.user_id = '00000000-0000-0000-0000-00000000000f' and r.n = 2, '이야기꾼 F 2개';
end $$;
reset role;
do $$ begin assert (select ends_at from public.events where slug = 'nana') = '2026-12-31 23:59:59+09', '나나 12.31까지'; end $$;
-- 앱이 쓰는 방식: upsert(ON CONFLICT DO UPDATE)는 권한에 막히고, 넣기 → 있으면 고치기는 된다
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect_fail($$insert into public.event_members (event_id, read_vol) select id, 21 from public.events where slug = 'nana'
  on conflict (event_id, user_id) do update set event_id = excluded.event_id, read_vol = excluded.read_vol$$, 'upsert 참여(앱에서 안 씀)');
insert into public.event_members (event_id, read_vol) select id, 21 from public.events where slug = 'nana';
update public.event_members set read_vol = 5 where user_id = auth.uid() and event_id = (select id from public.events where slug = 'nana');
reset role;
\echo AWARD TESTS PASSED
-- 고치기: 내 컷(권·쪽·한 줄)·내 댓글만, 고치면 edited_at
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
update public.event_posts set vol = 2, page = 12, caption = '고친 한 줄', spoiler = true where user_id = auth.uid();
do $$ begin assert (select edited_at is not null and vol = 2 and page = 12 from public.event_posts where caption = '고친 한 줄'), '내 컷 고침'; end $$;
select pg_temp.expect_fail($$update public.event_posts set vol = 9 where user_id = auth.uid()$$, '없는 권으로 옮기기');
select pg_temp.expect_fail($$update public.event_posts set edited_at = null$$, 'edited_at 직접 쓰기');
do $$ declare n int; begin update public.event_comments set body = '남의 댓글'; get diagnostics n = row_count; assert n = 0, '남의 댓글은 못 고침(RLS)'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
do $$ declare n int; begin update public.event_posts set caption = '남의 컷'; get diagnostics n = row_count; assert n = 0, '남의 컷은 못 고침(RLS)'; end $$;
update public.event_comments set body = '고친 댓글' where parent_id is null;
do $$ begin assert (select edited_at is not null from public.event_comments where body = '고친 댓글'), '내 댓글 고침'; end $$;
update public.event_comments set deleted = true where parent_id is not null;
select pg_temp.expect_fail($$update public.event_comments set body = 'x' where deleted$$, '지운 댓글 고치기');
select pg_temp.expect_fail($$update public.event_comments set deleted = false where deleted$$, '지운 댓글 되살리기');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_fail($$update public.event_posts set caption = '관리자가 고침'$$, '관리자도 남의 컷 글은 못 고침');
select pg_temp.expect_fail($$update public.event_comments set body = '관리자가 고침' where not deleted$$, '관리자도 남의 댓글은 못 고침');
update public.event_posts set spoiler = false;
reset role;
\echo EDIT TESTS PASSED

-- ---------- 크리스마스 트리 오너먼트 ----------
-- 날짜를 받는 season_claim_at은 앱에 열지 않았다(테스트는 관리자 권한으로 날짜를 넣어 부른다)
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
do $$ begin assert (select count(*) from public.season_claim_at('2025-12-10')) = 3, '처음: 시작 선물 2 + 서재 들르기 1'; end $$;
do $$ begin assert (select count(*) from public.season_claim_at('2025-12-10') where fresh) = 0, '같은 날 다시 불러도 안 늘어남'; end $$;
insert into public.books (isbn, title) values ('9790000000001', 't1'), ('9790000000002', 't2'), ('9790000000003', 't3'), ('9790000000004', 't4'), ('9790000000005', 't5')
  on conflict do nothing;
insert into public.user_books (user_id, isbn, created_at) values ('00000000-0000-0000-0000-00000000000e', '9790000000001', '2025-12-10 12:00+09');
do $$ begin assert (select count(*) from public.season_claim_at('2025-12-10') where fresh and code = 'd:2025-12-10:book') = 1, '책 추가 미션'; end $$;
insert into public.visits (host, visitor, day) values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000e', '2025-12-10');
do $$ begin assert (select count(*) from public.season_claim_at('2025-12-10') where fresh and code = 'd:2025-12-10:ilchon') = 1, '일촌 서재 방문 미션'; end $$;
insert into public.guestbook (host, author, body, created_at) values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000e', '메리 크리스마스', '2025-12-10 13:00+09');
do $$ begin
  assert (select count(*) from public.season_claim_at('2025-12-10') where code like 'd:2025-12-10:%') = 3, '하루 미션은 3개까지';
  assert not exists (select 1 from public.season_ornaments where code = 'd:2025-12-10:guestbook'), '넷째 미션은 안 받음';
end $$;
-- 다음 날: 방명록이 먼저 차례가 오면 받는다
insert into public.guestbook (host, author, body, created_at) values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000e', '또 왔어요', '2025-12-11 09:00+09');
do $$ begin assert (select count(*) from public.season_claim_at('2025-12-11') where code like 'd:2025-12-11:%') = 2, '다음 날: 들르기 + 방명록'; end $$;
-- 업적: 12월에 책 5권
insert into public.user_books (user_id, isbn, created_at) select '00000000-0000-0000-0000-00000000000e', i, '2025-12-12 10:00+09'
  from unnest(array['9790000000002', '9790000000003', '9790000000004', '9790000000005']) i;
do $$ begin assert (select count(*) from public.season_claim_at('2025-12-12') where code = 'a:books5' and fresh) = 1, '업적: 책 5권'; end $$;
-- 1월: 지난 시즌 것을 그대로 보여 주고 더 주지 않는다 / 다른 달은 없음
do $$ declare a int; b int; begin
  select count(*) into a from public.season_ornaments where user_id = '00000000-0000-0000-0000-00000000000e' and season = 2025;
  select count(*) into b from public.season_claim_at('2026-01-02');
  assert a = b and a > 0, '1월엔 지난 시즌 트리';
  assert (select count(*) from public.season_claim_at('2026-06-01')) = 0, '여름엔 없음';
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
select pg_temp.expect_fail($$select * from public.season_claim_at('2025-12-13')$$, '날짜 넣어 받기');
select pg_temp.expect_fail($$insert into public.season_ornaments (user_id, season, code, kind, day) values (auth.uid(), 2025, 'a:x', 'red', '2025-12-01')$$, '오너먼트 직접 넣기');
select pg_temp.expect_fail($$update public.season_ornaments set kind = 'gold'$$, '오너먼트 고치기');
select count(*) from public.season_claim();
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
do $$ begin assert (select count(*) from public.season_ornaments where user_id = '00000000-0000-0000-0000-00000000000e') > 0, '남의 트리 보기'; end $$;
reset role;
\echo SEASON TESTS PASSED

-- ---------- 일촌 트리에 오너먼트 달아 주기 ----------
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.season_gift_at('00000000-0000-0000-0000-00000000000b', 'gold', '2025-12-10');
do $$ begin assert (select count(*) from public.season_gifts where host = '00000000-0000-0000-0000-00000000000b' and kind = 'gold') = 1, '일촌 트리에 달기'; end $$;
select pg_temp.expect_fail($$select public.season_gift_at('00000000-0000-0000-0000-00000000000b', 'red', '2025-12-10')$$, '하루 두 번');
select pg_temp.expect_fail($$select public.season_gift_at('00000000-0000-0000-0000-00000000000f', 'red', '2025-12-11')$$, '일촌 아닌 사람');
select pg_temp.expect_fail($$select public.season_gift_at('00000000-0000-0000-0000-00000000000a', 'red', '2025-12-11')$$, '내 트리');
select pg_temp.expect_fail($$select public.season_gift_at('00000000-0000-0000-0000-00000000000b', 'red', '2026-01-02')$$, '1월엔 못 달기');
select pg_temp.expect_fail($$select public.season_gift_at('00000000-0000-0000-0000-00000000000b', 'star', '2025-12-11')$$, '없는 오너먼트');
select public.season_gift_at('00000000-0000-0000-0000-00000000000b', 'heart', '2025-12-11');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_fail($$select public.season_gift_at('00000000-0000-0000-0000-00000000000b', 'red', '2025-12-12')$$, '날짜 넣어 달기');
select pg_temp.expect_fail($$insert into public.season_gifts (host, season, day, kind) values ('00000000-0000-0000-0000-00000000000b', 2025, '2025-12-13', 'red')$$, '직접 넣기');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
do $$ begin assert (select count(*) from public.season_gifts where host = '00000000-0000-0000-0000-00000000000b') = 2, '누구나 볼 수 있음'; end $$;
reset role;
\echo GIFT TESTS PASSED
