import { useState } from 'react';
import { MAP } from '../../supabase/functions/_shared/engine/map.ts';
import { applyAction, opponentOf, type ApplyResult } from '../../supabase/functions/_shared/engine/rules.ts';
import { createInitialState } from '../../supabase/functions/_shared/engine/state.ts';
import type { BattleResult, Faction, GameAction, GameState } from '../../supabase/functions/_shared/engine/types.ts';

export interface BattleReport extends BattleResult {
  attacker: Faction;
  source: string;
  target: string;
  attackerChips: number;
  defenderChips: number;
}

/** 지금 조작해야 하는 진영: 초과 병력 제거 > 방어 > 차례 */
export function actingFaction(s: GameState): Faction {
  const removing = (['allies', 'axis'] as const).find(
    (f) => s.players[f].attackExcess + s.players[f].defenseExcess > 0,
  );
  if (removing) return removing;
  return s.pendingBattle ? opponentOf(s.pendingBattle.attacker) : s.turn;
}

/**
 * 한 화면에서 두 진영을 조작하는 로컬 게임.
 * 6단계에서 dispatch를 서버 요청으로 바꾼다.
 */
export function useGame() {
  const [state, setState] = useState(() => createInitialState(MAP));
  const [report, setReport] = useState<BattleReport | null>(null);
  /** 점령 직후, 병력을 옮길지 물어볼 대상 */
  const [conquest, setConquest] = useState<{ source: string; target: string } | null>(null);
  const me = actingFaction(state);

  const check = (action: GameAction): ApplyResult => applyAction(state, MAP, me, action);

  // 출발 영토에 공격병이 있을 때만 묻는다
  const offerMove = (next: GameState, source: string, target: string) => {
    if (next.territories[source].attackSoldiers > 0) setConquest({ source, target });
  };

  const dispatch = (action: GameAction): boolean => {
    const result = check(action);
    if (!result.ok) return false;
    const battle = state.pendingBattle;
    if (action.type === 'defend' && battle && result.battle) {
      setReport({
        ...result.battle,
        attacker: battle.attacker,
        source: battle.source,
        target: battle.target,
        attackerChips: battle.attackerChips,
        defenderChips: action.chips,
      });
      if (result.battle.captured) offerMove(result.state, battle.source, battle.target);
    }
    if (action.type === 'captureNeutral') offerMove(result.state, action.source, action.target);
    if (action.type === 'endTurn') setConquest(null);
    setState(result.state);
    return true;
  };

  const reset = () => {
    setState(createInitialState(MAP));
    setReport(null);
    setConquest(null);
  };

  return {
    state, me, check, dispatch, reset, report, conquest,
    closeReport: () => setReport(null),
    closeConquest: () => setConquest(null),
  };
}

export type Game = ReturnType<typeof useGame>;
