import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { Faction } from '../../supabase/functions/_shared/engine/types.ts';
import { call, supabase } from '../net/client.ts';
import { AuthForm } from './AuthForm.tsx';
import { useOnlineGame } from '../net/useOnlineGame.ts';
import { GameScreen } from './GameScreen.tsx';
import { errorText, FACTION } from './text.ts';

/** 상대가 이 시간 넘게 자리를 비우면 남은 사람이 이긴다. 실제 판정은 서버(heartbeat)가 한다. */
const GRACE_SECONDS = 20;
/** 새로고침하거나 창을 다시 열어도 하던 게임으로 바로 돌아간다 */
const gameKey = (userId: string) => `tlw-game:${userId}`;

export function OnlineApp({ onPractice }: { onPractice: () => void }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const userId = session?.user.id;
  const [gameId, setGameId] = useState<string | null>(null);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    setGameId(userId ? localStorage.getItem(gameKey(userId)) : null);
  }, [userId]);

  const open = useCallback((id: string | null) => {
    if (userId) {
      if (id) localStorage.setItem(gameKey(userId), id);
      else localStorage.removeItem(gameKey(userId));
    }
    setGameId(id);
  }, [userId]);

  if (session === undefined) return <p className="hint">불러오는 중…</p>;
  if (!session) {
    return (
      <AuthForm onPractice={onPractice} />
    );
  }
  return gameId
    ? <Room gameId={gameId} userId={session.user.id} onLeave={() => open(null)} />
    : <Lobby userId={session.user.id} onEnter={open} onPractice={onPractice} />;
}

interface Invite { game_id: string; nickname: string; username: string; my_faction: Faction }
interface MyGame { id: string; game_players: { user_id: string; profiles: { display_name: string } | null }[] }

function Lobby({ userId, onEnter, onPractice }: {
  userId: string; onEnter: (id: string) => void; onPractice: () => void;
}) {
  const [name, setName] = useState('');
  const [myId, setMyId] = useState('');
  const [opponent, setOpponent] = useState('');
  const [invites, setInvites] = useState<Invite[]>([]);
  const [games, setGames] = useState<MyGame[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    const [mine, ongoing] = await Promise.all([
      supabase.rpc('my_invites'),
      // RLS 때문에 내가 참가한 게임만 보인다
      supabase.from('games').select('id, game_players(user_id, profiles(display_name))')
        .in('status', ['playing', 'battle']).order('updated_at', { ascending: false }).limit(10),
    ]);
    if (mine.data) setInvites(mine.data as Invite[]);
    if (ongoing.data) setGames(ongoing.data as unknown as MyGame[]);
  }, []);

  useEffect(() => {
    void supabase.from('profiles').select('display_name').eq('id', userId).single()
      .then(({ data }) => setName(data?.display_name ?? ''));
    void supabase.auth.getSession().then(({ data }) => setMyId(data.session?.user.email?.split('@')[0] ?? ''));
    void load();
    const timer = setInterval(() => void load(), 3000);
    return () => clearInterval(timer);
  }, [userId, load]);

  const run = async (body: object, done: (gameId: string) => void) => {
    setBusy(true);
    setMessage('');
    try {
      done((await call<{ gameId: string }>('lobby', body)).gameId);
    } catch (e) {
      setMessage(errorText((e as Error).message));
      void load();
    } finally {
      setBusy(false);
    }
  };

  const saveName = async () => {
    const { error } = await supabase.from('profiles').update({ display_name: name.trim() }).eq('id', userId);
    setMessage(!error ? '저장했습니다'
      : error.code === '23505' ? errorText('NICKNAME_TAKEN') : errorText('BAD_NICKNAME'));
  };

  return (
    <div className="home">
      <h1>The Last War</h1>
      <p>내 아이디: <b>{myId}</b></p>
      {invites.map((i) => (
        <section className="card invite" key={i.game_id}>
          <h3>{i.nickname} ({i.username}) 님의 대전 신청</h3>
          <p>나는 {FACTION[i.my_faction]}입니다.</p>
          <div className="row">
            <button className="primary" disabled={busy}
              onClick={() => void run({ op: 'accept', gameId: i.game_id }, onEnter)}>수락</button>
            <button disabled={busy}
              onClick={() => void run({ op: 'decline', gameId: i.game_id }, () => void load())}>거절</button>
          </div>
        </section>
      ))}
      <section className="card">
        <h3>대전 신청</h3>
        <form onSubmit={(e) => e.preventDefault()}>
          <input aria-label="상대 아이디" placeholder="상대 아이디" value={opponent} maxLength={20}
            autoCapitalize="none" autoCorrect="off" onChange={(e) => setOpponent(e.target.value)} />
          <div className="row">
            {(['allies', 'axis'] as Faction[]).map((f) => (
              <button key={f} disabled={busy || !opponent.trim()}
                onClick={() => void run({ op: 'invite', faction: f, username: opponent }, onEnter)}>
                {FACTION[f]}으로 신청
              </button>
            ))}
          </div>
        </form>
      </section>
      {games.length > 0 && (
        <section className="card">
          <h3>진행 중인 게임</h3>
          {games.map((g) => (
            <button key={g.id} onClick={() => onEnter(g.id)}>
              {g.game_players.find((p) => p.user_id !== userId)?.profiles?.display_name ?? '상대'} 님과의 게임
            </button>
          ))}
        </section>
      )}
      {message && <p role="status" className="warn">{message}</p>}
      <section className="card">
        <h3>닉네임 <small>상대에게 보입니다</small></h3>
        <div className="row">
          <input aria-label="닉네임" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
          <button onClick={() => void saveName()}>저장</button>
        </div>
      </section>
      <button onClick={onPractice}>한 화면에서 연습하기</button>
      <button onClick={() => void supabase.auth.signOut()}>로그아웃</button>
    </div>
  );
}

