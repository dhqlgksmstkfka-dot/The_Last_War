// 서버의 판정 로직. Supabase에 직접 의존하지 않아 테스트할 수 있다.
import { CONFIG } from './engine/config.ts';
import { MAP } from './engine/map.ts';
import { applyAction } from './engine/rules.ts';
import { createInitialState } from './engine/state.ts';
import type { BattleResult, Faction, GameAction, GameState } from './engine/types.ts';

export interface User {
  id: string;
  app_metadata?: { providers?: string[] };
}

export type Snapshot = GameState & {
  version: number;
  players: Record<Faction, GameState['players'][Faction] & { userId: string }>;
};

export interface BattleReport extends BattleResult {
  attacker: Faction;
  source: string;
  target: string;
  attackerChips: number;
  defenderChips: number;
}

export interface Db {
  snapshot(gameId: string): Promise<Snapshot | null>;
  /** 버전이 달라 저장하지 못하면 false */
  commit(args: {
    gameId: string; version: number; userId: string; type: string;
    payload: { action: GameAction; battle?: BattleReport }; state: GameState;
  }): Promise<boolean>;
  create(args: {
    userId: string; faction: Faction; inviteCode: string; rulesVersion: string;
    players: GameState['players']; territories: string[];
  }): Promise<string>;
  /** 참가할 수 없으면 null */
  join(userId: string, inviteCode: string, players: GameState['players']): Promise<string | null>;
  /** 내가 만든, 상대를 기다리는 게임만 지운다 */
  cancel(userId: string, gameId: string): Promise<void>;
}

export interface Reply { status: number; body: Record<string, unknown> }

const reply = (status: number, body: Record<string, unknown>): Reply => ({ status, body });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// 헷갈리는 글자(0 O 1 I)를 뺀 32자
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const isGoogleUser = (user: User) => user.app_metadata?.providers?.includes('google') === true;

export async function handleAction(db: Db, user: User, body: unknown): Promise<Reply> {
  const { gameId, version, action } = (body ?? {}) as { gameId?: unknown; version?: unknown; action?: GameAction };
  if (typeof gameId !== 'string' || !UUID.test(gameId) || !Number.isInteger(version) || !action) {
    return reply(400, { error: 'BAD_REQUEST' });
  }
  const snapshot = await db.snapshot(gameId);
  // 진영은 요청이 아니라 로그인한 사용자로 정한다
  const faction = (['allies', 'axis'] as const).find((f) => snapshot?.players?.[f]?.userId === user.id);
  if (!snapshot || !faction) return reply(404, { error: 'NOT_FOUND' });
  if (snapshot.version !== version) return reply(409, { error: 'VERSION_CONFLICT' });
  // 상대가 아직 없으면 players가 한쪽뿐이다
  if (snapshot.status === 'waiting') return reply(422, { error: 'GAME_NOT_ACTIVE' });

  const result = applyAction(snapshot, MAP, faction, action);
  if (!result.ok) return reply(422, { error: result.error });

  const pending = snapshot.pendingBattle;
  const battle = action.type === 'defend' && pending && result.battle
    ? {
        ...result.battle,
        attacker: pending.attacker,
        source: pending.source,
        target: pending.target,
        attackerChips: pending.attackerChips,
        defenderChips: action.chips,
      }
    : undefined;
  const saved = await db.commit({
    gameId, version: snapshot.version, userId: user.id, type: action.type,
    payload: { action, battle }, state: result.state,
  });
  return saved ? reply(200, { ok: true }) : reply(409, { error: 'VERSION_CONFLICT' });
}

export async function handleLobby(db: Db, user: User, body: unknown): Promise<Reply> {
  const { op, faction, code, gameId } = (body ?? {}) as Record<string, unknown>;
  const { players } = createInitialState(MAP);

  if (op === 'create' && (faction === 'allies' || faction === 'axis')) {
    const inviteCode = Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => ALPHABET[n % 32]).join('');
    const id = await db.create({
      userId: user.id, faction, inviteCode, rulesVersion: CONFIG.rulesVersion,
      players, territories: Object.keys(MAP),
    });
    return reply(200, { gameId: id });
  }
  if (op === 'join' && typeof code === 'string' && code.length <= 16) {
    const id = await db.join(user.id, code.trim().toUpperCase(), players);
    return id ? reply(200, { gameId: id }) : reply(404, { error: 'GAME_NOT_JOINABLE' });
  }
  if (op === 'cancel' && typeof gameId === 'string' && UUID.test(gameId)) {
    await db.cancel(user.id, gameId);
    return reply(200, { ok: true });
  }
  return reply(400, { error: 'BAD_REQUEST' });
}
