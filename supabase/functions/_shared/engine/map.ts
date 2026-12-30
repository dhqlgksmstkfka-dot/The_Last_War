import type { Faction, MapDef, TerritoryKind } from './types.ts';

const t = (
  id: string, kind: TerritoryKind, neighbors: string[], startFor: Faction | null = null,
) => [id, { id, kind, neighbors, startFor }] as const;

/** 승인된 v0.3 맵 (15개). 그림: docs/map/draft.png */
export const MAP: MapDef = Object.fromEntries([
  t('S1', 'start', ['S2', 'A1', 'A2'], 'allies'),
  t('S2', 'start', ['S1', 'A2'], 'allies'),
  t('A1', 'normal', ['S1', 'A2', 'B1']),
  t('A2', 'normal', ['S1', 'S2', 'A1', 'B1', 'B2']),
  t('B1', 'normal', ['A1', 'A2', 'B2', 'H1', 'H2']),
  t('B2', 'normal', ['A2', 'B1', 'H2', 'H3']),
  t('H1', 'high', ['B1', 'H2', 'B3']),
  t('H2', 'high', ['B1', 'B2', 'H1', 'H3', 'B3', 'B4']),
  t('H3', 'high', ['B2', 'H2', 'B4']),
  t('B3', 'normal', ['H1', 'H2', 'B4', 'A3']),
  t('B4', 'normal', ['H2', 'H3', 'B3', 'A3', 'A4']),
  t('A3', 'normal', ['B3', 'B4', 'A4', 'S3', 'S4']),
  t('A4', 'normal', ['B4', 'A3', 'S4']),
  t('S3', 'start', ['A3', 'S4'], 'axis'),
  t('S4', 'start', ['A3', 'A4', 'S3'], 'axis'),
]);
