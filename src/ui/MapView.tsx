import { MAP } from '../../supabase/functions/_shared/engine/map.ts';
import { requiredAttack } from '../../supabase/functions/_shared/engine/rules.ts';
import type { GameState } from '../../supabase/functions/_shared/engine/types.ts';
import geometry from './mapGeometry.json';
import { FACTION, KIND } from './text.ts';

interface Props {
  state: GameState;
  selected: string | null;
  /** 지금 고를 수 있는 대상 */
  targets: ReadonlySet<string>;
  onSelect: (id: string) => void;
}

const shapes: Record<string, { points: string; x: number; y: number }> = geometry.territories;

export function MapView({ state, selected, targets, onSelect }: Props) {
  // 선택·대상 영토의 테두리가 가려지지 않도록 마지막에 그린다
  const rank = (id: string) => (id === selected ? 2 : targets.has(id) ? 1 : 0);
  const ids = Object.keys(MAP).sort((a, b) => rank(a) - rank(b));
  return (
    <svg className="map" viewBox={geometry.viewBox} role="group" aria-label="게임 맵">
      {ids.map((id) => {
        const def = MAP[id];
        const t = state.territories[id];
        const { points, x, y } = shapes[id];
        const owner = t.owner ? FACTION[t.owner] : '중립';
        const classes = [
          'territory',
          t.owner ?? `neutral-${def.kind}`,
          id === selected && 'selected',
          targets.has(id) && 'target',
        ].filter(Boolean).join(' ');
        return (
          <g
            key={id}
            className={classes}
            role="button"
            tabIndex={0}
            data-id={id}
            aria-label={`${id} ${KIND[def.kind]} ${owner}`}
            onClick={() => onSelect(id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(id); }
            }}
          >
            <polygon points={points} />
            <text x={x} y={y - 24} className="name">{def.kind === 'high' ? `★ ${id}` : id}</text>
            <text x={x} y={y + 10}>{owner}</text>
            <text x={x} y={y + 44}>
              {t.owner ? `공${t.attackSoldiers} · 방${t.defenseSoldiers}` : `요구 ${requiredAttack(MAP, id)}`}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
