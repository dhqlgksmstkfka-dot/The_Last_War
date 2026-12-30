import { useEffect, useState, type ReactNode } from 'react';
import { MAP } from '../../supabase/functions/_shared/engine/map.ts';
import { movableAfterCapture } from '../../supabase/functions/_shared/engine/rules.ts';
import type { GameAction, GameState, SoldierKind } from '../../supabase/functions/_shared/engine/types.ts';
import { Modal } from './controls.tsx';
import { DefenseDialog, RemovalDialog, ReportDialog } from './Dialogs.tsx';
import type { Game } from './game.ts';
import { Ghost, MapView, useDrag, type Dragged } from './MapView.tsx';
import { Shop } from './Panels.tsx';
import { PlayerPanel } from './PlayerPanel.tsx';
import { TerritoryInfo } from './TerritoryInfo.tsx';
import { ERROR, FACTION, SOLDIER } from './text.ts';

export function GameScreen({ game, notice, endLabel, onEnd }: {
  game: Game;
  /** 차례 옆에 보여 줄 안내 */
  notice?: ReactNode;
  endLabel: string;
  onEnd: () => void;
}) {
  const { state, me } = game;
  const [selected, setSelected] = useState<string | null>(null);
  const [lastOwn, setLastOwn] = useState<string | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [dropError, setDropError] = useState('');
  /** 점령 후 '옮기기'를 고른 뒤 끌어다 놓은 수. null이면 아직 묻는 중 */
  const [moved, setMoved] = useState<Record<SoldierKind, number> | null>(null);

  const player = state.players[me];
  const removing = player.attackExcess + player.defenseExcess > 0;
  const defending = state.pendingBattle !== null && state.pendingBattle.attacker !== me;
  const occupy = state.turn === me ? state.pendingOccupy : null;
  const myTurn = state.status === 'playing' && state.turn === me;
  const source = lastOwn && state.territories[lastOwn].owner === me ? lastOwn : null;

  useEffect(() => {
    setSelected(null);
    setLastOwn(null);
    setDropError('');
    setMoved(null);
  }, [state.turn, me]);
  // 점령하면 정보 창을 닫아 병력을 끌 자리를 비운다
  const occupying = state.pendingOccupy !== null;
  useEffect(() => {
    if (occupying) setSelected(null);
  }, [occupying]);

  const select = (id: string | null) => {
    setSelected((current) => (id === current ? null : id));
    setDropError('');
    if (id === null) setLastOwn(null);
    else if (state.territories[id].owner === me) setLastOwn(id);
  };

  // 점령 후 이동은 확정 전까지 화면에만 반영한다
  const shown: GameState = occupy && moved ? structuredClone(state) : state;
  if (occupy && moved) {
    shown.territories[occupy.source].attackSoldiers -= moved.attack;
    shown.territories[occupy.target].attackSoldiers += moved.attack;
    shown.territories[occupy.source].defenseSoldiers -= moved.defense;
    shown.territories[occupy.target].defenseSoldiers += moved.defense;
  }

  const toAction = ({ kind, from }: Dragged, to: string): GameAction => from === null
    ? { type: 'placeSoldiers', territory: to, kind, count: 1 }
    : { type: 'moveSoldiers', from, to, kind, count: 1 };

  const canDrag = ({ kind, from }: Dragged) => {
    // 점령 후 이동은 '완료' 전까지 화면에서만 옮기므로, 서버 응답을 읽는 중에도 끌 수 있다
    if ((game.busy && !occupy) || !myTurn || removing) return false;
    if (from !== null && state.territories[from].owner !== me) return false;
    if (!occupy) return from !== null || player[kind === 'attack' ? 'attackReserve' : 'defenseReserve'] > 0;
    // 점령 직후: '옮기기'를 고른 뒤, 출발 영토의 병력만 (되돌리기 포함)
    if (moved === null) return false;
    if (from === occupy.source) return moved[kind] < movableAfterCapture(state, occupy.source, occupy.target, kind);
    return from === occupy.target && moved[kind] > 0;
  };
  const canDrop = (soldier: Dragged, to: string) => {
    if (occupy) return to === (soldier.from === occupy.source ? occupy.target : occupy.source);
    return game.check(toAction(soldier, to)).ok;
  };
  const onDrop = (soldier: Dragged, to: string) => {
    if (occupy) {
      const step = soldier.from === occupy.source ? 1 : -1;
      if (canDrop(soldier, to)) setMoved((n) => n && { ...n, [soldier.kind]: n[soldier.kind] + step });
      else setDropError(`지금은 ${occupy.source}의 병력을 ${occupy.target}로만 옮길 수 있습니다`);
      return;
    }
    const action = toAction(soldier, to);
    const result = game.check(action);
    setDropError(result.ok ? '' : ERROR[result.error]);
    if (result.ok) void game.dispatch(action);
  };
  const drag = useDrag({ canDrag, canDrop, onDrop });

  // 시작 전에는 시작 후보를, 그 뒤에는 눌러 둔 내 영토에서 지금 점령·공격 가능한 곳을 강조한다
  const targets = new Set<string>(
    !myTurn || occupy ? []
    : player.startTerritory === null
      ? Object.values(MAP).filter((d) => d.startFor === me).map((d) => d.id)
      : source
        ? MAP[source].neighbors.filter((target) =>
            game.check({ type: 'captureNeutral', source, target }).ok
            || game.check({ type: 'declareAttack', source, target, chips: 0 }).ok)
        : [],
  );

  const finishOccupy = async ({ attack, defense }: Record<SoldierKind, number>) => {
    if (await game.dispatch({ type: 'occupy', count: attack, defense })) setMoved(null);
  };

  return (
    <div className="app">
      <header className={`top ${state.turn}`}>
        <h1><img className="logo small" src="./logo.svg" alt="" />The Last War</h1>
        <p><b>{FACTION[state.turn]}</b>의 턴 · 액션 {state.actionUsed ? '사용함' : '남음'} {notice}</p>
        <div>
          <button disabled={!game.check({ type: 'resign' }).ok} onClick={() => setConfirmResign(true)}>
            기권
          </button>
        </div>
      </header>
      <p className="hint">액션을 사용하면 턴이 바로 끝납니다. 병력은 액션 전에 끌어서 배치하고 옮기세요.</p>

      {occupy && (
        <div className="occupy-bar" role="status">
          {moved === null ? (
            <>
              <b>{occupy.target} 점령! 병력을 옮기시겠습니까?</b>
              <button className="primary" onClick={() => setMoved({ attack: 0, defense: 0 })}>옮기기</button>
              <button disabled={game.busy} onClick={() => void finishOccupy({ attack: 0, defense: 0 })}>옮기지 않기</button>
            </>
          ) : (
            <>
              <b>{occupy.source}의 병력을 끌어서 {occupy.target}에 놓으세요. (공격병 {moved.attack} · 방어병 {moved.defense} 옮김)</b>
              <button className="primary" disabled={game.busy} onClick={() => void finishOccupy(moved)}>완료</button>
            </>
          )}
        </div>
      )}

      <main>
        <PlayerPanel state={shown} faction="allies" active={state.turn === 'allies'} />
        <div className="board">
          <MapView state={shown} selected={selected} targets={targets} onSelect={select}
            drag={drag} canDrag={canDrag} canDrop={canDrop}
            popover={selected && (
              <TerritoryInfo key={selected} game={game} id={selected} source={source}
                onClose={() => select(null)} />
            )} />
          <div className="tray">
            <b>{FACTION[me]} 대기 병력</b>
            {(['attack', 'defense'] as const).map((kind) => {
              const count = kind === 'attack' ? player.attackReserve : player.defenseReserve;
              return (
                <span key={kind} className="tray-group" aria-label={`대기 ${SOLDIER[kind]} ${count}개`}>
                  {Array.from({ length: count }, (_, i) => (
                    <span key={i} data-reserve={kind}
                      className={`token ${kind}${canDrag({ kind, from: null }) ? ' movable' : ''}`}
                      onPointerDown={drag.start({ kind, from: null })}>
                      {kind === 'attack' ? '공' : '방'}
                    </span>
                  ))}
                  {count === 0 && <small>{SOLDIER[kind]} 없음</small>}
                </span>
              );
            })}
            {dropError && <span role="alert" className="warn">{dropError}</span>}
          </div>
        </div>
        <PlayerPanel state={shown} faction="axis" active={state.turn === 'axis'} />
      </main>

      <footer>
        <Shop game={game} />
      </footer>
      <Ghost drag={drag} />

      {/* 한 번에 하나만: 승리 → 전투 결과 → 병력 제거 → 방어 */}
      {state.winner ? (
        <Modal title={`${FACTION[state.winner]} 승리!`}>
          {game.forfeit && <p>{state.winner === me ? '상대가 게임을 떠났습니다.' : '20초 넘게 자리를 비워 패배했습니다.'}</p>}
          {game.report && <p className="score">{game.report.attackTotal} : {game.report.defenseTotal}</p>}
          <button autoFocus onClick={onEnd}>{endLabel}</button>
        </Modal>
      ) : game.report ? (
        <ReportDialog report={game.report} onClose={game.closeReport} />
      ) : removing ? (
        <RemovalDialog game={game} />
      ) : defending ? (
        <DefenseDialog game={game} />
      ) : confirmResign ? (
        <Modal title="기권">
          <p>{FACTION[me]}이 기권하면 상대가 승리합니다. 기권할까요?</p>
          <div className="row">
            <button onClick={async () => { await game.dispatch({ type: 'resign' }); setConfirmResign(false); }}>
              기권하기
            </button>
            <button onClick={() => setConfirmResign(false)}>취소</button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
