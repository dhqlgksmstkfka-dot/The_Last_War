import { useState } from 'react';
import { CONFIG } from '../../supabase/functions/_shared/engine/config.ts';
import { MAP } from '../../supabase/functions/_shared/engine/map.ts';
import { requiredAttack } from '../../supabase/functions/_shared/engine/rules.ts';
import { ActionButton, Stepper, useClamped } from './controls.tsx';
import type { Game } from './game.ts';
import { FACTION, KIND, SOLDIER } from './text.ts';

/** 공격하기 → 낼 칩을 고르고 확정 */
function Attack({ game, source, target }: { game: Game; source: string; target: string }) {
  const [choosing, setChoosing] = useState(false);
  const max = game.state.players[game.me].attackChips;
  const [chips, setChips] = useClamped(0, 0, max);
  const soldiers = game.state.territories[source].attackSoldiers;
  const bonus = soldiers * CONFIG.soldier.bonus;
  if (!choosing) {
    return (
      <button className="primary" disabled={game.busy || !game.check({ type: 'declareAttack', source, target, chips: 0 }).ok}
        onClick={() => setChoosing(true)}>
        공격하기
      </button>
    );
  }
  return (
    <>
      <div className="row">
        <span>낼 공격 칩</span>
        <Stepper label="공격 칩" value={chips} min={0} max={max} onChange={setChips} />
      </div>
      <p>{source}에서 총 공격력 <b>{chips * CONFIG.chip.value + bonus}</b></p>
      {soldiers === 0 && <p className="warn">공격병 없이 칩만으로 공격하는 것은 추천하지 않습니다.</p>}
      <ActionButton game={game} action={{ type: 'declareAttack', source, target, chips }}>공격 확정 (턴 종료)</ActionButton>
    </>
  );
}

/** 영토 옆에 뜨는 정보와 행동. source는 먼저 눌러 둔 내 영토 */
export function TerritoryInfo({ game, id, source, onClose }: {
  game: Game; id: string; source: string | null; onClose: () => void;
}) {
  const { state, me } = game;
  const t = state.territories[id];
  const def = MAP[id];
  const myTurn = state.status === 'playing' && state.turn === me && !state.pendingOccupy;
  const started = state.players[me].startTerritory !== null;
  const adjacentSource = source !== null && MAP[source].neighbors.includes(id) ? source : null;

  return (
    <div role="group" aria-label={`${id} 정보`}>
      <div className="popover-head">
        <b>{id}</b> <small>{KIND[def.kind]}</small>
        <button aria-label="닫기" onClick={onClose}>×</button>
      </div>
      {t.owner ? (
        <>
          <p><b className={t.owner}>{FACTION[t.owner]}</b>의 땅입니다.</p>
          <p>{SOLDIER.attack} <b>{t.attackSoldiers}</b>개 · {SOLDIER.defense} <b>{t.defenseSoldiers}</b>개</p>
        </>
      ) : (
        <>
          <p>아무도 점령하지 않았습니다.</p>
          <p className="note">요구 공격력 {requiredAttack(MAP, id)}</p>
        </>
      )}
      {myTurn && !started && def.startFor === me && t.owner === null && (
        <ActionButton game={game} action={{ type: 'chooseStart', territory: id }}>여기서 시작하기</ActionButton>
      )}
      {myTurn && started && t.owner !== me && (
        adjacentSource ? (
          t.owner === null
            ? <ActionButton game={game} action={{ type: 'captureNeutral', source: adjacentSource, target: id }}>점령하기</ActionButton>
            : <Attack key={`${adjacentSource}-${id}`} game={game} source={adjacentSource} target={id} />
        ) : <p className="note">{t.owner ? '공격' : '점령'}하려면 먼저 인접한 내 땅을 누르세요.</p>
      )}
    </div>
  );
}
