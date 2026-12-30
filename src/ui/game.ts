import { opponentOf, type ApplyResult } from '../../supabase/functions/_shared/engine/rules.ts';
import type { Faction, GameAction, GameState } from '../../supabase/functions/_shared/engine/types.ts';
import type { BattleReport } from '../../supabase/functions/_shared/handlers.ts';

export type { BattleReport };

/** 화면이 쓰는 게임. 로컬과 온라인이 같은 모양이다. */
export interface Game {
  state: GameState;
  /** 이 화면에서 조작하는 진영 */
  me: Faction;
  busy: boolean;
  check: (action: GameAction) => ApplyResult;
  dispatch: (action: GameAction) => Promise<boolean>;
  report: BattleReport | null;
  closeReport: () => void;
  /** 상대가 떠나서 끝난 온라인 게임 */
  forfeit?: boolean;
  /** 내 진영이 정해진 온라인 게임 */
  online?: boolean;
}

/** 지금 조작해야 하는 진영: 초과 병력 제거 > 방어 > 차례 */
export function actingFaction(s: GameState): Faction {
  const removing = (['allies', 'axis'] as const).find(
    (f) => s.players[f].attackExcess + s.players[f].defenseExcess > 0,
  );
  if (removing) return removing;
  return s.pendingBattle ? opponentOf(s.pendingBattle.attacker) : s.turn;
}
