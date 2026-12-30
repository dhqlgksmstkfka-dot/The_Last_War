import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { MAP } from '../../supabase/functions/_shared/engine/map.ts';
import { requiredAttack } from '../../supabase/functions/_shared/engine/rules.ts';
import type { GameState, SoldierKind } from '../../supabase/functions/_shared/engine/types.ts';
import geometry from './mapGeometry.json';
import { FACTION, KIND, SOLDIER } from './text.ts';

/** 끄는 병력. from이 null이면 대기 병력 */
export interface Dragged { kind: SoldierKind; from: string | null }

export interface Drag {
  canDrag: (soldier: Dragged) => boolean;
  canDrop: (soldier: Dragged, to: string) => boolean;
  onDrop: (soldier: Dragged, to: string) => void;
}

const shapes: Record<string, { points: string; x: number; y: number }> = geometry.territories;
const [viewX, viewY, viewW, viewH] = geometry.viewBox.split(' ').map(Number);

/** 마우스와 손가락을 함께 다루는 끌어 놓기 */
export function useDrag({ canDrag, canDrop, onDrop }: Drag) {
  const [active, setActive] = useState<(Dragged & { x: number; y: number }) | null>(null);
  const origin = useRef({ x: 0, y: 0, moved: false });
  const latest = useRef({ canDrop, onDrop });
  latest.current = { canDrop, onDrop };

  const start = (soldier: Dragged) => (e: ReactPointerEvent) => {
    if (!canDrag(soldier) || e.button > 0) return;
    e.preventDefault();
    // 터치는 처음 누른 요소가 이후 이벤트를 붙잡으므로 풀어 준다
    (e.target as Element).releasePointerCapture?.(e.pointerId);
    origin.current = { x: e.clientX, y: e.clientY, moved: false };
    setActive({ ...soldier, x: e.clientX, y: e.clientY });
  };

  const dragging = active !== null;
  const kind = active?.kind;
  const from = active?.from ?? null;
  useEffect(() => {
    if (!dragging || !kind) return;
    const move = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - origin.current.x, e.clientY - origin.current.y) > 8) origin.current.moved = true;
      // 좁은 화면: 가장자리에 가까우면 맵을 옆으로 밀어 준다
      const scroller = document.querySelector('.map-scroll');
      if (scroller) {
        const box = scroller.getBoundingClientRect();
        if (e.clientX > box.right - 40) scroller.scrollLeft += 12;
        if (e.clientX < box.left + 40) scroller.scrollLeft -= 12;
      }
      setActive({ kind, from, x: e.clientX, y: e.clientY });
    };
    const up = (e: PointerEvent) => {
      const to = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-id]')?.getAttribute('data-id');
      if (to && to !== from) latest.current.onDrop({ kind, from }, to);
      setActive(null);
    };
    const cancel = () => setActive(null);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
  }, [dragging, kind, from]);

  return { active, start, moved: () => origin.current.moved };
}

export function Ghost({ drag }: { drag: ReturnType<typeof useDrag> }) {
  if (!drag.active) return null;
  return (
    <span className={`token ghost ${drag.active.kind}`} style={{ left: drag.active.x, top: drag.active.y }}>
      {drag.active.kind === 'attack' ? '공' : '방'}
    </span>
  );
}

interface Props {
  state: GameState;
  selected: string | null;
  /** 지금 점령·공격할 수 있는 대상 */
  targets: ReadonlySet<string>;
  onSelect: (id: string | null) => void;
  drag: ReturnType<typeof useDrag>;
  canDrag: Drag['canDrag'];
  canDrop: Drag['canDrop'];
  /** 선택한 영토 옆에 띄울 정보 */
  popover: ReactNode;
}

