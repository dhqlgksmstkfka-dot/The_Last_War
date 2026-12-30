import { useState, type ReactNode } from 'react';
import { MAP } from '../../supabase/functions/_shared/engine/map.ts';
import { Modal } from './controls.tsx';
import { DefenseDialog, OccupyDialog, RemovalDialog, ReportDialog } from './Dialogs.tsx';
import type { Game } from './game.ts';
import { MapView } from './MapView.tsx';
import { Shop, TerritoryPanel } from './Panels.tsx';
import { PlayerPanel } from './PlayerPanel.tsx';
import { FACTION } from './text.ts';

export function GameScreen({ game, notice, endLabel, onEnd }: {
  game: Game;
  /** 차례 옆에 보여 줄 안내 */
  notice?: ReactNode;
  endLabel: string;
  onEnd: () => void;
}) {
  const { state, me } = game;
  const [selected, setSelected] = useState<string | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);

  const player = state.players[me];
  const removing = player.attackExcess + player.defenseExcess > 0;
  const defending = state.pendingBattle !== null && state.pendingBattle.attacker !== me;
  const occupying = state.pendingOccupy !== null && state.turn === me;

  // 시작 전에는 시작 후보를, 그 뒤에는 선택한 내 영토에서 지금 점령·공격 가능한 곳을 강조한다
  const targets = new Set<string>(
    state.status !== 'playing' || state.turn !== me ? []
    : player.startTerritory === null
      ? Object.values(MAP).filter((d) => d.startFor === me).map((d) => d.id)
      : selected && state.territories[selected].owner === me
        ? MAP[selected].neighbors.filter((target) =>
            game.check({ type: 'captureNeutral', source: selected, target }).ok
            || game.check({ type: 'declareAttack', source: selected, target, chips: 0 }).ok)
        : [],
  );

  return (
    <div className="app">
      <header className={`top ${state.turn}`}>
        <h1>세력전쟁</h1>
        <p><b>{FACTION[state.turn]}</b>의 턴 · 액션 {state.actionUsed ? '사용함' : '남음'} {notice}</p>
        <div>
          <button disabled={!game.check({ type: 'resign' }).ok} onClick={() => setConfirmResign(true)}>
            기권
          </button>
        </div>
      </header>
      <p className="hint">액션을 사용하면 턴이 바로 끝납니다. 병력 배치와 이동은 액션 전에 하세요.</p>

      <main>
        <PlayerPanel state={state} faction="allies" active={state.turn === 'allies'} />
        <MapView state={state} selected={selected} targets={targets} onSelect={setSelected} />
        <PlayerPanel state={state} faction="axis" active={state.turn === 'axis'} />
      </main>

      <footer>
        <TerritoryPanel game={game} id={selected} />
        <Shop game={game} />
      </footer>

      {/* 한 번에 하나만: 승리 → 전투 결과 → 병력 제거 → 방어 → 점령 후 이동 */}
      {state.winner ? (
        <Modal title={`${FACTION[state.winner]} 승리!`}>
          {game.report && <p className="score">{game.report.attackTotal} : {game.report.defenseTotal}</p>}
          <button autoFocus onClick={onEnd}>{endLabel}</button>
        </Modal>
      ) : game.report ? (
        <ReportDialog report={game.report} onClose={game.closeReport} />
      ) : removing ? (
        <RemovalDialog game={game} />
      ) : defending ? (
        <DefenseDialog game={game} />
      ) : occupying ? (
        <OccupyDialog game={game} />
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
