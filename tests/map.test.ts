import { describe, expect, it } from 'vitest';
import adjacency from '../docs/map/adjacency.json';
import geometry from '../src/ui/mapGeometry.json';
import { MAP } from '../supabase/functions/_shared/engine/map.ts';

const sorted = (o: Record<string, readonly string[]>) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [...v].sort()]));

describe('맵', () => {
  it('규칙의 인접 관계가 그림과 같다', () => {
    const rules = Object.fromEntries(Object.values(MAP).map((d) => [d.id, d.neighbors]));
    expect(sorted(rules)).toEqual(sorted(adjacency));
    expect(Object.keys(geometry.territories).sort()).toEqual(Object.keys(MAP).sort());
  });

  it('15개: 시작 후보 4, 일반 8, 고수익 3', () => {
    const count = (kind: string) => Object.values(MAP).filter((d) => d.kind === kind).length;
    expect([count('start'), count('normal'), count('high')]).toEqual([4, 8, 3]);
  });
});
