import { createClient, FunctionRegion, FunctionsHttpError } from '@supabase/supabase-js';
import { toEmail } from '../../supabase/functions/_shared/account.ts';
import { SUPABASE_KEY, SUPABASE_URL } from './config.ts';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

export async function signIn(username: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email: toEmail(username), password });
  if (!error) return;
  // 아이디와 비밀번호 중 무엇이 틀렸는지는 알려 주지 않는다
  throw new Error(error.status === 429 ? 'TOO_MANY_LOGINS' : error.status === 400 ? 'BAD_LOGIN' : 'NETWORK');
}

/** Edge Function 호출. 실패하면 서버가 보낸 오류 코드를 던진다. */
export async function call<T = unknown>(name: 'lobby' | 'game-action' | 'signup', body: object): Promise<T> {
  // 함수가 DB를 여러 번 부르므로, 사용자 근처가 아니라 DB가 있는 지역(파리)에서 실행한다
  const { data, error } = await supabase.functions.invoke(name, { body, region: FunctionRegion.EuWest3 });
  if (!error) return data as T;
  let code = 'NETWORK';
  if (error instanceof FunctionsHttpError) {
    code = (await error.context.json().catch(() => null))?.error ?? 'SERVER_ERROR';
  }
  throw new Error(code);
}
