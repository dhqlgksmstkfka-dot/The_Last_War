import { lazy, Suspense, useState } from 'react';
import { GameScreen } from './GameScreen.tsx';
import { useLocalGame } from './useGame.ts';

// VITE_OFFLINE=1 로 만들면 서버 연결 없이 연습 모드만 담긴다
const OnlineApp = import.meta.env.VITE_OFFLINE
  ? null
  : lazy(() => import('./OnlineApp.tsx').then((m) => ({ default: m.OnlineApp })));

function Practice({ onExit }: { onExit?: () => void }) {
  const game = useLocalGame();
  const [round, setRound] = useState(0);
  return (
    <>
      {onExit && <p className="hint"><button onClick={onExit}>연습 끝내기</button></p>}
      <GameScreen key={round} game={game} endLabel="새 게임"
        onEnd={() => { game.restart(); setRound(round + 1); }} />
    </>
  );
}

export function App() {
  const [practice, setPractice] = useState(false);
  if (!OnlineApp) return <Practice />;
  if (practice) return <Practice onExit={() => setPractice(false)} />;
  return (
    <Suspense fallback={<p className="hint">불러오는 중…</p>}>
      <OnlineApp onPractice={() => setPractice(true)} />
    </Suspense>
  );
}
