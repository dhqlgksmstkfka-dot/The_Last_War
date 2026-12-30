import { useState, type FormEvent } from 'react';
import { ACCOUNT, checkSignup } from '../../supabase/functions/_shared/account.ts';
import { call, signIn } from '../net/client.ts';
import { errorText } from './text.ts';

export function AuthForm({ onPractice }: { onPractice: () => void }) {
  const [joining, setJoining] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [nickname, setNickname] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const id = username.trim().toLowerCase();
    if (joining) {
      // 서버에서 다시 검사한다. 여기서는 빠른 안내용이다.
      const invalid = checkSignup({ username: id, password, nickname: nickname.trim() });
      if (invalid) return setMessage(errorText(invalid));
      if (password !== again) return setMessage('비밀번호 확인이 다릅니다');
    }
    setBusy(true);
    setMessage('');
    try {
      if (joining) await call('signup', { username: id, password, nickname: nickname.trim() });
      await signIn(id, password);
    } catch (error) {
      setMessage(errorText((error as Error).message));
      setBusy(false);
    }
  };

  return (
    <div className="home">
      <img className="logo" src="./logo.svg" alt="" />
      <h1>The Last War</h1>
      <form className="card auth" onSubmit={(e) => void submit(e)}>
        <h3>{joining ? '회원가입' : '로그인'}</h3>
        <label>아이디
          <input value={username} onChange={(e) => setUsername(e.target.value)} required
            autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={ACCOUNT.username.max} />
        </label>
        <label>비밀번호
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required
            autoComplete={joining ? 'new-password' : 'current-password'} />
        </label>
        {joining && (
          <>
            <label>비밀번호 확인
              <input type="password" value={again} onChange={(e) => setAgain(e.target.value)} required
                autoComplete="new-password" />
            </label>
            <label>닉네임
              <input value={nickname} onChange={(e) => setNickname(e.target.value)} required
                maxLength={ACCOUNT.nickname.max} />
            </label>
            <p className="note">
              아이디는 영문 소문자·숫자·_ 4~20자, 비밀번호는 {ACCOUNT.password.min}자 이상입니다.
              <br />비밀번호를 잊으면 되찾을 수 없습니다.
            </p>
          </>
        )}
        <button className="primary" disabled={busy}>{joining ? '가입하기' : '로그인'}</button>
        {message && <p role="alert" className="warn">{message}</p>}
      </form>
      <button onClick={() => { setJoining(!joining); setMessage(''); setPassword(''); setAgain(''); }}>
        {joining ? '이미 계정이 있습니다' : '회원가입'}
      </button>
      <button onClick={onPractice}>한 화면에서 연습하기</button>
    </div>
  );
}
