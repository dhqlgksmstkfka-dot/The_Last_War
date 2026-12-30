import { CONFIG } from './config.ts';
import type {
  BattleResult, Faction, GameAction, GameState, MapDef, SoldierKind,
} from './types.ts';

export type RuleError =
  | 'INVALID_ACTION' | 'GAME_NOT_ACTIVE' | 'NOT_YOUR_TURN' | 'BATTLE_PENDING' | 'NO_BATTLE' | 'OCCUPY_PENDING'
  | 'REMOVAL_REQUIRED' | 'ACTION_USED' | 'START_REQUIRED' | 'ALREADY_STARTED'
  | 'NOT_START_CANDIDATE' | 'NOT_OWNER' | 'NOT_NEUTRAL' | 'NOT_ENEMY' | 'NOT_ADJACENT'
  | 'NOT_ENOUGH_ATTACK' | 'NOT_ENOUGH_RAS' | 'NOT_ENOUGH_CHIPS'
  | 'NOT_ENOUGH_SOLDIERS' | 'CHIP_CAP' | 'TERRITORY_FULL' | 'PURCHASE_LOCKED' | 'HOLDING_LIMIT';

export type ApplyResult =
  | { ok: true; state: GameState; battle?: BattleResult }
  | { ok: false; error: RuleError };

class Rejected extends Error {
  code: RuleError;
  constructor(code: RuleError) {
    super(code);
    this.code = code;
  }
}

function ensure(condition: unknown, code: RuleError): asserts condition {
  if (!condition) throw new Rejected(code);
}

export const opponentOf = (f: Faction): Faction => (f === 'allies' ? 'axis' : 'allies');

const soldiersKey = (k: SoldierKind) => (k === 'attack' ? 'attackSoldiers' : 'defenseSoldiers');
const reserveKey = (k: SoldierKind) => (k === 'attack' ? 'attackReserve' : 'defenseReserve');
const excessKey = (k: SoldierKind) => (k === 'attack' ? 'attackExcess' : 'defenseExcess');

export function ownedBy(state: GameState, f: Faction): string[] {
  return Object.keys(state.territories).filter((id) => state.territories[id].owner === f);
}

/** 보유 병력 = 대기 + 배치 */
export function soldierCount(state: GameState, f: Faction, kind: SoldierKind): number {
  return ownedBy(state, f).reduce(
    (sum, id) => sum + state.territories[id][soldiersKey(kind)],
    state.players[f][reserveKey(kind)],
  );
}

export function soldierLimit(state: GameState, f: Faction): number {
  return ownedBy(state, f).length * CONFIG.soldier.limitPerOwnedTerritory;
}

/** 지금 전투에서 낼 수 있는 방어 칩 상한: (총 공격력 − 공격받은 땅 방어병의 방어력) 이하 */
export function maxDefenseChips(s: GameState): number {
  const battle = s.pendingBattle;
  if (!battle) return 0;
  const attack = battle.attackerChips * CONFIG.chip.value
    + s.territories[battle.source].attackSoldiers * CONFIG.soldier.bonus;
  const soldiers = s.territories[battle.target].defenseSoldiers * CONFIG.soldier.bonus;
  return Math.max(0, Math.floor((attack - soldiers) / CONFIG.chip.value));
}

/** 중립 점령 요구 공격력 (게임 시작 때의 시작 영토 선택에는 적용하지 않는다) */
export function requiredAttack(map: MapDef, id: string): number {
  const def = map[id];
  if (def.kind === 'start') return CONFIG.requiredAttack.start;
  if (def.kind === 'high') return CONFIG.requiredAttack.high;
  return def.neighbors.some((n) => map[n].kind === 'high')
    ? CONFIG.requiredAttack.nearHigh
    : CONFIG.requiredAttack.normal;
}

export function turnIncome(state: GameState, map: MapDef, f: Faction): number {
  return ownedBy(state, f).reduce<number>(
    (sum, id) => sum + CONFIG.income[map[id].kind],
    CONFIG.income.base,
  );
}

