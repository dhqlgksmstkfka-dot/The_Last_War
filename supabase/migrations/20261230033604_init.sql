-- 세력전쟁 v0.3 초기 스키마
-- 클라이언트는 읽기만 하고, 게임 상태는 service_role(Edge Function)이 DB 함수로만 변경한다.

create type public.faction as enum ('allies', 'axis');
create type public.game_status as enum ('waiting', 'playing', 'battle', 'finished');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '플레이어' check (char_length(display_name) between 1 and 20)
);

create table public.games (
  id uuid primary key default gen_random_uuid(),
  invite_code text not null unique,
  rules_version text not null,
  status public.game_status not null default 'waiting',
  turn public.faction not null default 'allies',
  action_used boolean not null default false,
  winner public.faction,
  version integer not null default 0,
  -- 점령 직후 공격병 이동 선택 대기 {source, target}
  pending_occupy jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'finished') = (winner is not null))
);

create table public.game_players (
  game_id uuid not null references public.games (id) on delete cascade,
  faction public.faction not null,
  user_id uuid not null references public.profiles (id),
  ras integer not null check (ras between 0 and 65),
  attack_chips integer not null check (attack_chips >= 0),
  defense_chips integer not null check (defense_chips >= 0),
  -- 대기 병력(아직 배치하지 않은 병력)
  attack_reserve integer not null check (attack_reserve >= 0),
  defense_reserve integer not null check (defense_reserve >= 0),
  -- 초기 지급 병력을 종류별로 한 번 배치해야 구매가 열린다
  attack_unlocked boolean not null default false,
  defense_unlocked boolean not null default false,
  start_territory text,
  attack_excess integer not null default 0 check (attack_excess >= 0),
  defense_excess integer not null default 0 check (defense_excess >= 0),
  primary key (game_id, faction),
  unique (game_id, user_id)
);

create table public.territory_states (
  game_id uuid not null references public.games (id) on delete cascade,
  territory_id text not null,
  owner public.faction,
  attack_soldiers integer not null default 0 check (attack_soldiers between 0 and 3),
  defense_soldiers integer not null default 0 check (defense_soldiers between 0 and 3),
  primary key (game_id, territory_id),
  check (owner is not null or (attack_soldiers = 0 and defense_soldiers = 0))
);

-- 방어자의 응답을 기다리는 전투
create table public.pending_battles (
  game_id uuid primary key references public.games (id) on delete cascade,
  attacker public.faction not null,
  source_territory text not null,
  target_territory text not null,
  attacker_chips integer not null check (attacker_chips >= 0)
);

create table public.game_actions (
  game_id uuid not null references public.games (id) on delete cascade,
  version integer not null,
  user_id uuid not null references public.profiles (id),
  type text not null,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  primary key (game_id, version)
);

create index game_players_user_idx on public.game_players (user_id);
create index game_actions_user_idx on public.game_actions (user_id);

-- ---------- 권한 ----------
create schema if not exists private;
grant usage on schema private to authenticated;

create function private.is_game_player(p_game uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.game_players
    where game_id = p_game and user_id = (select auth.uid())
  );
$$;

create function private.shares_game(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.game_players me
    join public.game_players other using (game_id)
    where me.user_id = (select auth.uid()) and other.user_id = p_user
  );
$$;

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

alter table public.profiles enable row level security;
alter table public.games enable row level security;
alter table public.game_players enable row level security;
alter table public.territory_states enable row level security;
alter table public.pending_battles enable row level security;
alter table public.game_actions enable row level security;

revoke all on public.profiles, public.games, public.game_players,
  public.territory_states, public.pending_battles, public.game_actions
  from anon, authenticated;
grant select on public.profiles, public.games, public.game_players,
  public.territory_states, public.pending_battles, public.game_actions
  to authenticated;
grant update (display_name) on public.profiles to authenticated;
grant all on public.profiles, public.games, public.game_players,
  public.territory_states, public.pending_battles, public.game_actions
  to service_role;

