import { CONFIG } from '../../supabase/functions/_shared/engine/config.ts';
import { ownedBy } from '../../supabase/functions/_shared/engine/rules.ts';
import type { SoldierKind } from '../../supabase/functions/_shared/engine/types.ts';
import { ActionButton, Modal, Stepper, useClamped } from './controls.tsx';
import { FACTION, SOLDIER } from './text.ts';
import type { BattleReport, Game } from './useGame.ts';

export function DefenseDialog({ game }: { game: Game }) {
  const { state, me } = game;
  const battle = state.pendingBattle!;
  const max = Math.min(state.players[me].defenseChips, battle.attackerChips);
  const [chips, setChips] = useClamped(0, 0, max);
  const attackBonus = state.territories[battle.source].attackSoldiers * CONFIG.soldier.bonus;
  const defenseBonus = state.territories[battle.target].defenseSoldiers * CONFIG.soldier.bonus;
  const attack = battle.attackerChips * CONFIG.chip.value + attackBonus;
  const defense = chips * CONFIG.chip.value + defenseBonus;
  return (
    <Modal title={`${FACTION[me]}의 방어`}>
      <p>{FACTION[battle.attacker]}이 {battle.source}에서 <b>{battle.target}</b> 영토를 공격합니다.</p>
      <p>총 공격력 <b>{attack}</b> (칩 {battle.attackerChips} + 공격병 {attackBonus})</p>
      <div className="row">
        <span className="label">낼 방어 칩 <small>최대 {max}</small></span>
        <Stepper label="방어 칩" value={chips} min={0} max={max} onChange={setChips} />
      </div>
      <p>총 방어력 <b>{defense}</b> (칩 {chips} + 방어병 {defenseBonus})</p>
      <ActionButton game={game} action={{ type: 'defend', chips }}>방어하기</ActionButton>
    </Modal>
  );
}

export function ReportDialog({ report, onClose }: { report: BattleReport; onClose: () => void }) {
  const success = report.attackTotal > report.defenseTotal;
  return (
    <Modal title={success ? '공격 성공' : '공격 실패'}>
      <p>{FACTION[report.attacker]} · {report.source} → {report.target}</p>
      <p className="score">{report.attackTotal} <small>공격</small> : {report.defenseTotal} <small>방어</small></p>
      <p>사용한 칩: 공격 {report.attackerChips}, 방어 {report.defenderChips}</p>
      <p>
        {success
          ? `방어병 피해 ${report.damage}${report.captured ? ` · ${report.target} 점령!` : ''}`
          : `공격병 피해 ${report.damage}`}
      </p>
      <button autoFocus onClick={onClose}>확인</button>
    </Modal>
  );
}

export function RemovalDialog({ game }: { game: Game }) {
  const { state, me } = game;
  const p = state.players[me];
  const rows = (kind: SoldierKind) => {
    const need = kind === 'attack' ? p.attackExcess : p.defenseExcess;
    if (need === 0) return null;
    const reserve = kind === 'attack' ? p.attackReserve : p.defenseReserve;
    const places = [
      { id: null as string | null, label: '대기 병력', n: reserve },
      ...ownedBy(state, me).map((id) => ({
        id: id as string | null,
        label: id,
        n: kind === 'attack' ? state.territories[id].attackSoldiers : state.territories[id].defenseSoldiers,
      })),
    ].filter((place) => place.n > 0);
    return (
      <div key={kind}>
        <h3>{SOLDIER[kind]} {need}개 제거</h3>
        {places.map((place) => (
          <div className="row" key={place.label}>
            <span className="label">{place.label} <b>{place.n}</b></span>
            <ActionButton game={game} action={{ type: 'removeSoldiers', territory: place.id, kind, count: 1 }}>
              1 제거
            </ActionButton>
          </div>
        ))}
      </div>
    );
  };
  return (
    <Modal title={`${FACTION[me]}: 초과 병력 제거`}>
      <p>영토를 잃어 보유 한도를 넘었습니다. 제거할 병력을 고르세요.</p>
      {rows('attack')}
      {rows('defense')}
    </Modal>
  );
}

export function ConquestDialog({ game }: { game: Game }) {
  const { source, target } = game.conquest!;
  const from = game.state.territories[source].attackSoldiers;
  const room = CONFIG.soldier.maxPerTerritory - game.state.territories[target].attackSoldiers;
  const max = Math.min(from, room);
  const [count, setCount] = useClamped(0, 0, max);
  const confirm = () => {
    if (count > 0) game.dispatch({ type: 'moveSoldiers', from: source, to: target, kind: 'attack', count });
    game.closeConquest();
  };
  return (
    <Modal title={`${target} 점령`}>
      <p>{source}의 공격병을 {target} 영토로 옮길까요?</p>
      <div className="row">
        <span className="label">옮길 공격병 <small>{source}에 {from}</small></span>
        <Stepper label="옮길 공격병" value={count} min={0} max={max} onChange={setCount} />
      </div>
      <button onClick={confirm}>{count > 0 ? `${count}개 옮기기` : '옮기지 않기'}</button>
    </Modal>
  );
}
