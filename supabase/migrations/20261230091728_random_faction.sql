-- 진영은 신청할 때 고르지 않고, 상대가 수락하는 순간 서버가 무작위로 정한다.

drop function public.accept_invite(uuid, uuid, jsonb);
create function public.accept_invite(p_user uuid, p_game uuid, p_host_faction public.faction, p_players jsonb)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare v_seen timestamptz; v_faction public.faction; p_player jsonb;
begin
  perform 1 from public.games
    where id = p_game and status = 'waiting' and invited_user = p_user for update;
  if not found then raise exception 'INVITE_GONE'; end if;
  select last_seen into v_seen from public.game_players where game_id = p_game;
  -- 신청한 사람이 자리에 없으면 시작하지 않는다
  if v_seen < now() - interval '20 seconds' then raise exception 'INVITE_GONE'; end if;
  -- 대기 중에는 신청한 사람 한 명뿐이다
  update public.game_players set faction = p_host_faction where game_id = p_game;
  v_faction := case p_host_faction when 'allies' then 'axis' else 'allies' end;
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

drop function public.my_invites();
drop function private.my_invites();
create function private.my_invites()
returns table (game_id uuid, nickname text, username text)
language sql stable security definer set search_path = '' as $$
  select g.id, pr.display_name, split_part(u.email, '@', 1)::text
  from public.games g
  join public.game_players p on p.game_id = g.id
  join public.profiles pr on pr.id = p.user_id
  join auth.users u on u.id = p.user_id
  where g.status = 'waiting' and g.invited_user = (select auth.uid())
    and p.last_seen > now() - interval '20 seconds'
  order by g.created_at desc;
$$;
create function public.my_invites()
returns table (game_id uuid, nickname text, username text)
language sql stable security invoker set search_path = '' as $$
  select * from private.my_invites();
$$;

revoke all on function public.accept_invite(uuid, uuid, public.faction, jsonb)
  from public, anon, authenticated;
grant execute on function public.accept_invite(uuid, uuid, public.faction, jsonb) to service_role;
revoke all on function private.my_invites(), public.my_invites() from public, anon;
grant execute on function private.my_invites(), public.my_invites() to authenticated;
