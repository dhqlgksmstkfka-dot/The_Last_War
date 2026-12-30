\set ON_ERROR_STOP on
insert into auth.users values
  ('00000000-0000-0000-0000-00000000000a'),
  ('00000000-0000-0000-0000-00000000000b'),
  ('00000000-0000-0000-0000-00000000000c');

create function public.expect_error(p_sql text, p_label text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    raise notice 'OK   % (%)', p_label, sqlerrm; return; end;
  raise exception 'FAIL %', p_label;
end $$;
grant execute on function public.expect_error(text, text) to authenticated, service_role, anon;

set role service_role;
select public.create_game('00000000-0000-0000-0000-00000000000a', 'allies', 'CODE1', '0.3',
  '{"allies":{"ras":40,"attackChips":10,"defenseChips":10,"attackReserve":3,"defenseReserve":3},"axis":{"ras":40,"attackChips":10,"defenseChips":10,"attackReserve":3,"defenseReserve":3}}',
  array['t1','t2']) as game \gset
select public.join_game('00000000-0000-0000-0000-00000000000b', 'CODE1',
  '{"allies":{"ras":40,"attackChips":10,"defenseChips":10,"attackReserve":3,"defenseReserve":3},"axis":{"ras":40,"attackChips":10,"defenseChips":10,"attackReserve":3,"defenseReserve":3}}');
select public.expect_error($$select public.join_game('00000000-0000-0000-0000-00000000000c','CODE1','{}')$$,
  '세 번째 참가 거절');

select set_config('test.state', public.get_game_snapshot(:'game')::text, false) \g /dev/null
select public.commit_game_state(:'game', 1, '00000000-0000-0000-0000-00000000000a', 'test', '{}',
  current_setting('test.state')::jsonb) as new_version;
select public.expect_error(format($$select public.commit_game_state(%L, 1,
  '00000000-0000-0000-0000-00000000000a', 'test', '{}', current_setting('test.state')::jsonb)$$, :'game'),
  '오래된 버전 저장 거절');
select public.expect_error(format($$update public.game_players set ras = -1 where game_id = %L$$, :'game'),
  '음수 라스 거절');
select public.expect_error(format($$update public.game_players set ras = 66 where game_id = %L$$, :'game'),
  '라스 65 초과 거절');
select public.expect_error(format($$update public.territory_states set attack_soldiers = 1 where game_id = %L$$, :'game'),
  '중립 영토 병력 거절');

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select case when count(*) = 1 then 'OK   참가자 조회' else 'FAIL 참가자 조회' end from public.games;
select public.expect_error('update public.game_players set ras = 65', '참가자의 직접 수정 거절');
select public.expect_error('insert into public.games (invite_code, rules_version) values (''x'',''x'')', '직접 생성 거절');
select public.expect_error(format($$select public.commit_game_state(%L, 2,
  '00000000-0000-0000-0000-00000000000a', 'test', '{}', '{}')$$, :'game'), '클라이언트의 저장 함수 호출 거절');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select case when count(*) = 0 then 'OK   비참가자에게 숨김' else 'FAIL 비참가자에게 숨김' end from public.games;
select case when public.get_game_snapshot(:'game') is null then 'OK   비참가자 스냅샷 없음' else 'FAIL 스냅샷 노출' end;

set role anon;
select public.expect_error('select * from public.games', '비로그인 조회 거절');

-- 아이디 계정
set role service_role;
update public.profiles set display_name = 'Garam' where id = '00000000-0000-0000-0000-00000000000a';
select public.expect_error($$update public.profiles set display_name = 'garam' where id = '00000000-0000-0000-0000-00000000000b'$$,
  '닉네임 중복 거절 (대소문자 무시)');
select case when count(*) filter (where ok) = 5 then 'OK   IP당 가입 5회 제한' else 'FAIL 가입 제한' end
  from (select public.register_signup_attempt('h') as ok from generate_series(1, 8)) s;
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select public.expect_error($$select public.register_signup_attempt('x')$$, '클라이언트의 가입 기록 함수 호출 거절');
update public.profiles set display_name = '사칭' where id = '00000000-0000-0000-0000-00000000000a';
select case when display_name = 'Garam' then 'OK   가입 함수 밖의 계정은 닉네임 변경 불가' else 'FAIL 닉네임 변경' end
  from public.profiles where id = '00000000-0000-0000-0000-00000000000a';
set request.jwt.claims = '{"app_metadata":{"account":"username"}}';
update public.profiles set display_name = '나래' where id = '00000000-0000-0000-0000-00000000000a';
select case when display_name = '나래' then 'OK   본인 닉네임 변경' else 'FAIL 본인 닉네임 변경' end
  from public.profiles where id = '00000000-0000-0000-0000-00000000000a';
