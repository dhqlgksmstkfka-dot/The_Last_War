import { describe, expect, it } from 'vitest';
import { createInitialState } from '../supabase/functions/_shared/engine/state.ts';
import type { MapDef } from '../supabase/functions/_shared/engine/types.ts';

// 실제 맵이 아니라 테스트용 두 칸짜리 맵
const map: MapDef = {
  a: { id: 'a', kind: 'normal', neighbors: ['b'], startFor: 'allies' },
  b: { id: 'b', kind: 'high', neighbors: ['a'], startFor: null },
};

describe('초기 상태', () => {
  const state = createInitialState(map);

  it('초기 자원을 지급하고 병력 구매는 잠겨 있다', () => {
    expect(state.players.axis).toEqual({
      ras: 40, attackChips: 10, defenseChips: 10,
      attackReserve: 3, defenseReserve: 3,
      attackUnlocked: false, defenseUnlocked: false,
      startTerritory: null, attackExcess: 0, defenseExcess: 0,
    });
  });

  it('연합국이 먼저이고 모든 영토는 중립이다', () => {
    expect(state.turn).toBe('allies');
    expect(Object.values(state.territories).every((t) => t.owner === null)).toBe(true);
  });

  it('호출할 때마다 독립된 상태를 만든다', () => {
    createInitialState(map).players.allies.ras = 0;
    expect(createInitialState(map).players.allies.ras).toBe(41);
  });
});