create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.shares_game(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy games_select on public.games for select to authenticated
  using (private.is_game_player(id));
create policy game_players_select on public.game_players for select to authenticated
  using (private.is_game_player(game_id));
create policy territory_states_select on public.territory_states for select to authenticated
  using (private.is_game_player(game_id));
create policy pending_battles_select on public.pending_battles for select to authenticated
  using (private.is_game_player(game_id));
create policy game_actions_select on public.game_actions for select to authenticated
  using (private.is_game_player(game_id));

-- ---------- 읽기: 한 시점의 전체 상태 (RLS 적용) ----------
create function public.get_game_snapshot(p_game uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'version', g.version,
    'status', g.status,
    'turn', g.turn,
    'actionUsed', g.action_used,
    'winner', g.winner,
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

-- ---------- 쓰기: service_role 전용 ----------
create function public.create_game(
  p_user uuid, p_faction public.faction, p_invite_code text,
  p_rules_version text, p_players jsonb, p_territories text[]
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare v_game uuid; p_player jsonb := p_players->(p_faction::text);
begin
  insert into public.games (invite_code, rules_version)
    values (p_invite_code, p_rules_version) returning id into v_game;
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

create function public.join_game(p_user uuid, p_invite_code text, p_players jsonb)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare v_game uuid; v_faction public.faction; p_player jsonb;
begin
  select id into v_game from public.games
    where invite_code = p_invite_code and status = 'waiting' for update;
  if v_game is null then raise exception 'GAME_NOT_JOINABLE'; end if;
  if exists (select 1 from public.game_players where game_id = v_game and user_id = p_user) then
    raise exception 'ALREADY_JOINED';
  end if;
  select case faction when 'allies' then 'axis' else 'allies' end::public.faction
    into v_faction from public.game_players where game_id = v_game;
  p_player := p_players->(v_faction::text);
  insert into public.game_players
    (game_id, faction, user_id, ras, attack_chips, defense_chips, attack_reserve, defense_reserve)
  values (
    v_game, v_faction, p_user,
    (p_player->>'ras')::int,
    (p_player->>'attackChips')::int, (p_player->>'defenseChips')::int,
    (p_player->>'attackReserve')::int, (p_player->>'defenseReserve')::int);
  update public.games set status = 'playing', version = version + 1, updated_at = now()
    where id = v_game;
  return v_game;
end;
$$;

-- 검증이 끝난 새 상태를 한 트랜잭션으로 저장한다. 버전이 다르면 거절한다.
create function public.commit_game_state(
  p_game uuid, p_expected_version integer, p_user uuid,
  p_type text, p_payload jsonb, p_state jsonb
) returns integer
language plpgsql security invoker set search_path = '' as $$
declare v_version integer; v_battle jsonb := p_state->'pendingBattle';
begin
  update public.games set
    status = (p_state->>'status')::public.game_status,
    turn = (p_state->>'turn')::public.faction,
    action_used = (p_state->>'actionUsed')::boolean,
    winner = (p_state->>'winner')::public.faction,
    pending_occupy = case when jsonb_typeof(p_state->'pendingOccupy') = 'object'
      then p_state->'pendingOccupy' end,
    version = version + 1,
    updated_at = now()
  where id = p_game and version = p_expected_version
  returning version into v_version;
  if v_version is null then raise exception 'VERSION_CONFLICT'; end if;

  update public.game_players gp set
    ras = (s.value->>'ras')::int,
    attack_chips = (s.value->>'attackChips')::int,
    defense_chips = (s.value->>'defenseChips')::int,
    attack_reserve = (s.value->>'attackReserve')::int,
    defense_reserve = (s.value->>'defenseReserve')::int,
    attack_unlocked = (s.value->>'attackUnlocked')::boolean,
    defense_unlocked = (s.value->>'defenseUnlocked')::boolean,
    start_territory = s.value->>'startTerritory',
    attack_excess = (s.value->>'attackExcess')::int,
    defense_excess = (s.value->>'defenseExcess')::int
  from jsonb_each(p_state->'players') s
  where gp.game_id = p_game and gp.faction = s.key::public.faction;

  update public.territory_states t set
    owner = (s.value->>'owner')::public.faction,
    attack_soldiers = (s.value->>'attackSoldiers')::int,
    defense_soldiers = (s.value->>'defenseSoldiers')::int
  from jsonb_each(p_state->'territories') s
  where t.game_id = p_game and t.territory_id = s.key;

  delete from public.pending_battles where game_id = p_game;
  if jsonb_typeof(v_battle) = 'object' then
    insert into public.pending_battles values (
      p_game, (v_battle->>'attacker')::public.faction,
      v_battle->>'source',
      v_battle->>'target', (v_battle->>'attackerChips')::int);
  end if;

  insert into public.game_actions (game_id, version, user_id, type, payload)
    values (p_game, v_version, p_user, p_type, p_payload);
  return v_version;
end;
$$;

revoke all on function public.get_game_snapshot(uuid) from public, anon;
grant execute on function public.get_game_snapshot(uuid) to authenticated, service_role;
revoke all on function
  public.create_game(uuid, public.faction, text, text, jsonb, text[]),
  public.join_game(uuid, text, jsonb),
  public.commit_game_state(uuid, integer, uuid, text, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function
  public.create_game(uuid, public.faction, text, text, jsonb, text[]),
  public.join_game(uuid, text, jsonb),
  public.commit_game_state(uuid, integer, uuid, text, jsonb, jsonb)
  to service_role;
revoke all on function private.is_game_player(uuid), private.shares_game(uuid),
  private.handle_new_user() from public;
grant execute on function private.is_game_player(uuid), private.shares_game(uuid) to authenticated;

-- Realtime: games의 version 변경만 구독하고, 변경 시 get_game_snapshot을 다시 호출한다.
alter publication supabase_realtime add table public.games;
