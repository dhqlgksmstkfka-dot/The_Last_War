import { useState } from 'react';
import { MAP } from '../../supabase/functions/_shared/engine/map.ts';
import { applyAction } from '../../supabase/functions/_shared/engine/rules.ts';
import { createInitialState } from '../../supabase/functions/_shared/engine/state.ts';
import type { GameAction } from '../../supabase/functions/_shared/engine/types.ts';
import { actingFaction, type BattleReport, type Game } from './game.ts';

/** 한 화면에서 두 진영을 번갈아 조작하는 연습 게임 */
export function useLocalGame(): Game & { restart: () => void } {
  const [state, setState] = useState(() => createInitialState(MAP));
  const [report, setReport] = useState<BattleReport | null>(null);
  const me = actingFaction(state);

  const check = (action: GameAction) => applyAction(state, MAP, me, action);

  const dispatch = async (action: GameAction) => {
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
    }
    setState(result.state);
    return true;
  };

  const restart = () => {
    setState(createInitialState(MAP));
    setReport(null);
  };

  return { state, me, busy: false, check, dispatch, report, closeReport: () => setReport(null), restart };
}
