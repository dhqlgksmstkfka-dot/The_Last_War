import { useCallback, useEffect, useRef, useState } from 'react';
import { MAP } from '../../supabase/functions/_shared/engine/map.ts';
import { applyAction } from '../../supabase/functions/_shared/engine/rules.ts';
import type { Faction, GameAction } from '../../supabase/functions/_shared/engine/types.ts';
import type { BattleReport, Snapshot } from '../../supabase/functions/_shared/handlers.ts';
import type { Game } from '../ui/game.ts';
import { errorText } from '../ui/text.ts';
import { call, supabase } from './client.ts';

export interface Online {
  /** 아직 불러오지 못했으면 null */
  game: Game | null;
  snapshot: Snapshot | null;
  inviteCode: string;
  names: Partial<Record<Faction, string>>;
  error: string | null;
}

export function useOnlineGame(gameId: string, userId: string): Online {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [inviteCode, setInviteCode] = useState('');
  const [names, setNames] = useState<Online['names']>({});
  const [report, setReport] = useState<BattleReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 여기까지의 전투 결과는 이미 처리했다. 처음 들어올 때의 과거 전투는 띄우지 않는다. */
  const seen = useRef<number | null>(null);
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const { data, error: failed } = await supabase.rpc('get_game_snapshot', { p_game: gameId });
    if (failed || !data) { setError('게임을 불러오지 못했습니다'); return; }
    const next = data as Snapshot;
    if (next.version < latest.current) return; // 늦게 도착한 응답
    latest.current = next.version;
    setSnapshot(next);

    const since = seen.current;
    seen.current = next.version;
    if (since !== null && next.version > since) {
      const { data: rows } = await supabase.from('game_actions').select('payload')
        .eq('game_id', gameId).eq('type', 'defend').gt('version', since)
        .order('version', { ascending: false }).limit(1);
      if (rows?.[0]?.payload?.battle) setReport(rows[0].payload.battle);
    }

    const { data: players } = await supabase.from('game_players')
      .select('faction, profiles(display_name)').eq('game_id', gameId);
    if (players) {
      setNames(Object.fromEntries(players.map((p) => [
        p.faction, (p.profiles as unknown as { display_name: string } | null)?.display_name,
      ])));
    }
  }, [gameId]);

  useEffect(() => {
    supabase.from('games').select('invite_code').eq('id', gameId).single()
      .then(({ data }) => setInviteCode(data?.invite_code ?? ''));
    const channel = supabase.channel(`game-${gameId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'games', filter: `id=eq.${gameId}` },
        () => void refresh())
      // 구독이 연결되기 전의 변경을 놓치지 않도록 다시 읽는다
      .subscribe((status) => { if (status === 'SUBSCRIBED') void refresh(); });
    void refresh();
    const onVisible = () => { if (!document.hidden) void refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      void supabase.removeChannel(channel);
    };
  }, [gameId, refresh]);

  const me = (['allies', 'axis'] as const).find((f) => snapshot?.players?.[f]?.userId === userId);
  if (!snapshot || !me) return { game: null, snapshot, inviteCode, names, error };

  const check = (action: GameAction) => applyAction(snapshot, MAP, me, action);
  const dispatch = async (action: GameAction) => {
    if (busy || !check(action).ok) return false;
    setBusy(true);
    setError(null);
    try {
      // 결과는 서버가 정한다. 저장된 상태를 다시 읽어서 보여 준다.
      await call('game-action', { gameId, version: snapshot.version, action });
      await refresh();
      return true;
    } catch (e) {
      setError(errorText((e as Error).message));
      await refresh();
      return false;
    } finally {
      setBusy(false);
    }
  };

  return {
    game: { state: snapshot, me, busy, check, dispatch, report, closeReport: () => setReport(null) },
    snapshot, inviteCode, names, error,
  };
}