function Room({ gameId, userId, onLeave }: { gameId: string; userId: string; onLeave: () => void }) {
  const { game, snapshot, presence, offline, names, error } = useOnlineGame(gameId, userId);
  const [leaving, setLeaving] = useState(false);

  if (presence?.status === 'gone') {
    return (
      <div className="home">
        <p>상대가 신청을 거절했거나 게임이 없어졌습니다.</p>
        <button onClick={onLeave}>로비로</button>
      </div>
    );
  }
  if (snapshot?.status === 'waiting') {
    return (
      <div className="home">
        <h1>상대의 수락을 기다리는 중</h1>
        <section className="card">
          <p>상대가 로비에서 수락하면 바로 시작합니다. 이 화면을 켜 두세요.</p>
          <button onClick={() => void call('lobby', { op: 'cancel', gameId }).then(onLeave, onLeave)}>
            신청 취소
          </button>
        </section>
      </div>
    );
  }
  if (!game) {
    return (
      <div className="home">
        <p>{error ?? '불러오는 중…'}</p>
        <button onClick={onLeave}>로비로</button>
      </div>
    );
  }

  const opponent = game.me === 'allies' ? 'axis' : 'allies';
  const playing = !game.state.winner;
  const away = presence?.away ?? 0;
  return (
    <>
      <p className="hint">
        나: <b>{FACTION[game.me]}</b> {names[game.me]} · 상대: {names[opponent]}{' '}
        <button onClick={() => (playing ? setLeaving(true) : onLeave())}>나가기</button>
        {error && <span role="alert" className="warn"> {error}</span>}
      </p>
      {playing && offline && (
        <p role="alert" className="away">연결이 끊겼습니다. {GRACE_SECONDS}초 안에 돌아오지 못하면 패배합니다.</p>
      )}
      {playing && !offline && away >= 7 && (
        <p role="status" className="away">
          상대가 자리를 비웠습니다. 돌아오지 않으면 약 {Math.max(0, GRACE_SECONDS - away)}초 뒤 승리합니다.
        </p>
      )}
      {playing && leaving && (
        <p role="alertdialog" className="away">
          나가면 {GRACE_SECONDS}초 뒤 패배합니다. 나갈까요?{' '}
          <button onClick={onLeave}>나가기 확인</button>{' '}
          <button onClick={() => setLeaving(false)}>계속하기</button>
        </p>
      )}
      <GameScreen game={game} endLabel="로비로" onEnd={onLeave}
        notice={game.state.turn !== game.me && <small>(상대를 기다리는 중)</small>} />
    </>
  );
}
