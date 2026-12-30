import { useState } from 'react';
import { CONFIG } from '../../supabase/functions/_shared/engine/config.ts';
import { MAP } from '../../supabase/functions/_shared/engine/map.ts';
import { requiredAttack } from '../../supabase/functions/_shared/engine/rules.ts';
import type { GameAction, SoldierKind } from '../../supabase/functions/_shared/engine/types.ts';
import { ActionButton, Stepper, useClamped } from './controls.tsx';
import { FACTION, KIND, SOLDIER } from './text.ts';
import type { Game } from './game.ts';

const KINDS: SoldierKind[] = ['attack', 'defense'];

function ShopRow({ game, label, price, max, make }: {
  game: Game; label: string; price: number; max: number; make: (count: number) => GameAction;
}) {
  const [count, setCount] = useClamped(1, 1, max);
  return (
    <div className="row">
      <span className="label">{label} <small>{price}라스</small></span>
      <Stepper label={`${label} 수량`} value={count} min={1} max={max} onChange={setCount} />
      <ActionButton game={game} action={make(count)}>{price * count}라스로 구매</ActionButton>
    </div>
  );
}

export function Shop({ game }: { game: Game }) {
  const { chip, soldier } = CONFIG;
  return (
    <section className="card">
      <h3>구매 <small>액션 1회 · 한 종류만 · 사면 턴 종료</small></h3>
      {KINDS.map((kind) => (
        <ShopRow key={`chip-${kind}`} game={game} label={kind === 'attack' ? '공격 칩' : '방어 칩'}
          price={chip.price} max={chip.maxPerPurchase}
          make={(count) => ({ type: 'buyChips', kind, count })} />
      ))}
      {KINDS.map((kind) => (
        <ShopRow key={`soldier-${kind}`} game={game} label={SOLDIER[kind]}
          price={soldier.price} max={soldier.maxPerPurchase}
          make={(count) => ({ type: 'buySoldiers', kind, count })} />
      ))}
    </section>
  );
}

/** 선택한 적·중립 영토를 어느 영토에서 공격할지 고른다 */
function Offense({ game, target }: { game: Game; target: string }) {
  const { state, me } = game;
  const t = state.territories[target];
  const sources = MAP[target].neighbors.filter((id) => state.territories[id].owner === me);
  const [picked, setPicked] = useState<string | null>(null);
  // 기본 출발지는 공격병이 가장 많은 영토
  const strongest = [...sources].sort(
    (a, b) => state.territories[b].attackSoldiers - state.territories[a].attackSoldiers)[0];
  const source = picked && sources.includes(picked) ? picked : strongest;
  const maxChips = state.players[me].attackChips;
  const [chips, setChips] = useClamped(0, 0, maxChips);

  if (!source) return <p className="note">인접한 내 영토가 없어 {t.owner ? '공격' : '점령'}할 수 없습니다.</p>;

  const soldiers = state.territories[source].attackSoldiers;
  const bonus = soldiers * CONFIG.soldier.bonus;
  return (
    <>
      <div className="row">
        <span className="label">출발 영토</span>
        {sources.map((id) => (
          <button key={id} className={id === source ? 'chosen' : ''} aria-pressed={id === source}
            onClick={() => setPicked(id)}>
            {id} (공{state.territories[id].attackSoldiers})
          </button>
        ))}
      </div>
      {t.owner === null ? (
        <>
          <p>공격력 {maxChips * CONFIG.chip.value + bonus} (칩 {maxChips} + 공격병 {bonus}) / 요구 {requiredAttack(MAP, target)}
            <small> · 칩은 소모되지 않습니다</small></p>
          <ActionButton game={game} action={{ type: 'captureNeutral', source, target }}>점령하기 (턴 종료)</ActionButton>
        </>
      ) : (
        <>
          <div className="row">
            <span className="label">낼 공격 칩</span>
            <Stepper label="공격 칩" value={chips} min={0} max={maxChips} onChange={setChips} />
          </div>
          <p>총 공격력 {chips * CONFIG.chip.value + bonus} (칩 {chips} + 공격병 {bonus})</p>
          {soldiers === 0 && <p className="warn">공격병 없이 칩만으로 공격하는 것은 추천하지 않습니다.</p>}
          <ActionButton game={game} action={{ type: 'declareAttack', source, target, chips }}>공격하기 (턴 종료)</ActionButton>
        </>
      )}
    </>
  );
}

/** 선택한 내 영토의 병력 배치와 이동 */
function Garrison({ game, id }: { game: Game; id: string }) {
  const { state, me } = game;
  const t = state.territories[id];
  const others = Object.keys(MAP).filter((o) => o !== id && state.territories[o].owner === me);
  return (
    <>
      {KINDS.map((kind) => {
        const here = kind === 'attack' ? t.attackSoldiers : t.defenseSoldiers;
        return (
          <div className="row" key={kind}>
            <span className="label">{SOLDIER[kind]} <b>{here}</b></span>
            <ActionButton game={game} action={{ type: 'placeSoldiers', territory: id, kind, count: 1 }}>
              대기 병력 1 배치
            </ActionButton>
            {here > 0 && others.length > 0 && (
              <select aria-label={`${SOLDIER[kind]} 1 이동`} value=""
                onChange={(e) => game.dispatch({ type: 'moveSoldiers', from: id, to: e.target.value, kind, count: 1 })}>
                <option value="" disabled>1 이동 →</option>
                {others.map((o) => (
                  <option key={o} value={o}
                    disabled={!game.check({ type: 'moveSoldiers', from: id, to: o, kind, count: 1 }).ok}>{o}</option>
                ))}
              </select>
            )}
          </div>
        );
      })}
    </>
  );
}

export function TerritoryPanel({ game, id }: { game: Game; id: string | null }) {
  if (!id) {
    return (
      <section className="card">
        <h3>영토 정보</h3>
        <p className="note">맵에서 영토를 선택하세요.</p>
      </section>
    );
  }
  const { state, me } = game;
  const def = MAP[id];
  const t = state.territories[id];
  const started = state.players[me].startTerritory !== null;
  return (
    <section className="card">
      <h3>{id} <small>{KIND[def.kind]}</small></h3>
      <p>
        소유: <b>{t.owner ? FACTION[t.owner] : '중립'}</b>
        {t.owner ? ` · 공격병 ${t.attackSoldiers} · 방어병 ${t.defenseSoldiers}` : ` · 요구 공격력 ${requiredAttack(MAP, id)}`}
      </p>
      <p className="note">인접: {def.neighbors.join(', ')}</p>
      {!started ? (
        def.startFor === me && t.owner === null ? (
          <ActionButton game={game} action={{ type: 'chooseStart', territory: id }}>
            {id}에서 시작하기 (턴 종료)
          </ActionButton>
        ) : <p className="note">테두리가 강조된 시작 후보 중 하나를 고르세요.</p>
      ) : t.owner === me ? (
        <Garrison game={game} id={id} />
      ) : (
        <Offense key={id} game={game} target={id} />
      )}
    </section>
  );
}
