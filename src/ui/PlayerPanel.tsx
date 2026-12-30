import { MAP } from '../../supabase/functions/_shared/engine/map.ts';
import { CONFIG } from '../../supabase/functions/_shared/engine/config.ts';
import { ownedBy, soldierCount, soldierLimit, turnIncome } from '../../supabase/functions/_shared/engine/rules.ts';
import type { Faction, GameState } from '../../supabase/functions/_shared/engine/types.ts';
import { FACTION } from './text.ts';

export function PlayerPanel({ state, faction, active }: { state: GameState; faction: Faction; active: boolean }) {
  const p = state.players[faction];
  const owned = ownedBy(state, faction);
  const count = (kind: string) => owned.filter((id) => MAP[id].kind === kind).length;
  const limit = soldierLimit(state, faction);
  return (
    <section className={`player ${faction}${active ? ' active' : ''}`}>
      <h2>{FACTION[faction]}</h2>
      <dl>
        <dt>라스</dt>
        <dd><b>{p.ras}</b> / {CONFIG.maxRas} <small>(턴당 +{turnIncome(state, MAP, faction)})</small></dd>
        <dt>공격력 칩</dt>
        <dd><b>{p.attackChips}</b></dd>
        <dt>방어력 칩</dt>
        <dd><b>{p.defenseChips}</b></dd>
        <dt>공격병</dt>
        <dd><b>{soldierCount(state, faction, 'attack')}</b> / {limit} <small>(대기 {p.attackReserve})</small></dd>
        <dt>방어병</dt>
        <dd><b>{soldierCount(state, faction, 'defense')}</b> / {limit} <small>(대기 {p.defenseReserve})</small></dd>
        <dt>고수익</dt>
        <dd>{count('high')} / {CONFIG.victory.highTerritories}</dd>
        <dt>일반</dt>
        <dd>{count('normal')} / {CONFIG.victory.normalTerritories}</dd>
        <dt>시작 영토</dt>
        <dd>{p.startTerritory ?? '미선택'}</dd>
      </dl>
    </section>
  );
}
