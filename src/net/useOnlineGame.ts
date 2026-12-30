import { useCallback, useEffect, useRef, useState } from 'react';
import { MAP } from '../../supabase/functions/_shared/engine/map.ts';
import { applyAction } from '../../supabase/functions/_shared/engine/rules.ts';
import type { Faction, GameAction } from '../../supabase/functions/_shared/engine/types.ts';
import type { BattleReport, Snapshot } from '../../supabase/functions/_shared/handlers.ts';
import type { Game } from '../ui/game.ts';
import { errorText } from '../ui/text.ts';
import { call, supabase } from './client.ts';

export interface Presence {
  status: 'waiting' | 'playing' | 'battle' | 'finished' | 'gone';
  version?: number;
  /** 상대의 신호가 끊긴 지 몇 초 */
  away?: number;
}

export interface Online {
  /** 아직 불러오지 못했으면 null */
  game: Game | null;
  snapshot: Snapshot | null;
  /** 마지막 접속 신호의 결과 */
  presence: Presence | null;
  /** 내 접속 신호가 서버에 닿지 않는다 */
  offline: boolean;
  names: Partial<Record<Faction, string>>;
  error: string | null;
}

export function useOnlineGame(gameId: string, userId: string): Online {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [presence, setPresence] = useState<Presence | null>(null);
  const [offline, setOffline] = useState(false);
  const [names, setNames] = useState<Online['names']>({});
  const [report, setReport] = useState<BattleReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** 여기까지의 전투 결과는 이미 처리했다. 처음 들어올 때의 과거 전투는 띄우지 않는다. */
  const seen = useRef<number | null>(null);
  const latest = useRef(0);
  /** 화면에 보이는 상태. 서버 확인 전의 내 행동까지 반영되어 있다. */
  const shown = useRef<Snapshot | null>(null);
  /** 서버에 보내는 중인 내 행동 수. 순서대로 보낸다. */
  const pending = useRef(0);
  const queue = useRef(Promise.resolve());
  /** 하나가 거절되면 올려서, 뒤에 줄 선 행동을 버린다 */
  const generation = useRef(0);
  const named = useRef(false);

  const refresh = useCallback(async () => {
    const { data, error: failed } = await supabase.rpc('get_game_snapshot', { p_game: gameId });
    if (failed || !data) { setError('게임을 불러오지 못했습니다'); return; }
    // 보내는 중인 행동이 있으면 서버 상태가 아직 뒤처져 있다. 다 보낸 뒤에 다시 읽는다.
    if (pending.current > 0) return;
    const next = data as Snapshot;
    if (next.version < latest.current) return; // 늦게 도착한 응답
    latest.current = next.version;
    shown.current = next;
    setSnapshot(next);

    const since = seen.current;
    seen.current = next.version;
    if (since !== null && next.version > since) {
      const { data: rows } = await supabase.from('game_actions').select('payload')
        .eq('game_id', gameId).eq('type', 'defend').gt('version', since)
        .order('version', { ascending: false }).limit(1);
      if (rows?.[0]?.payload?.battle) setReport(rows[0].payload.battle);
    }

    if (named.current) return;
    const { data: players } = await supabase.from('game_players')
      .select('faction, profiles(display_name)').eq('game_id', gameId);
    if (players) {
      named.current = players.length === 2;
      setNames(Object.fromEntries(players.map((p) => [
        p.faction, (p.profiles as unknown as { display_name: string } | null)?.display_name,
      ])));
    }
  }, [gameId]);

  useEffect(() => {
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

  // 접속 신호. 승패는 서버가 자기 시계로 정하고, 화면은 결과만 읽는다.
  useEffect(() => {
    let stopped = false;
    const beat = async () => {
      const { data, error: failed } = await supabase.rpc('heartbeat', { p_game: gameId });
      if (stopped) return;
      setOffline(failed !== null);
      if (!data) return;
      const next = data as Presence;
      setPresence(next);
      // Realtime을 놓쳤을 때를 대비해 버전이 앞서면 다시 읽는다
      if (next.version !== undefined && next.version > latest.current) void refresh();
    };
    const ticker = new Worker(new URL('./ticker.worker.ts', import.meta.url), { type: 'module' });
    ticker.onmessage = () => void beat();
    void beat();
    return () => {
      stopped = true;
      ticker.terminate();
    };
  }, [gameId, refresh]);

  const me = (['allies', 'axis'] as const).find((f) => snapshot?.players?.[f]?.userId === userId);
  if (!snapshot || !me) return { game: null, snapshot, presence, offline, names, error };

  const check = (action: GameAction) => applyAction(snapshot, MAP, me, action);
  // 내 화면에는 바로 반영하고 서버에는 뒤에서 보낸다. 판정은 같은 규칙 코드를 쓰는 서버가 최종 결정한다.
  const dispatch = async (action: GameAction) => {
    const current = shown.current ?? snapshot;
    const result = applyAction(current, MAP, me, action);
    if (!result.ok) return false;
    const next: Snapshot = { ...(result.state as Snapshot), version: current.version + 1 };
    shown.current = next;
    latest.current = next.version;
    seen.current = next.version;
    setSnapshot(next);
    setError(null);
    const battle = current.pendingBattle;
    if (action.type === 'defend' && battle && result.battle) {
      setReport({ ...result.battle, ...battle, defenderChips: action.chips });
    }

    const sentIn = generation.current;
    pending.current += 1;
    queue.current = queue.current.then(async () => {
      try {
        if (sentIn !== generation.current) return;
        await call('game-action', { gameId, version: current.version, action });
      } catch (e) {
        // 거절: 줄 선 행동을 버리고 서버 상태로 되돌린다
        generation.current += 1;
        latest.current = 0;
        seen.current = current.version;
        setReport(null);
        setError(errorText((e as Error).message));
      } finally {
        pending.current -= 1;
        if (pending.current === 0) await refresh();
      }
    });
    return true;
  };

  return {
    game: {
      state: snapshot, me, busy: false, check, dispatch, report, closeReport: () => setReport(null),
      forfeit: snapshot.forfeit,
      online: true,
    },
    snapshot, presence, offline, names, error,
  };
}