export function findWinner(state: GameState, map: MapDef, f: Faction): Faction | null {
  const owned = ownedBy(state, f);
  const count = (kind: string) => owned.filter((id) => map[id].kind === kind).length;
  const enemyStart = state.players[opponentOf(f)].startTerritory;
  const won =
    count('high') >= CONFIG.victory.highTerritories ||
    count('normal') >= CONFIG.victory.normalTerritories ||
    (enemyStart !== null && state.territories[enemyStart].owner === f);
  return won ? f : null;
}

const isCount = (n: unknown, min: number, max: number) =>
  Number.isInteger(n) && (n as number) >= min && (n as number) <= max;
const isKind = (k: unknown) => k === 'attack' || k === 'defense';

/** 액션을 쓰면 턴이 바로 넘어가고, 다음 진영이 턴 시작 수입을 받는다 */
function passTurn(s: GameState, map: MapDef): void {
  s.turn = opponentOf(s.turn);
  s.actionUsed = false;
  const next = s.players[s.turn];
  next.ras = Math.min(CONFIG.maxRas, next.ras + turnIncome(s, map, s.turn));
}

/** 점령지로 옮길 수 있는 병력 수 */
export function movableAfterCapture(s: GameState, source: string, target: string, kind: SoldierKind): number {
  return Math.min(
    s.territories[source][soldiersKey(kind)],
    CONFIG.soldier.maxPerTerritory - s.territories[target][soldiersKey(kind)],
  );
}

/** 점령 뒤: 승리하면 끝, 옮길 병력이 있으면 선택을 기다리고, 없으면 턴을 넘긴다 */
function afterCapture(s: GameState, map: MapDef, f: Faction, source: string, target: string): void {
  s.winner = findWinner(s, map, f);
  if (s.winner) s.status = 'finished';
  else if (movableAfterCapture(s, source, target, 'attack') > 0
    || movableAfterCapture(s, source, target, 'defense') > 0) s.pendingOccupy = { source, target };
  else passTurn(s, map);
}

/**
 * 모든 행동의 단일 진입점. 입력 상태는 바꾸지 않는다.
 * action은 네트워크에서 온 값이므로 형식도 여기서 검사한다.
 */
export function applyAction(
  current: GameState, map: MapDef, faction: Faction, action: GameAction,
): ApplyResult {
  try {
    ensure(faction === 'allies' || faction === 'axis', 'INVALID_ACTION');
    ensure(action && typeof action === 'object', 'INVALID_ACTION');
    const state = structuredClone(current);
    const battle = run(state, map, faction, action);
    return battle ? { ok: true, state, battle } : { ok: true, state };
  } catch (e) {
    if (e instanceof Rejected) return { ok: false, error: e.code };
    throw e;
  }
}

