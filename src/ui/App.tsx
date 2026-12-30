import { useState } from 'react';
import { MAP } from '../../supabase/functions/_shared/engine/map.ts';
import { Modal } from './controls.tsx';
import { ConquestDialog, DefenseDialog, RemovalDialog, ReportDialog } from './Dialogs.tsx';
import { MapView } from './MapView.tsx';
import { Shop, TerritoryPanel } from './Panels.tsx';
import { PlayerPanel } from './PlayerPanel.tsx';
import { FACTION } from './text.ts';
import { useGame } from './useGame.ts';

export function App() {
  const game = useGame();
  const { state, me } = game;
  const [selected, setSelected] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const player = state.players[me];
  const removing = player.attackExcess + player.defenseExcess > 0;

  // 시작 전에는 시작 후보를, 그 뒤에는 선택한 내 영토에서 지금 점령·공격 가능한 곳을 강조한다
  const targets = new Set<string>(
    state.status !== 'playing' ? []
    : player.startTerritory === null
      ? Object.values(MAP).filter((d) => d.startFor === me).map((d) => d.id)
      : selected && state.territories[selected].owner === me && !state.actionUsed
        ? MAP[selected].neighbors.filter((target) =>
            game.check({ type: 'captureNeutral', source: selected, target }).ok
            || game.check({ type: 'declareAttack', source: selected, target, chips: 0 }).ok)
        : [],
  );

  const reset = () => {
    game.reset();
    setSelected(null);
    setConfirmReset(false);
  };

  return (
    <div className="app">
      <header className={`top ${state.turn}`}>
        <h1>세력전쟁</h1>
        <p><b>{FACTION[state.turn]}</b>의 턴 · 액션 {state.actionUsed ? '사용함' : '남음'}</p>
        <div>
          <button className="primary" disabled={!game.check({ type: 'endTurn' }).ok}
            onClick={() => { game.dispatch({ type: 'endTurn' }); setSelected(null); }}>
            턴 종료
          </button>
          <button onClick={() => setConfirmReset(true)}>초기화</button>
        </div>
      </header>

      <main>
        <PlayerPanel state={state} faction="allies" active={state.turn === 'allies'} />
        <MapView state={state} selected={selected} targets={targets} onSelect={setSelected} />
        <PlayerPanel state={state} faction="axis" active={state.turn === 'axis'} />
      </main>

      <footer>
        <TerritoryPanel game={game} id={selected} />
        <Shop game={game} />
      </footer>

      {/* 한 번에 하나만: 전투 결과 → 병력 제거 → 방어 → 점령 후 이동 */}
      {state.winner ? (
        <Modal title={`${FACTION[state.winner]} 승리!`}>
          {game.report && <p className="score">{game.report.attackTotal} : {game.report.defenseTotal}</p>}
          <button autoFocus onClick={reset}>새 게임</button>
        </Modal>
      ) : game.report ? (
        <ReportDialog report={game.report} onClose={game.closeReport} />
      ) : removing ? (
        <RemovalDialog game={game} />
      ) : state.pendingBattle ? (
        <DefenseDialog game={game} />
      ) : game.conquest ? (
        <ConquestDialog game={game} />
      ) : confirmReset ? (
        <Modal title="게임 초기화">
          <p>진행 중인 게임을 지우고 처음부터 시작할까요?</p>
          <button onClick={reset}>초기화</button>
          <button onClick={() => setConfirmReset(false)}>취소</button>
        </Modal>
      ) : null}
    </div>
  );
}