/** 휴대폰에서는 맵을 화면 너비에 맞춰 줄이므로, 글자와 병력 말을 상대적으로 크게 그린다 */
const PHONE = '(max-width: 600px)';
function usePhone() {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches);
  useEffect(() => {
    const query = window.matchMedia(PHONE);
    const change = () => setPhone(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  return phone;
}

export function MapView({ state, selected, targets, onSelect, drag, canDrag, canDrop, popover }: Props) {
  const phone = usePhone();
  // 영토 중심에서의 세로 위치
  const layout = phone ? { name: -52, label: -4, attack: 46, defense: 116, scale: 1.3 }
    : { name: -58, label: -24, attack: 18, defense: 72, scale: 1 };
  const dropOk = (id: string) => drag.active !== null && canDrop(drag.active, id);
  // SVG 안의 요소에는 CSS touch-action이 적용되지 않는다. 병력을 잡은 터치만 스크롤을 막는다.
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const node = svg.current;
    const hold = (e: TouchEvent) => {
      if ((e.target as Element).closest('.piece.movable')) e.preventDefault();
    };
    node?.addEventListener('touchstart', hold, { passive: false });
    return () => node?.removeEventListener('touchstart', hold);
  }, []);
  // 선택·대상 영토의 테두리가 가려지지 않도록 마지막에 그린다
  const rank = (id: string) => (id === selected ? 2 : targets.has(id) || dropOk(id) ? 1 : 0);
  const ids = Object.keys(MAP).sort((a, b) => rank(a) - rank(b));

  const tokens = (id: string, kind: SoldierKind, count: number, x: number, y: number) =>
    Array.from({ length: count }, (_, i) => {
      const movable = canDrag({ kind, from: id });
      return (
        <g key={`${kind}${i}`} className={`piece ${kind}${movable ? ' movable' : ''}`} data-kind={kind}
          transform={`translate(${x + (i - (count - 1) / 2) * 52 * layout.scale} ${y}) scale(${layout.scale})`}
          onPointerDown={drag.start({ kind, from: id })}
          // 터치 스크롤을 막으면 click이 생기지 않으므로, 가볍게 누른 것은 영토 선택으로 처리한다
          onPointerUp={(e) => { if (movable && e.pointerType === 'touch' && !drag.moved()) onSelect(id); }}>
          <circle className="hit" r="26" />
          {kind === 'attack' ? <circle r="23" /> : <rect x="-22" y="-22" width="44" height="44" rx="8" />}
          <text y="9">{kind === 'attack' ? '공' : '방'}</text>
        </g>
      );
    });

  // 정보 창은 영토의 바깥쪽 옆에 띄운다. 가운데 쪽의 인접 영토를 가리지 않는다.
  const at = selected ? shapes[selected] : null;
  const onLeft = at !== null && (at.x - viewX) / viewW <= 0.5;

  return (
    <div className="map-wrap">
      <div className="map-scroll">
      <div className="map-box">
        <svg ref={svg} className="map" viewBox={geometry.viewBox} role="group" aria-label="게임 맵"
          onClick={(e) => { if (e.target === e.currentTarget) onSelect(null); }}>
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
              dropOk(id) && 'droppable',
            ].filter(Boolean).join(' ');
            return (
              <g
                key={id}
                className={classes}
                role="button"
                tabIndex={0}
                data-id={id}
                aria-label={`${id} ${KIND[def.kind]} ${owner}`
                  + (t.owner ? ` ${SOLDIER.attack} ${t.attackSoldiers} ${SOLDIER.defense} ${t.defenseSoldiers}` : '')}
                onClick={() => onSelect(id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(id); }
                }}
              >
                <polygon points={points} />
                <text x={x} y={y + layout.name} className="name">{def.kind === 'high' ? `★ ${id}` : id}</text>
                <text x={x} y={y + layout.label}>{t.owner ? owner : `요구 ${requiredAttack(MAP, id)}`}</text>
                {tokens(id, 'attack', t.attackSoldiers, x, y + layout.attack)}
                {tokens(id, 'defense', t.defenseSoldiers, x, y + layout.defense)}
              </g>
            );
          })}
        </svg>
      </div>
      </div>
      {at && popover && (
        <div className={`popover ${onLeft ? 'left' : 'right'}`} style={{
          left: `${((at.x - viewX + (onLeft ? -90 : 90)) / viewW) * 100}%`,
          top: `${Math.min(70, Math.max(30, ((at.y - viewY) / viewH) * 100))}%`,
        }}>
          {popover}
        </div>
      )}
    </div>
  );
}
