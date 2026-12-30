import { describe, expect, it } from 'vitest';
import { type Db, handleAction, handleLobby, handleSignup, isPlayer, type Accounts, type Snapshot } from '../supabase/functions/_shared/handlers.ts';
import { MAP } from '../supabase/functions/_shared/engine/map.ts';
import { createInitialState } from '../supabase/functions/_shared/engine/state.ts';

const gameId = '11111111-1111-1111-1111-111111111111';
const allies = { id: 'user-a' };
const axis = { id: 'user-b' };

function fakeDb() {
  const state = createInitialState(MAP);
  const snapshot = {
    ...state,
    version: 1,
    players: {
      allies: { ...state.players.allies, userId: allies.id },
      axis: { ...state.players.axis, userId: axis.id },
    },
  } as Snapshot;
  const commits: Parameters<Db['commit']>[0][] = [];
  const db: Db = {
    snapshot: async () => snapshot,
    commit: async (c) => { commits.push(c); return true; },
    findPlayer: async (name) => ({ player_a: allies.id, player_b: axis.id })[name] ?? null,
    create: async () => gameId,
    accept: async () => null,
    decline: async () => {},
    cancel: async () => {},
  };
  return { db, snapshot, commits };
}

const start = { gameId, version: 1, action: { type: 'chooseStart', territory: 'S1' } };

describe('game-action', () => {
  it('내 차례의 올바른 행동만 저장한다', async () => {
    const { db, commits } = fakeDb();
    expect((await handleAction(db, allies, start)).status).toBe(200);
    expect(commits).toHaveLength(1);
    expect(commits[0].state.territories.S1.owner).toBe('allies');
  });

  it('참가자가 아니면 거절한다', async () => {
    const { db, commits } = fakeDb();
    expect((await handleAction(db, { id: 'someone' }, start)).status).toBe(404);
    expect(commits).toHaveLength(0);
  });

  it('상대 차례를 가로챌 수 없다 (요청에 진영을 넣어도 무시)', async () => {
    const { db, commits } = fakeDb();
    const r = await handleAction(db, axis, { ...start, faction: 'allies' });
    expect(r).toEqual({ status: 422, body: { error: 'NOT_YOUR_TURN' } });
    expect(commits).toHaveLength(0);
  });

  it('오래된 버전과 형식이 틀린 요청을 거절한다', async () => {
    const { db } = fakeDb();
    expect((await handleAction(db, allies, { ...start, version: 0 })).status).toBe(409);
    expect((await handleAction(db, allies, null)).status).toBe(400);
    expect((await handleAction(db, allies, { ...start, gameId: 'x' })).status).toBe(400);
  });

  it('전투 결과를 기록에 남긴다', async () => {
    const { db, snapshot, commits } = fakeDb();
    snapshot.players.allies.startTerritory = 'S1';
    snapshot.players.axis.startTerritory = 'S3';
    snapshot.territories.B1.owner = 'allies';
    snapshot.territories.H1.owner = 'axis';
    snapshot.status = 'battle';
    snapshot.pendingBattle = { attacker: 'allies', source: 'B1', target: 'H1', attackerChips: 2 };
    await handleAction(db, axis, { gameId, version: 1, action: { type: 'defend', chips: 1 } });
    expect(commits[0].payload.battle).toMatchObject({ attackTotal: 2, defenseTotal: 1, attackerChips: 2, defenderChips: 1 });
  });
});

describe('lobby', () => {
  it('아이디로 신청한다. 없는 아이디와 자기 자신은 거절', async () => {
    const { db } = fakeDb();
    const invite = (username: string) => handleLobby(db, allies, { op: 'invite', username });
    expect((await invite(' Player_B ')).body).toEqual({ gameId });
    expect((await invite('nobody')).body.error).toBe('NO_SUCH_PLAYER');
    expect((await invite('player_a')).body.error).toBe('INVITE_SELF');
  });

  it('진영은 수락할 때 무작위로 정하고, 요청에 담긴 값은 무시한다', async () => {
    const { db } = fakeDb();
    const seen = new Set<string>();
    db.accept = async (_u, id, hostFaction) => { seen.add(hostFaction); return id; };
    for (let i = 0; i < 200; i++) await handleLobby(db, axis, { op: 'accept', gameId, faction: 'axis' });
    expect([...seen].sort()).toEqual(['allies', 'axis']);
  });

  it('사라진 신청은 수락할 수 없고, 초대 코드 참가는 없다', async () => {
    const { db } = fakeDb();
    expect((await handleLobby(db, axis, { op: 'accept', gameId })).body.error).toBe('INVITE_GONE');
    expect((await handleLobby(db, axis, { op: 'join', code: 'ABCD' })).status).toBe(400);
  });

  it('가입 함수가 만든 계정만 허용한다', () => {
    expect(isPlayer({ id: '1', app_metadata: { account: 'username' } })).toBe(true);
    expect(isPlayer({ id: '1', app_metadata: {} })).toBe(false);
    expect(isPlayer({ id: '1' })).toBe(false);
  });
});

describe('signup', () => {
  const good = { username: 'tester_1', password: 'river-Moon-42!', nickname: '가람' };
  function fake(over: Partial<Accounts> = {}) {
    const deleted: string[] = [];
    const accounts: Accounts = {
      allowSignup: async () => true,
      createUser: async () => 'u1',
      setNickname: async () => true,
      deleteUser: async (id) => { deleted.push(id); },
      ...over,
    };
    return { accounts, deleted };
  }
  const run = (accounts: Accounts, body: object) => handleSignup(accounts, '1.2.3.4', body);

  it('형식이 맞으면 가입한다', async () => {
    expect((await run(fake().accounts, good)).status).toBe(200);
  });

  it('잘못된 아이디, 약한 비밀번호, 닉네임을 거절한다', async () => {
    const error = async (over: object) => (await run(fake().accounts, { ...good, ...over })).body.error;
    expect(await error({ username: 'AB' })).toBe('BAD_USERNAME');
    expect(await error({ username: 'a@b.com' })).toBe('BAD_USERNAME');
    expect(await error({ password: 'short1!' })).toBe('BAD_PASSWORD');
    expect(await error({ password: '가'.repeat(25) })).toBe('BAD_PASSWORD'); // 75바이트
    expect(await error({ password: 'xx-tester_1-xx' })).toBe('WEAK_PASSWORD');
    expect(await error({ password: 'aaaaaaaaaaaa' })).toBe('WEAK_PASSWORD');
    expect(await error({ nickname: ' 가람' })).toBe('BAD_NICKNAME');
    expect(await error({ nickname: '가\u200b람' })).toBe('BAD_NICKNAME');
  });

  it('닉네임이 겹치면 계정을 남기지 않는다', async () => {
    const { accounts, deleted } = fake({ setNickname: async () => false });
    expect((await run(accounts, good)).body.error).toBe('NICKNAME_TAKEN');
    expect(deleted).toEqual(['u1']);
  });

  it('아이디 중복과 가입 제한', async () => {
    expect((await run(fake({ createUser: async () => null }).accounts, good)).body.error).toBe('USERNAME_TAKEN');
    expect((await run(fake({ allowSignup: async () => false }).accounts, good)).status).toBe(429);
  });
});
