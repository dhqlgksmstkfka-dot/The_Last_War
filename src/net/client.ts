import { createClient, FunctionsHttpError } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL } from './config.ts';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: 'pkce' } });

export const signIn = () =>
  supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin + window.location.pathname },
  });

/** Edge Function 호출. 실패하면 서버가 보낸 오류 코드를 던진다. */
export async function call<T = unknown>(name: 'lobby' | 'game-action', body: object): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (!error) return data as T;
  let code = 'NETWORK';
  if (error instanceof FunctionsHttpError) {
    code = (await error.context.json().catch(() => null))?.error ?? 'SERVER_ERROR';
  }
  throw new Error(code);
}
