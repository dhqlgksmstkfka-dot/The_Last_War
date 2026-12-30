// 서버의 판정 로직. Supabase에 직접 의존하지 않아 테스트할 수 있다.
import { checkSignup, toEmail, USERNAME } from './account.ts';
import { CONFIG } from './engine/config.ts';
import { MAP } from './engine/map.ts';
import { applyAction } from './engine/rules.ts';
import { createInitialState } from './engine/state.ts';
import type { BattleResult, Faction, GameAction, GameState } from './engine/types.ts';

export interface User {
  id: string;
  app_metadata?: Record<string, unknown>;
}

export type Snapshot = GameState & {
  version: number;
  /** 상대가 떠나서 끝난 게임 */
  forfeit?: boolean;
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
  /** 아이디가 없으면 null */
  findPlayer(username: string): Promise<string | null>;
  /** 상대 한 명에게 보내는 대기 게임을 만든다 */
  create(args: {
    userId: string; invitedId: string; faction: Faction; inviteCode: string; rulesVersion: string;
    players: GameState['players']; territories: string[];
  }): Promise<string>;
  /** 신청이 사라졌거나 신청한 사람이 자리에 없으면 null */
  accept(userId: string, gameId: string, hostFaction: Faction, players: GameState['players']): Promise<string | null>;
  /** 나에게 온 신청을 거절한다 */
  decline(userId: string, gameId: string): Promise<void>;
  /** 내가 만든, 상대를 기다리는 게임만 지운다 */
  cancel(userId: string, gameId: string): Promise<void>;
}

export interface Reply { status: number; body: Record<string, unknown> }

const reply = (status: number, body: Record<string, unknown>): Reply => ({ status, body });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// 헷갈리는 글자(0 O 1 I)를 뺀 32자
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** 가입 함수가 만든 계정만 인정한다. app_metadata는 사용자가 바꿀 수 없다. */
export const isPlayer = (user: User) => user.app_metadata?.account === 'username';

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
  const { op, username, gameId } = (body ?? {}) as Record<string, unknown>;
  const { players } = createInitialState(MAP);

  if (op === 'invite' && typeof username === 'string') {
    const name = username.trim().toLowerCase();
    const invitedId = USERNAME.test(name) ? await db.findPlayer(name) : null;
    if (!invitedId) return reply(404, { error: 'NO_SUCH_PLAYER' });
    if (invitedId === user.id) return reply(422, { error: 'INVITE_SELF' });
    const inviteCode = Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => ALPHABET[n % 32]).join('');
    const id = await db.create({
      // 진영은 수락할 때 다시 정하므로 여기서는 자리만 만든다
      userId: user.id, invitedId, faction: 'allies', inviteCode, rulesVersion: CONFIG.rulesVersion,
      players, territories: Object.keys(MAP),
    });
    return reply(200, { gameId: id });
  }
  if (typeof gameId !== 'string' || !UUID.test(gameId)) return reply(400, { error: 'BAD_REQUEST' });
  if (op === 'accept') {
    // 진영은 요청과 상관없이 서버가 무작위로 정한다
    const hostFaction = crypto.getRandomValues(new Uint8Array(1))[0] < 128 ? 'allies' : 'axis';
    const id = await db.accept(user.id, gameId, hostFaction, players);
    return id ? reply(200, { gameId: id }) : reply(404, { error: 'INVITE_GONE' });
  }
  if (op === 'decline' || op === 'cancel') {
    await db[op](user.id, gameId);
    return reply(200, { ok: true });
  }
  return reply(400, { error: 'BAD_REQUEST' });
}

export interface Accounts {
  /** 가입 시도를 기록하고, 제한을 넘었으면 false */
  allowSignup(clientIp: string): Promise<boolean>;
  /** 아이디가 이미 있으면 null */
  createUser(email: string, password: string): Promise<string | null>;
  /** 닉네임이 이미 있으면 false */
  setNickname(userId: string, nickname: string): Promise<boolean>;
  deleteUser(userId: string): Promise<void>;
}

export async function handleSignup(accounts: Accounts, clientIp: string, body: unknown): Promise<Reply> {
  const input = (body ?? {}) as { username: unknown; password: unknown; nickname: unknown };
  const invalid = checkSignup(input);
  if (invalid) return reply(422, { error: invalid });
  if (!(await accounts.allowSignup(clientIp))) return reply(429, { error: 'TOO_MANY_SIGNUPS' });

  const { username, password, nickname } = input as Record<string, string>;
  const userId = await accounts.createUser(toEmail(username), password);
  if (!userId) return reply(409, { error: 'USERNAME_TAKEN' });
  // 닉네임을 저장하지 못하면 반쪽짜리 계정을 남기지 않는다
  let saved = false;
  try {
    saved = await accounts.setNickname(userId, nickname);
  } finally {
    if (!saved) await accounts.deleteUser(userId);
  }
  return saved ? reply(200, { ok: true }) : reply(409, { error: 'NICKNAME_TAKEN' });
}
