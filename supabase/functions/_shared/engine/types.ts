export type Faction = 'allies' | 'axis';
export type SoldierKind = 'attack' | 'defense';
export type ChipKind = 'attack' | 'defense';
export type TerritoryKind = 'normal' | 'high';
export type GameStatus = 'waiting' | 'setup' | 'playing' | 'battle' | 'finished';

/** 고정 데이터: 게임 중에 변하지 않는다 */
export interface TerritoryDef {
  id: string;
  kind: TerritoryKind;
  neighbors: readonly string[];
  /** 이 진영의 시작 후보. 후보가 아니면 null */
  startFor: Faction | null;
  /** 중립 점령에 필요한 공격력. 미정이면 null */
  requiredAttack: number | null;
}
export type MapDef = Readonly<Record<string, TerritoryDef>>;

export interface PlayerState {
  ras: number;
  attackChips: number;
  defenseChips: number;
  /** 아직 배치하지 않은 병력 */
  attackReserve: number;
  defenseReserve: number;
  /** 초기 병력을 한 번 배치해 구매가 열렸는지 */
  attackUnlocked: boolean;
  defenseUnlocked: boolean;
}

export interface TerritoryState {
  owner: Faction | null;
  attackSoldiers: number;
  defenseSoldiers: number;
}

export interface PendingBattle {
  attacker: Faction;
  source: string;
  target: string;
  attackerChips: number;
}

export interface GameState {
  status: GameStatus;
  turn: Faction;
  actionUsed: boolean;
  winner: Faction | null;
  players: Record<Faction, PlayerState>;
  territories: Record<string, TerritoryState>;
  pendingBattle: PendingBattle | null;
}

/** 클라이언트가 보내는 요청. 결과 값은 담지 않는다. */
export type GameAction =
  // 액션을 소모하는 행동
  | { type: 'captureNeutral'; source: string; target: string }
  | { type: 'buyChips'; kind: ChipKind; count: number }
  | { type: 'buySoldiers'; kind: SoldierKind; count: number }
  | { type: 'declareAttack'; source: string; target: string; chips: number }
  // 액션을 소모하지 않는 행동
  | { type: 'defend'; chips: number }
  | { type: 'placeSoldiers'; territory: string; kind: SoldierKind; count: number }
  | { type: 'moveSoldiers'; from: string; to: string; kind: SoldierKind; count: number }
  | { type: 'removeSoldiers'; territory: string; kind: SoldierKind; count: number }
  // 진행
  | { type: 'chooseStart'; territory: string }
  | { type: 'endTurn' };
