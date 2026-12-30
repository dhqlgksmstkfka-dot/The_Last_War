import { describe, expect, it } from 'vitest';
import { type Db, handleAction, handleLobby, isGoogleUser, type Snapshot } from '../supabase/functions/_shared/handlers.ts';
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
    create: async () => gameId,
    join: async () => null,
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
  it('진영을 골라 만들고, 없는 코드는 거절한다', async () => {
    const { db } = fakeDb();
    expect((await handleLobby(db, allies, { op: 'create', faction: 'axis' })).body).toEqual({ gameId });
    expect((await handleLobby(db, allies, { op: 'create', faction: 'x' })).status).toBe(400);
    expect((await handleLobby(db, allies, { op: 'join', code: 'NOPE' })).status).toBe(404);
  });

  it('Google 계정만 허용한다', () => {
    expect(isGoogleUser({ id: '1', app_metadata: { providers: ['google'] } })).toBe(true);
    expect(isGoogleUser({ id: '1', app_metadata: { providers: ['email'] } })).toBe(false);
    expect(isGoogleUser({ id: '1' })).toBe(false);
  });
});
