import type { CSSProperties } from 'react';
import { opponentOf } from '../../supabase/functions/_shared/engine/rules.ts';
import type { Game } from './game.ts';
import { FACTION } from './text.ts';

// 색종이·불티의 위치와 시간. 그릴 때마다 같도록 번호로 계산한다.
const pieces = Array.from({ length: 70 }, (_, i) => ({
  '--x': `${(i * 37) % 100}%`,
  '--delay': `${-((i * 53) % 40) / 10}s`,
  '--time': `${3 + ((i * 29) % 25) / 10}s`,
  '--drift': `${((i * 17) % 21) - 10}vw`,
  '--color': ['#ffd54a', '#ff6b5b', '#5aa9ff', '#7ddc8a', '#ffffff', '#c58bff'][i % 6],
} as CSSProperties));

export function ResultScreen({ game, endLabel, onEnd }: { game: Game; endLabel: string; onEnd: () => void }) {
  const winner = game.state.winner!;
  // 온라인은 내 진영 기준. 한 화면 연습은 양쪽 모두 나이므로 이긴 쪽을 알린다.
  const faction = game.online ? game.me : winner;
  const won = faction === winner;
  const title = `${FACTION[faction]} ${won ? '승리' : '패배'}`;
  return (
    <div className={`result ${won ? 'won' : 'lost'} ${faction}`}>
      {won && <div className="rays" aria-hidden="true" />}
      <div className="particles" aria-hidden="true">
        {pieces.map((style, i) => <i key={i} style={style} />)}
      </div>
      <div className="result-card" role="dialog" aria-modal="true" aria-label={title}>
        <div className="medal" aria-hidden="true">{won ? '🏆' : '💥'}</div>
        <p className="result-kicker">{won ? 'VICTORY' : 'DEFEAT'}</p>
        <h2>{title}</h2>
        <p>{won ? `${FACTION[opponentOf(faction)]}을 물리쳤습니다!` : `${FACTION[winner]}이 전쟁에서 이겼습니다.`}</p>
        {game.forfeit && <p>{won ? '상대가 게임을 떠났습니다.' : '20초 넘게 자리를 비워 패배했습니다.'}</p>}
        {game.report && <p className="score">{game.report.attackTotal} : {game.report.defenseTotal}</p>}
        <button autoFocus onClick={onEnd}>{endLabel}</button>
      </div>
    </div>
  );
}
