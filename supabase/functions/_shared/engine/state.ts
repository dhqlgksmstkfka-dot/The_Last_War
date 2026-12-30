import { CONFIG } from './config.ts';
import type { GameState, MapDef, PlayerState, TerritoryState } from './types.ts';

export function createInitialPlayer(): PlayerState {
  const { ras, attackChips, defenseChips, attackSoldiers, defenseSoldiers } = CONFIG.initial;
  return {
    ras,
    attackChips,
    defenseChips,
    attackReserve: attackSoldiers,
    defenseReserve: defenseSoldiers,
    attackUnlocked: false,
    defenseUnlocked: false,
  };
}

/** 새 게임과 초기화에 함께 사용한다 */
export function createInitialState(map: MapDef): GameState {
  const territories: Record<string, TerritoryState> = {};
  for (const id of Object.keys(map)) {
    territories[id] = { owner: null, attackSoldiers: 0, defenseSoldiers: 0 };
  }
  return {
    status: 'setup',
    turn: CONFIG.firstTurn,
    actionUsed: false,
    winner: null,
    players: { allies: createInitialPlayer(), axis: createInitialPlayer() },
    territories,
    pendingBattle: null,
  };
}