function run(s: GameState, map: MapDef, me: Faction, a: GameAction): BattleResult | void {
  ensure(s.status === 'playing' || s.status === 'battle', 'GAME_NOT_ACTIVE');
  const player = s.players[me];

  const territory = (id: unknown) => {
    ensure(typeof id === 'string' && Object.hasOwn(map, id) && Object.hasOwn(s.territories, id),
      'INVALID_ACTION');
    return s.territories[id];
  };
  const own = (id: unknown) => {
    const t = territory(id);
    ensure(t.owner === me, 'NOT_OWNER');
    return t;
  };

  // 기권은 차례와 상관없이 언제든 할 수 있다.
  if (a.type === 'resign') {
    s.winner = opponentOf(me);
    s.status = 'finished';
    s.pendingBattle = null;
    s.pendingOccupy = null;
    return;
  }

  // 한도 초과분 제거는 차례와 무관하며, 끝날 때까지 다른 행동은 받지 않는다.
  if (a.type === 'removeSoldiers') {
    ensure(isKind(a.kind), 'INVALID_ACTION');
    ensure(isCount(a.count, 1, player[excessKey(a.kind)]), 'INVALID_ACTION');
    if (a.territory === null) {
      ensure(player[reserveKey(a.kind)] >= a.count, 'NOT_ENOUGH_SOLDIERS');
      player[reserveKey(a.kind)] -= a.count;
    } else {
      const t = own(a.territory);
      ensure(t[soldiersKey(a.kind)] >= a.count, 'NOT_ENOUGH_SOLDIERS');
      t[soldiersKey(a.kind)] -= a.count;
    }
    player[excessKey(a.kind)] -= a.count;
    return;
  }
  // 점령 후 이동 선택. 상대의 병력 제거를 기다리지 않는다.
  if (a.type === 'occupy') {
    const occupy = s.pendingOccupy;
    ensure(occupy && s.turn === me, 'NOT_YOUR_TURN');
    // count는 공격병, defense는 방어병. 둘 다 확인한 뒤 옮긴다.
    const moves = [['attack', a.count], ['defense', a.defense ?? 0]] as const;
    for (const [kind, count] of moves) {
      ensure(isCount(count, 0, movableAfterCapture(s, occupy.source, occupy.target, kind)), 'INVALID_ACTION');
    }
    for (const [kind, count] of moves) {
      s.territories[occupy.source][soldiersKey(kind)] -= count;
      s.territories[occupy.target][soldiersKey(kind)] += count;
    }
    s.pendingOccupy = null;
    passTurn(s, map);
    return;
  }
  ensure(Object.values(s.players).every((p) => p.attackExcess === 0 && p.defenseExcess === 0),
    'REMOVAL_REQUIRED');

  if (a.type === 'defend') return defend(s, map, me, a.chips);
  ensure(s.status !== 'battle', 'BATTLE_PENDING');
  ensure(s.turn === me, 'NOT_YOUR_TURN');
  ensure(!s.pendingOccupy, 'OCCUPY_PENDING');

  const spendAction = () => {
    ensure(!s.actionUsed, 'ACTION_USED');
    s.actionUsed = true;
  };
  const requireStart = () => ensure(player.startTerritory !== null, 'START_REQUIRED');

  switch (a.type) {
    case 'chooseStart': {
      ensure(player.startTerritory === null, 'ALREADY_STARTED');
      const t = territory(a.territory);
      ensure(map[a.territory].startFor === me, 'NOT_START_CANDIDATE');
      ensure(t.owner === null, 'NOT_NEUTRAL');
      spendAction();
      t.owner = me;
      player.startTerritory = a.territory;
      passTurn(s, map);
      return;
    }
    case 'captureNeutral': {
      requireStart();
      const source = own(a.source);
      const target = territory(a.target);
      ensure(map[a.source].neighbors.includes(a.target), 'NOT_ADJACENT');
      ensure(target.owner === null, 'NOT_NEUTRAL');
      const required = requiredAttack(map, a.target);
      const power = player.attackChips * CONFIG.chip.value
        + source.attackSoldiers * CONFIG.soldier.bonus;
      ensure(power >= required, 'NOT_ENOUGH_ATTACK');
      spendAction();
      target.owner = me;
      afterCapture(s, map, me, a.source, a.target);
      return;
    }
    case 'buyChips': {
      requireStart();
      ensure(isKind(a.kind) && isCount(a.count, 1, CONFIG.chip.maxPerPurchase), 'INVALID_ACTION');
      const cost = a.count * CONFIG.chip.price;
      ensure(player.ras >= cost, 'NOT_ENOUGH_RAS');
      spendAction();
      player.ras -= cost;
      player[a.kind === 'attack' ? 'attackChips' : 'defenseChips'] += a.count;
      passTurn(s, map);
      return;
    }
    case 'buySoldiers': {
      requireStart();
      ensure(isKind(a.kind) && isCount(a.count, 1, CONFIG.soldier.maxPerPurchase), 'INVALID_ACTION');
      ensure(player[a.kind === 'attack' ? 'attackUnlocked' : 'defenseUnlocked'], 'PURCHASE_LOCKED');
      ensure(soldierCount(s, me, a.kind) + a.count <= soldierLimit(s, me), 'HOLDING_LIMIT');
      const cost = a.count * CONFIG.soldier.price;
      ensure(player.ras >= cost, 'NOT_ENOUGH_RAS');
      spendAction();
      player.ras -= cost;
      player[reserveKey(a.kind)] += a.count;
      passTurn(s, map);
      return;
    }
    case 'declareAttack': {
      requireStart();
      own(a.source);
      const target = territory(a.target);
      ensure(map[a.source].neighbors.includes(a.target), 'NOT_ADJACENT');
      ensure(target.owner === opponentOf(me), 'NOT_ENEMY');
      ensure(isCount(a.chips, 0, Number.MAX_SAFE_INTEGER), 'INVALID_ACTION');
      ensure(a.chips <= player.attackChips, 'NOT_ENOUGH_CHIPS');
      spendAction();
      s.pendingBattle = { attacker: me, source: a.source, target: a.target, attackerChips: a.chips };
      s.status = 'battle';
      return;
    }
    case 'placeSoldiers': {
      ensure(isKind(a.kind) && isCount(a.count, 1, CONFIG.soldier.maxPerTerritory), 'INVALID_ACTION');
      const t = own(a.territory);
      ensure(player[reserveKey(a.kind)] >= a.count, 'NOT_ENOUGH_SOLDIERS');
      ensure(t[soldiersKey(a.kind)] + a.count <= CONFIG.soldier.maxPerTerritory, 'TERRITORY_FULL');
      player[reserveKey(a.kind)] -= a.count;
      t[soldiersKey(a.kind)] += a.count;
      player[a.kind === 'attack' ? 'attackUnlocked' : 'defenseUnlocked'] = true;
      return;
    }
    case 'moveSoldiers': {
      ensure(isKind(a.kind) && isCount(a.count, 1, CONFIG.soldier.maxPerTerritory), 'INVALID_ACTION');
      const from = own(a.from);
      const to = own(a.to);
      ensure(a.from !== a.to, 'INVALID_ACTION');
      ensure(from[soldiersKey(a.kind)] >= a.count, 'NOT_ENOUGH_SOLDIERS');
      ensure(to[soldiersKey(a.kind)] + a.count <= CONFIG.soldier.maxPerTerritory, 'TERRITORY_FULL');
      from[soldiersKey(a.kind)] -= a.count;
      to[soldiersKey(a.kind)] += a.count;
      return;
    }
    default:
      ensure(false, 'INVALID_ACTION');
  }
}

