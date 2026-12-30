-- 초대 코드 대신 상대 아이디로 신청하고, 자리를 20초 비우면 남은 사람이 이긴다.

alter table public.games
  add column invited_user uuid references public.profiles (id) on delete cascade,
  -- 상대가 떠나서 끝난 게임
  add column forfeit boolean not null default false;
create index games_invited_idx on public.games (invited_user) where status = 'waiting';

alter table public.game_players
  add column last_seen timestamptz not null default now(),
  -- 마지막으로 자리를 비웠다가 돌아온 시각
  add column present_since timestamptz not null default now();

drop function public.create_game(uuid, public.faction, text, text, jsonb, text[]);
drop function public.join_game(uuid, text, jsonb);

-- 아이디 → 계정. 가입 함수가 만든 계정만 찾는다.
create function public.find_player(p_username text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from auth.users
  where email = p_username || '@users.factionwar.invalid'
    and raw_app_meta_data ->> 'account' = 'username';
$$;

create function public.create_game(
  p_user uuid, p_invited uuid, p_faction public.faction, p_invite_code text,
  p_rules_version text, p_players jsonb, p_territories text[]
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare v_game uuid; p_player jsonb := p_players->(p_faction::text);
begin
  -- 대기 중인 신청은 한 사람당 하나
  delete from public.games g using public.game_players p
    where p.game_id = g.id and p.user_id = p_user and g.status = 'waiting';
  insert into public.games (invite_code, rules_version, invited_user)
    values (p_invite_code, p_rules_version, p_invited) returning id into v_game;
  insert into public.game_players
    (game_id, faction, user_id, ras, attack_chips, defense_chips, attack_reserve, defense_reserve)
  values (
    v_game, p_faction, p_user,
    (p_player->>'ras')::int,
    (p_player->>'attackChips')::int, (p_player->>'defenseChips')::int,
    (p_player->>'attackReserve')::int, (p_player->>'defenseReserve')::int);
  insert into public.territory_states (game_id, territory_id)
    select v_game, unnest(p_territories);
  return v_game;
end;
$$;

create function public.accept_invite(p_user uuid, p_game uuid, p_players jsonb)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare v_host public.game_players; v_faction public.faction; p_player jsonb;
begin
  perform 1 from public.games
    where id = p_game and status = 'waiting' and invited_user = p_user for update;
  if not found then raise exception 'INVITE_GONE'; end if;
  select * into v_host from public.game_players where game_id = p_game;
  -- 신청한 사람이 자리에 없으면 시작하지 않는다
  if v_host.last_seen < now() - interval '20 seconds' then raise exception 'INVITE_GONE'; end if;
  v_faction := case v_host.faction when 'allies' then 'axis' else 'allies' end;
  p_player := p_players->(v_faction::text);
  insert into public.game_players
    (game_id, faction, user_id, ras, attack_chips, defense_chips, attack_reserve, defense_reserve)
  values (
    p_game, v_faction, p_user,
    (p_player->>'ras')::int,
    (p_player->>'attackChips')::int, (p_player->>'defenseChips')::int,
    (p_player->>'attackReserve')::int, (p_player->>'defenseReserve')::int);
  update public.game_players set last_seen = now(), present_since = now() where game_id = p_game;
  update public.games set status = 'playing', version = version + 1, updated_at = now()
    where id = p_game;
  return p_game;
end;
$$;

-- 나에게 온 신청. 신청한 사람이 지금 기다리고 있는 것만.
create function private.my_invites()
returns table (game_id uuid, nickname text, username text, my_faction public.faction)
language sql stable security definer set search_path = '' as $$
  select g.id, pr.display_name, split_part(u.email, '@', 1)::text,
    case p.faction when 'allies' then 'axis' else 'allies' end::public.faction
  from public.games g
  join public.game_players p on p.game_id = g.id
  join public.profiles pr on pr.id = p.user_id
  join auth.users u on u.id = p.user_id
  where g.status = 'waiting' and g.invited_user = (select auth.uid())
    and p.last_seen > now() - interval '20 seconds'
  order by g.created_at desc;
$$;
create function public.my_invites()
returns table (game_id uuid, nickname text, username text, my_faction public.faction)
language sql stable security invoker set search_path = '' as $$
  select * from private.my_invites();
$$;

-- 접속 신호. 시각은 서버 것만 쓰고, 호출한 본인의 자리만 갱신한다.
-- 상대가 20초 넘게 신호가 없고, 내가 상대가 떠날 때 있었거나 20초 넘게 자리를 지켰으면 내가 이긴다.
create function private.heartbeat(p_game uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_grace constant interval := interval '20 seconds';
  v_user uuid := auth.uid();
  v_game public.games;
  v_me public.game_players;
  v_other public.game_players;
  v_winner public.game_players;
  v_left timestamptz;
begin
  if not exists (select 1 from public.game_players where game_id = p_game and user_id = v_user) then
    return jsonb_build_object('status', 'gone');
  end if;
  select * into v_game from public.games where id = p_game for update;
  select * into v_me from public.game_players where game_id = p_game and user_id = v_user;
  select * into v_other from public.game_players where game_id = p_game and user_id <> v_user;

  v_left := v_me.last_seen;
  update public.game_players set
    last_seen = now(),
    present_since = case when v_left < now() - v_grace then now() else present_since end
  where game_id = p_game and user_id = v_user
  returning * into v_me;

  if v_game.status in ('playing', 'battle') then
    -- 내가 자리를 비운 동안 상대가 계속 있었으면 상대의 승리
    if v_left < now() - v_grace and v_other.last_seen >= now() - v_grace
       and v_other.present_since <= v_left then
      v_winner := v_other;
    elsif v_other.last_seen < now() - v_grace
       and (v_me.present_since <= v_other.last_seen or v_me.present_since <= now() - v_grace) then
      v_winner := v_me;
    end if;
    if v_winner.user_id is not null then
      update public.games set status = 'finished', winner = v_winner.faction, forfeit = true,
        pending_occupy = null, version = version + 1, updated_at = now()
      where id = p_game returning * into v_game;
      delete from public.pending_battles where game_id = p_game;
      insert into public.game_actions (game_id, version, user_id, type)
        values (p_game, v_game.version, v_winner.user_id, 'forfeit');
    end if;
  end if;

  return jsonb_build_object(
    'status', v_game.status,
    'version', v_game.version,
    'away', case when v_other.user_id is null then 0
      else floor(extract(epoch from now() - v_other.last_seen))::int end);
end;
$$;
create function public.heartbeat(p_game uuid) returns jsonb
language sql security invoker set search_path = '' as $$
  select private.heartbeat(p_game);
$$;

create or replace function public.get_game_snapshot(p_game uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'version', g.version,
    'status', g.status,
    'turn', g.turn,
    'actionUsed', g.action_used,
    'winner', g.winner,
    'forfeit', g.forfeit,
    'pendingOccupy', g.pending_occupy,
    'players', (
      select jsonb_object_agg(p.faction, jsonb_build_object(
        'userId', p.user_id, 'ras', p.ras,
        'attackChips', p.attack_chips, 'defenseChips', p.defense_chips,
        'attackReserve', p.attack_reserve, 'defenseReserve', p.defense_reserve,
        'attackUnlocked', p.attack_unlocked, 'defenseUnlocked', p.defense_unlocked,
        'startTerritory', p.start_territory,
        'attackExcess', p.attack_excess, 'defenseExcess', p.defense_excess))
      from public.game_players p where p.game_id = g.id),
    'territories', (
      select jsonb_object_agg(t.territory_id, jsonb_build_object(
        'owner', t.owner,
        'attackSoldiers', t.attack_soldiers, 'defenseSoldiers', t.defense_soldiers))
      from public.territory_states t where t.game_id = g.id),
    'pendingBattle', (
      select jsonb_build_object(
        'attacker', b.attacker, 'source', b.source_territory,
        'target', b.target_territory, 'attackerChips', b.attacker_chips)
      from public.pending_battles b where b.game_id = g.id)
  )
  from public.games g where g.id = p_game;
$$;

revoke all on function
  public.find_player(text),
  public.create_game(uuid, uuid, public.faction, text, text, jsonb, text[]),
  public.accept_invite(uuid, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function
  public.find_player(text),
  public.create_game(uuid, uuid, public.faction, text, text, jsonb, text[]),
  public.accept_invite(uuid, uuid, jsonb)
  to service_role;
revoke all on function private.my_invites(), private.heartbeat(uuid),
  public.my_invites(), public.heartbeat(uuid) from public, anon;
grant execute on function private.my_invites(), private.heartbeat(uuid),
  public.my_invites(), public.heartbeat(uuid) to authenticated;
