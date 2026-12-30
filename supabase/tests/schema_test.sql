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
select public.create_game('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b', 'allies', 'CODE1', '0.3',
  '{"allies":{"ras":40,"attackChips":10,"defenseChips":10,"attackReserve":3,"defenseReserve":3},"axis":{"ras":40,"attackChips":10,"defenseChips":10,"attackReserve":3,"defenseReserve":3}}',
  array['t1','t2']) as game \gset
select public.expect_error(format($$select public.accept_invite('00000000-0000-0000-0000-00000000000c', %L, 'axis', '{}')$$, :'game'),
  '신청받지 않은 사람의 수락 거절');
select public.accept_invite('00000000-0000-0000-0000-00000000000b', :'game', 'allies',
  '{"allies":{"ras":40,"attackChips":10,"defenseChips":10,"attackReserve":3,"defenseReserve":3},"axis":{"ras":40,"attackChips":10,"defenseChips":10,"attackReserve":3,"defenseReserve":3}}') \g /dev/null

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

-- ---------- 신청과 자리 비움 ----------
reset role;
reset request.jwt.claims;
update auth.users set email = 'player_c@users.factionwar.invalid',
  raw_app_meta_data = '{"account":"username"}' where id = '00000000-0000-0000-0000-00000000000c';
set role service_role;
select case when public.find_player('player_c') = '00000000-0000-0000-0000-00000000000c'
  and public.find_player('player_x') is null then 'OK   아이디로 찾기' else 'FAIL 아이디로 찾기' end;
select public.create_game('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000c', 'allies', 'CODE2', '0.3',
  '{"allies":{"ras":40,"attackChips":10,"defenseChips":10,"attackReserve":3,"defenseReserve":3}}', array['t1']) as g2 \gset
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select case when count(*) = 1 then 'OK   받은 신청 조회' else 'FAIL 받은 신청' end from public.my_invites();
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select case when count(*) = 0 then 'OK   남의 신청은 안 보임' else 'FAIL 남의 신청' end from public.my_invites();
select case when public.heartbeat(:'g2')->>'status' = 'gone' then 'OK   비참가자 신호 무시' else 'FAIL 신호' end;
select public.expect_error('select public.find_player(''player_c'')', '클라이언트의 아이디 조회 거절');
reset role;
update public.game_players set last_seen = now() - interval '1 minute' where game_id = :'g2';
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select case when count(*) = 0 then 'OK   자리에 없는 사람의 신청은 숨김' else 'FAIL 신청 숨김' end from public.my_invites();
set role service_role;
select public.expect_error(format($$select public.accept_invite('00000000-0000-0000-0000-00000000000c', %L, 'axis', '{}')$$, :'g2'),
  '자리에 없는 사람의 신청은 수락 불가');

-- 진행 중인 게임(a=연합국, b=추축국)으로 승패 확인
reset role;
create function public.scene(p_game uuid, a_seen int, a_since int, b_seen int, b_since int) returns void
language sql security definer as $$
  update public.games set status = 'playing', winner = null, forfeit = false where id = p_game;
  update public.game_players set
    last_seen = now() - make_interval(secs => case faction when 'allies' then a_seen else b_seen end),
    present_since = now() - make_interval(secs => case faction when 'allies' then a_since else b_since end)
  where game_id = p_game;
$$;
create function public.check_beat(p_game uuid, p_user text, p_status text, p_winner text, p_label text) returns text
language plpgsql as $$
declare v text; w text;
begin
  perform set_config('request.jwt.claim.sub', p_user, true);
  v := public.heartbeat(p_game)->>'status';
  select winner::text into w from public.games where id = p_game;
  if v = p_status and w is not distinct from p_winner then return 'OK   ' || p_label; end if;
  raise exception 'FAIL % (% %)', p_label, v, w;
end $$;
\set a '00000000-0000-0000-0000-00000000000a'
\set b '00000000-0000-0000-0000-00000000000b'
set role authenticated;
select public.scene(:'game', 1, 100, 15, 100);
select public.check_beat(:'game', :'a', 'playing', null, '15초 자리 비움: 계속 진행');
select public.scene(:'game', 1, 100, 25, 100);
select public.check_beat(:'game', :'a', 'finished', 'allies', '상대가 20초 넘게 없음: 남은 사람 승리');
set request.jwt.claim.sub = :'a';
select case when (public.get_game_snapshot(:'game')->>'forfeit')::boolean then 'OK   이탈 승리 표시' else 'FAIL 표시' end;
select public.scene(:'game', 30, 100, 1, 100);
select public.check_beat(:'game', :'a', 'finished', 'axis', '늦게 돌아온 사람이 먼저 신호해도 남은 사람 승리');
select public.scene(:'game', 1, 1, 60, 100);
select public.check_beat(:'game', :'a', 'playing', null, '상대보다 늦게 돌아온 사람은 바로 이기지 않음');
select public.scene(:'game', 50, 100, 40, 100);
select public.check_beat(:'game', :'a', 'playing', null, '둘 다 떠남: 돌아와도 바로 이기지 않음');
reset role;
update public.game_players set last_seen = now() - interval '1 second', present_since = now() - interval '25 seconds'
  where game_id = :'game' and faction = 'allies';
set role authenticated;
select public.check_beat(:'game', :'a', 'finished', 'allies', '돌아와 20초 기다려도 상대가 없으면 승리');

-- 수락할 때 받은 진영이 적용된다
reset role;
update public.game_players set last_seen = now() where game_id = :'g2';
set role service_role;
select public.accept_invite('00000000-0000-0000-0000-00000000000c', :'g2', 'axis',
  '{"allies":{"ras":40,"attackChips":10,"defenseChips":10,"attackReserve":3,"defenseReserve":3}}') \g /dev/null
select case when string_agg(right(user_id::text, 1) || '=' || faction, ',' order by user_id) = 'a=axis,c=allies'
  then 'OK   수락 시 진영 배정' else 'FAIL 진영 배정' end from public.game_players where game_id = :'g2';
