import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { Faction } from '../../supabase/functions/_shared/engine/types.ts';
import { call, signIn, supabase } from '../net/client.ts';
import { useOnlineGame } from '../net/useOnlineGame.ts';
import { GameScreen } from './GameScreen.tsx';
import { errorText, FACTION } from './text.ts';

export function OnlineApp({ onPractice }: { onPractice: () => void }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [gameId, setGameId] = useState<string | null>(null);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  if (session === undefined) return <p className="hint">불러오는 중…</p>;
  if (!session) {
    return (
      <div className="home">
        <h1>세력전쟁</h1>
        <button className="primary" onClick={() => void signIn()}>Google 계정으로 로그인</button>
        <button onClick={onPractice}>한 화면에서 연습하기</button>
      </div>
    );
  }
  return gameId
    ? <Room gameId={gameId} userId={session.user.id} onLeave={() => setGameId(null)} />
    : <Lobby userId={session.user.id} onEnter={setGameId} onPractice={onPractice} />;
}

interface MyGame { id: string; status: string; invite_code: string }

function Lobby({ userId, onEnter, onPractice }: {
  userId: string; onEnter: (id: string) => void; onPractice: () => void;
}) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [games, setGames] = useState<MyGame[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    void supabase.from('profiles').select('display_name').eq('id', userId).single()
      .then(({ data }) => setName(data?.display_name ?? ''));
    // RLS 때문에 내가 참가한 게임만 보인다
    void supabase.from('games').select('id, status, invite_code').neq('status', 'finished')
      .order('updated_at', { ascending: false }).limit(10)
      .then(({ data }) => setGames(data ?? []));
  }, [userId]);

  const enter = async (body: object) => {
    setBusy(true);
    setMessage('');
    try {
      onEnter((await call<{ gameId: string }>('lobby', body)).gameId);
    } catch (e) {
      setMessage(errorText((e as Error).message));
    } finally {
      setBusy(false);
    }
  };

  const saveName = async () => {
    const { error } = await supabase.from('profiles').update({ display_name: name.trim() }).eq('id', userId);
    setMessage(error ? '이름은 1~20자여야 합니다' : '저장했습니다');
  };

  return (
    <div className="home">
      <h1>세력전쟁</h1>
      <section className="card">
        <h3>표시 이름 <small>상대에게 보입니다</small></h3>
        <div className="row">
          <input aria-label="표시 이름" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
          <button onClick={() => void saveName()}>저장</button>
        </div>
      </section>
      <section className="card">
        <h3>새 게임</h3>
        <div className="row">
          {(['allies', 'axis'] as Faction[]).map((f) => (
            <button key={f} disabled={busy} onClick={() => void enter({ op: 'create', faction: f })}>
              {FACTION[f]}으로 만들기
            </button>
          ))}
        </div>
      </section>
      <section className="card">
        <h3>참가하기</h3>
        <form className="row" onSubmit={(e) => { e.preventDefault(); void enter({ op: 'join', code }); }}>
          <input aria-label="초대 코드" placeholder="초대 코드" value={code} maxLength={16}
            onChange={(e) => setCode(e.target.value)} />
          <button disabled={busy || !code.trim()}>참가</button>
        </form>
      </section>
      {games.length > 0 && (
        <section className="card">
          <h3>진행 중인 게임</h3>
          {games.map((g) => (
            <button key={g.id} onClick={() => onEnter(g.id)}>
              {g.invite_code} · {g.status === 'waiting' ? '상대 대기 중' : '진행 중'}
            </button>
          ))}
        </section>
      )}
      {message && <p role="status" className="warn">{message}</p>}
      <button onClick={onPractice}>한 화면에서 연습하기</button>
      <button onClick={() => void supabase.auth.signOut()}>로그아웃</button>
    </div>
  );
}

function Room({ gameId, userId, onLeave }: { gameId: string; userId: string; onLeave: () => void }) {
  const { game, snapshot, inviteCode, names, error } = useOnlineGame(gameId, userId);

  if (snapshot?.status === 'waiting') {
    return (
      <div className="home">
        <h1>상대를 기다리는 중</h1>
        <section className="card">
          <p>이 초대 코드를 상대에게 알려 주세요.</p>
          <p className="code">{inviteCode}</p>
          <button onClick={() => void call('lobby', { op: 'cancel', gameId }).then(onLeave, onLeave)}>
            게임 취소
          </button>
        </section>
        <button onClick={onLeave}>로비로</button>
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
  return (
    <>
      <p className="hint">
        나: <b>{FACTION[game.me]}</b> {names[game.me]} · 상대: {names[opponent]}{' '}
        <button onClick={onLeave}>로비로</button>
        {error && <span role="alert" className="warn"> {error}</span>}
      </p>
      <GameScreen game={game} endLabel="로비로" onEnd={onLeave}
        notice={game.state.turn !== game.me && <small>(상대를 기다리는 중)</small>} />
    </>
  );
}
