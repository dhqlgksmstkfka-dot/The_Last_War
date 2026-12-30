import { describe, expect, it } from 'vitest';
import { applyAction, requiredAttack } from '../supabase/functions/_shared/engine/rules.ts';
import { createInitialState } from '../supabase/functions/_shared/engine/state.ts';
import type { Faction, GameAction, GameState, MapDef, TerritoryKind } from '../supabase/functions/_shared/engine/types.ts';

const def = (id: string, kind: TerritoryKind, neighbors: string[], startFor: Faction | null = null) =>
  [id, { id, kind, neighbors, startFor }] as const;

// 테스트용 맵: sa - n1 - n2 - h1 - n3 - sx
const map: MapDef = Object.fromEntries([
  def('sa', 'start', ['n1'], 'allies'),
  def('n1', 'normal', ['sa', 'n2']),
  def('n2', 'normal', ['n1', 'h1']),
  def('h1', 'high', ['n2', 'n3']),
  def('n3', 'normal', ['h1', 'sx']),
  def('sx', 'start', ['n3'], 'axis'),
]);

function ok(s: GameState, f: Faction, a: GameAction): GameState {
  const r = applyAction(s, map, f, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
const err = (s: GameState, f: Faction, a: GameAction) => {
  const r = applyAction(s, map, f, a);
  return r.ok ? 'OK' : r.error;
};

/** 양쪽이 시작 영토를 고르고 연합국 차례가 된 상태 */
function started(): GameState {
  let s = createInitialState(map);
  s = ok(s, 'allies', { type: 'chooseStart', territory: 'sa' });
  return ok(s, 'axis', { type: 'chooseStart', territory: 'sx' });
}

/** 연합국 n1(공격병 n) → 추축국 n2(방어병 m) */
function front(attackSoldiers: number, defenseSoldiers: number): GameState {
  const s = started();
  s.territories.n1 = { owner: 'allies', attackSoldiers, defenseSoldiers: 0 };
  s.territories.n2 = { owner: 'axis', attackSoldiers: 0, defenseSoldiers };
  return s;
}

function fight(s: GameState, attack: number, defense: number) {
  const declared = ok(s, 'allies', { type: 'declareAttack', source: 'n1', target: 'n2', chips: attack });
  const r = applyAction(declared, map, 'axis', { type: 'defend', chips: defense });
  if (!r.ok) throw new Error(r.error);
  return r;
}

const buyChip: GameAction = { type: 'buyChips', kind: 'attack', count: 1 };

describe('시작과 턴', () => {
  it('시작 영토를 먼저 골라야 하고, 고르면 턴이 넘어간다', () => {
    const s = createInitialState(map);
    expect(err(s, 'allies', buyChip)).toBe('START_REQUIRED');
    expect(err(s, 'allies', { type: 'chooseStart', territory: 'sx' })).toBe('NOT_START_CANDIDATE');
    const next = ok(s, 'allies', { type: 'chooseStart', territory: 'sa' });
    expect(next).toMatchObject({ turn: 'axis', actionUsed: false });
    expect(s.territories.sa.owner).toBeNull(); // 입력은 바뀌지 않는다
  });

  it('액션을 쓰면 턴이 넘어가고 다음 진영이 수입을 받는다 (상한 65)', () => {
    const s = started(); // 연합국: 41 + 1(기본) + 1(시작 영토)
    expect(s.players.allies.ras).toBe(43);
    s.players.axis.ras = 64;
    s.territories.h1.owner = 'axis';
    const next = ok(s, 'allies', buyChip);
    expect(next).toMatchObject({ turn: 'axis' });
    expect(next.players.axis.ras).toBe(65);
    expect(err(next, 'allies', buyChip)).toBe('NOT_YOUR_TURN');
  });

  it('액션 없이 턴을 넘길 수 없다', () => {
    expect(err(started(), 'allies', { type: 'endTurn' } as unknown as GameAction)).toBe('INVALID_ACTION');
  });

  it('점령 후 옮길 공격병이 있으면 선택한 뒤에 턴이 넘어간다', () => {
    let s = started();
    s = ok(s, 'allies', { type: 'placeSoldiers', territory: 'sa', kind: 'attack', count: 2 });
    s = ok(s, 'allies', { type: 'captureNeutral', source: 'sa', target: 'n1' });
    expect(s).toMatchObject({ turn: 'allies', pendingOccupy: { source: 'sa', target: 'n1' } });
    expect(err(s, 'allies', buyChip)).toBe('OCCUPY_PENDING');
    expect(err(s, 'axis', { type: 'occupy', count: 0 })).toBe('NOT_YOUR_TURN');
    expect(err(s, 'allies', { type: 'occupy', count: 3 })).toBe('INVALID_ACTION');
    s = ok(s, 'allies', { type: 'occupy', count: 1 });
    expect([s.territories.sa.attackSoldiers, s.territories.n1.attackSoldiers]).toEqual([1, 1]);
    expect(s).toMatchObject({ turn: 'axis', pendingOccupy: null });
  });

  it('점령 후 방어병도 옮길 수 있고, 방어병만 있어도 선택을 기다린다', () => {
    let s = started();
    s = ok(s, 'allies', { type: 'placeSoldiers', territory: 'sa', kind: 'defense', count: 2 });
    s.players.allies.attackChips = 10;
    s = ok(s, 'allies', { type: 'captureNeutral', source: 'sa', target: 'n1' });
    expect(s.pendingOccupy).toEqual({ source: 'sa', target: 'n1' });
    expect(err(s, 'allies', { type: 'occupy', count: 0, defense: 3 })).toBe('INVALID_ACTION');
    expect(err(s, 'allies', { type: 'occupy', count: 1, defense: 0 })).toBe('INVALID_ACTION');
    expect(err(s, 'allies', { type: 'occupy', count: 0, defense: -1 })).toBe('INVALID_ACTION');
    s = ok(s, 'allies', { type: 'occupy', count: 0, defense: 1 });
    expect([s.territories.sa.defenseSoldiers, s.territories.n1.defenseSoldiers]).toEqual([1, 1]);
    expect(s.turn).toBe('axis');
  });

  it('기권하면 언제든 상대가 승리한다', () => {
    expect(ok(started(), 'axis', { type: 'resign' })).toMatchObject({ status: 'finished', winner: 'allies' });
  });
});

describe('구매와 병력', () => {
  it('칩은 1회 1~5개', () => {
    const s = started();
    expect(ok(s, 'allies', { type: 'buyChips', kind: 'defense', count: 5 }).players.allies)
      .toMatchObject({ ras: 33, defenseChips: 15 });
    for (const count of [0, -1, 6, 1.5, NaN]) {
      expect(err(s, 'allies', { type: 'buyChips', kind: 'defense', count })).toBe('INVALID_ACTION');
    }
  });

  it('초기 병력을 한 번 배치해야 그 종류를 살 수 있고, 한도를 지킨다', () => {
    let s = started();
    s.territories.n1.owner = 'allies'; // 영토 2개, 한도 4
    const buy: GameAction = { type: 'buySoldiers', kind: 'attack', count: 1 };
    expect(err(s, 'allies', buy)).toBe('PURCHASE_LOCKED');
    s = ok(s, 'allies', { type: 'placeSoldiers', territory: 'sa', kind: 'attack', count: 1 });
    expect(err(s, 'allies', { type: 'buySoldiers', kind: 'defense', count: 1 })).toBe('PURCHASE_LOCKED');
    expect(err(s, 'allies', { ...buy, count: 2 })).toBe('HOLDING_LIMIT');
    expect(ok(s, 'allies', buy).players.allies.attackReserve).toBe(3);
  });

  it('영토당 3개까지, 이동은 내 턴에만', () => {
    let s = started();
    s.territories.h1.owner = 'allies'; // 인접하지 않아도 이동 가능
    s = ok(s, 'allies', { type: 'placeSoldiers', territory: 'sa', kind: 'attack', count: 3 });
    s = ok(s, 'allies', { type: 'moveSoldiers', from: 'sa', to: 'h1', kind: 'attack', count: 2 });
    expect(s.territories.h1.attackSoldiers).toBe(2);
    expect(s.actionUsed).toBe(false);
    const theirs = ok(s, 'allies', buyChip);
    expect(err(theirs, 'allies', { type: 'moveSoldiers', from: 'h1', to: 'sa', kind: 'attack', count: 1 }))
      .toBe('NOT_YOUR_TURN');
  });

  it('필요 없는 병력 제거는 할 수 없다', () => {
    expect(err(started(), 'allies', { type: 'removeSoldiers', territory: null, kind: 'attack', count: 1 }))
      .toBe('INVALID_ACTION');
  });
});

describe('중립 점령', () => {
  it('요구 공격력: 일반 10, 고수익 인접 12, 고수익 18', () => {
    expect([requiredAttack(map, 'n1'), requiredAttack(map, 'n2'), requiredAttack(map, 'h1')])
      .toEqual([10, 12, 18]);
  });

  it('칩 + 출발 영토의 공격병 보너스로 판정하고 칩은 소모하지 않는다', () => {
    let s = started();
    s.territories.n1.owner = 'allies';
    s.players.allies.attackChips = 8;
    const capture: GameAction = { type: 'captureNeutral', source: 'n1', target: 'n2' };
    s = ok(s, 'allies', { type: 'placeSoldiers', territory: 'sa', kind: 'attack', count: 2 });
    expect(err(s, 'allies', capture)).toBe('NOT_ENOUGH_ATTACK'); // 다른 영토의 병력은 제외
    s = ok(s, 'allies', { type: 'moveSoldiers', from: 'sa', to: 'n1', kind: 'attack', count: 2 });
    s = ok(s, 'allies', capture); // 8 + 4 = 12
    expect(s.territories.n2.owner).toBe('allies');
    expect(s.players.allies.attackChips).toBe(8);
  });

  it('고르지 않은 시작 후보의 요구 공격력은 10', () => {
    expect(requiredAttack(map, 'sx')).toBe(10);
  });

  it('인접해야 한다', () => {
    expect(err(started(), 'allies', { type: 'captureNeutral', source: 'sa', target: 'n2' }))
      .toBe('NOT_ADJACENT');
  });
});

describe('전투', () => {
  it('방어 칩은 (총 공격력 − 방어병 방어력) 이하로만 낸다', () => {
    // 공격: 칩 2 + 공격병 2명(4) = 6, 방어병 1명 = 2 → 칩은 4개까지
    const s = ok(front(2, 1), 'allies', { type: 'declareAttack', source: 'n1', target: 'n2', chips: 2 });
    expect(err(s, 'axis', { type: 'defend', chips: 5 })).toBe('CHIP_CAP');
    expect(err(s, 'axis', { type: 'defend', chips: 4 })).toBe('OK');
    expect(err(s, 'allies', { type: 'defend', chips: 0 })).toBe('NOT_YOUR_TURN');
    expect(err(s, 'allies', buyChip)).toBe('BATTLE_PENDING');
  });

  it('방어병만으로 공격력 이상이면 방어 칩을 낼 수 없다', () => {
    const s = ok(front(0, 1), 'allies', { type: 'declareAttack', source: 'n1', target: 'n2', chips: 1 });
    expect(err(s, 'axis', { type: 'defend', chips: 1 })).toBe('CHIP_CAP');
    expect(err(s, 'axis', { type: 'defend', chips: 0 })).toBe('OK');
  });

  it('공격이 높으면 방어병이 피해를 입고 칩이 소모된다', () => {
    const r = fight(front(1, 3), 7, 1); // 9 대 7 → 피해 1
    expect(r.battle).toEqual({ attackTotal: 9, defenseTotal: 7, damage: 1, captured: false });
    expect(r.state.territories.n2.defenseSoldiers).toBe(2);
    expect(r.state.players.allies.attackChips).toBe(3);
    expect(r.state.players.axis.defenseChips).toBe(9);
  });

  it('실패(동점 포함)하면 차이와 관계없이 공격병 1개를 잃는다', () => {
    expect(fight(front(2, 3), 1, 0).state.territories.n1.attackSoldiers).toBe(1); // 5 대 6
    expect(fight(front(2, 3), 0, 0).state.territories.n1.attackSoldiers).toBe(1); // 4 대 6
    const none = fight(front(0, 3), 1, 0); // 공격병이 없으면 그대로 0
    expect(none.state.territories.n1.attackSoldiers).toBe(0);
    const tie = fight(front(1, 1), 0, 0).state; // 2 대 2
    expect([tie.territories.n1.attackSoldiers, tie.territories.n2.defenseSoldiers]).toEqual([0, 1]);
  });

  it('방어병이 0이면 차이가 1이어도 점령하고, 그곳의 상대 공격병은 사라진다', () => {
    const s = front(0, 0);
    s.territories.n2.attackSoldiers = 2;
    const r = fight(s, 1, 0);
    expect(r.battle).toMatchObject({ damage: 0, captured: true });
    expect(r.state.territories.n2).toEqual({ owner: 'allies', attackSoldiers: 0, defenseSoldiers: 0 });
  });

  it('전투가 끝나면 턴이 넘어간다', () => {
    expect(fight(front(1, 3), 7, 1).state.turn).toBe('axis');
  });

  it('영토를 잃어 한도를 넘으면 제거할 때까지 진행할 수 없다', () => {
    let s = fight(front(0, 0), 1, 0).state; // 추축국: 시작 영토 1개, 대기 병력 3/3
    expect(s.players.axis).toMatchObject({ attackExcess: 1, defenseExcess: 1 });
    expect(err(s, 'axis', buyChip)).toBe('REMOVAL_REQUIRED');
    s = ok(s, 'axis', { type: 'removeSoldiers', territory: null, kind: 'attack', count: 1 });
    s = ok(s, 'axis', { type: 'removeSoldiers', territory: null, kind: 'defense', count: 1 });
    expect(ok(s, 'axis', buyChip).turn).toBe('allies');
  });
});

describe('승리', () => {
  it('상대의 시작 영토를 점령하면 승리', () => {
    let s = started();
    s.territories.n3.owner = 'allies';
    s = ok(s, 'allies', { type: 'declareAttack', source: 'n3', target: 'sx', chips: 1 });
    s = ok(s, 'axis', { type: 'defend', chips: 0 });
    expect(s).toMatchObject({ status: 'finished', winner: 'allies' });
    expect(err(s, 'allies', buyChip)).toBe('GAME_NOT_ACTIVE');
  });

  it('일반 영토 5개면 승리하고 시작 영토는 세지 않는다', () => {
    const wide: MapDef = Object.fromEntries([
      def('sa', 'start', ['n0', 'n1', 'n2', 'n3', 'n4'], 'allies'),
      ...[0, 1, 2, 3, 4].map((i) => def(`n${i}`, 'normal', ['sa'])),
    ]);
    const s = createInitialState(wide);
    s.players.allies.startTerritory = 'sa';
    for (const id of ['sa', 'n0', 'n1', 'n2']) s.territories[id].owner = 'allies';
    s.players.allies.attackChips = 10;
    const four = applyAction(s, wide, 'allies', { type: 'captureNeutral', source: 'sa', target: 'n3' });
    expect(four.ok && four.state.winner).toBeNull();
    if (!four.ok) return;
    four.state.turn = 'allies';
    const five = applyAction(four.state, wide, 'allies', { type: 'captureNeutral', source: 'sa', target: 'n4' });
    expect(five.ok && five.state.winner).toBe('allies');
  });
});
