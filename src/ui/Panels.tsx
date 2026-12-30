import { CONFIG } from '../../supabase/functions/_shared/engine/config.ts';
import type { GameAction, SoldierKind } from '../../supabase/functions/_shared/engine/types.ts';
import { ActionButton, Stepper, useClamped } from './controls.tsx';
import { SOLDIER } from './text.ts';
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