function defend(s: GameState, map: MapDef, me: Faction, chips: number): BattleResult {
  const battle = s.pendingBattle;
  ensure(s.status === 'battle' && battle, 'NO_BATTLE');
  ensure(me === opponentOf(battle.attacker), 'NOT_YOUR_TURN');
  const attacker = s.players[battle.attacker];
  const defender = s.players[me];
  ensure(isCount(chips, 0, Number.MAX_SAFE_INTEGER), 'INVALID_ACTION');
  ensure(chips <= defender.defenseChips, 'NOT_ENOUGH_CHIPS');
  ensure(chips <= maxDefenseChips(s), 'CHIP_CAP');

  const source = s.territories[battle.source];
  const target = s.territories[battle.target];
  const attackTotal = battle.attackerChips * CONFIG.chip.value
    + source.attackSoldiers * CONFIG.soldier.bonus;
  const defenseTotal = chips * CONFIG.chip.value + target.defenseSoldiers * CONFIG.soldier.bonus;
  // 성공: 차이의 절반(버림)만큼 방어병 손실. 실패(동점 포함): 공격병을 정해진 수만큼 손실.
  const success = attackTotal > defenseTotal;
  const damage = success
    ? Math.floor((attackTotal - defenseTotal) / 2)
    : CONFIG.attackerLossOnFail;

  attacker.attackChips -= battle.attackerChips;
  defender.defenseChips -= chips;
  s.pendingBattle = null;
  s.status = 'playing';

  let captured = false;
  if (success) {
    target.defenseSoldiers = Math.max(0, target.defenseSoldiers - damage);
    if (target.defenseSoldiers === 0) {
      captured = true;
      target.owner = battle.attacker;
      target.attackSoldiers = 0; // 그곳에 있던 방어 측 공격병은 사라진다
      // 승리하지 않았다면 잃은 쪽의 한도 초과분을 계산한다
      if (!findWinner(s, map, battle.attacker)) {
        const limit = soldierLimit(s, me);
        defender.attackExcess = Math.max(0, soldierCount(s, me, 'attack') - limit);
        defender.defenseExcess = Math.max(0, soldierCount(s, me, 'defense') - limit);
      }
    }
  } else {
    source.attackSoldiers = Math.max(0, source.attackSoldiers - damage);
  }
  if (captured) afterCapture(s, map, battle.attacker, battle.source, battle.target);
  else passTurn(s, map);
  return { attackTotal, defenseTotal, damage, captured };
}
