export type Faction = 'allies' | 'axis';
export type SoldierKind = 'attack' | 'defense';
export type ChipKind = 'attack' | 'defense';
export type TerritoryKind = 'start' | 'normal' | 'high';
export type GameStatus = 'waiting' | 'playing' | 'battle' | 'finished';

/** 고정 데이터: 게임 중에 변하지 않는다 */
export interface TerritoryDef {
  id: string;
  kind: TerritoryKind;
  neighbors: readonly string[];
  /** 이 진영의 시작 후보. 후보가 아니면 null */
  startFor: Faction | null;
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
  /** 고른 시작 영토. 아직 안 골랐으면 null */
  startTerritory: string | null;
  /** 영토를 잃어 반드시 제거해야 하는 병력 수 */
  attackExcess: number;
  defenseExcess: number;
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

/** 점령 직후, 공격자가 공격병을 옮길지 정하는 중 */
export interface PendingOccupy {
  source: string;
  target: string;
}

export interface GameState {
  status: GameStatus;
  turn: Faction;
  actionUsed: boolean;
  winner: Faction | null;
  players: Record<Faction, PlayerState>;
  territories: Record<string, TerritoryState>;
  pendingBattle: PendingBattle | null;
  pendingOccupy: PendingOccupy | null;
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
  /** 한도 초과분 제거. territory가 null이면 대기 병력에서 제거 */
  | { type: 'removeSoldiers'; territory: string | null; kind: SoldierKind; count: number }
  | { type: 'chooseStart'; territory: string }
  // 진행
  | { type: 'occupy'; count: number; defense?: number }
  | { type: 'resign' };

export interface BattleResult {
  attackTotal: number;
  defenseTotal: number;
  /** 규칙상 지는 쪽이 잃는 병력 수 (가진 병력이 적으면 그만큼만 잃는다) */
  damage: number;
  captured: boolean;
}
