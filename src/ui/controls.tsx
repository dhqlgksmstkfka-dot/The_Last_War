import { useState, type ReactNode } from 'react';
import type { GameAction } from '../../supabase/functions/_shared/engine/types.ts';
import { ERROR } from './text.ts';
import type { Game } from './game.ts';

/** 규칙 모듈이 거절하면 비활성화하고 이유를 함께 보여 준다 */
export function ActionButton({ game, action, children, onDone }: {
  game: Game; action: GameAction; children: ReactNode; onDone?: () => void;
}) {
  const result = game.check(action);
  return (
    <span className="action">
      <button disabled={!result.ok || game.busy}
        onClick={async () => { if (await game.dispatch(action)) onDone?.(); }}>
        {children}
      </button>
      {!result.ok && <small className="why">{ERROR[result.error]}</small>}
    </span>
  );
}

export function Stepper({ value, min, max, onChange, label }: {
  value: number; min: number; max: number; onChange: (v: number) => void; label: string;
}) {
  return (
    <span className="stepper" role="group" aria-label={label}>
      <button aria-label={`${label} 줄이기`} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
      <output>{value}</output>
      <button aria-label={`${label} 늘리기`} disabled={value >= max} onClick={() => onChange(value + 1)}>＋</button>
    </span>
  );
}

/** 범위가 바뀌어도 값이 벗어나지 않는 숫자 상태 */
export function useClamped(initial: number, min: number, max: number) {
  const [value, setValue] = useState(initial);
  return [Math.min(Math.max(value, min), Math.max(min, max)), setValue] as const;
}

export function Modal({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="overlay">
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}
