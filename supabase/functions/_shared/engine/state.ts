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
    startTerritory: null,
    attackExcess: 0,
    defenseExcess: 0,
  };
}

/** 새 게임과 초기화에 함께 사용한다 */
export function createInitialState(map: MapDef): GameState {
  const territories: Record<string, TerritoryState> = {};
  for (const id of Object.keys(map)) {
    territories[id] = { owner: null, attackSoldiers: 0, defenseSoldiers: 0 };
  }
  const players = { allies: createInitialPlayer(), axis: createInitialPlayer() };
  // 첫 차례의 턴 시작 수입
  players[CONFIG.firstTurn].ras += CONFIG.income.base;
  return {
    status: 'playing',
    turn: CONFIG.firstTurn,
    actionUsed: false,
    winner: null,
    players,
    territories,
    pendingBattle: null,
    pendingOccupy: null,
  };
}
