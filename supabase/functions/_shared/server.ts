// Edge Function 공통부: CORS, 로그인 확인, DB 연결
import { createClient } from 'npm:@supabase/supabase-js@2';
import { type Accounts, type Db, isPlayer, type Reply, type Snapshot, type User } from './handlers.ts';

const ORIGINS = ['https://dhqlgksmstkfka-dot.github.io', 'http://localhost:5173'];

const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

function check<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

const db: Db = {
  async snapshot(gameId) {
    return check(await admin.rpc('get_game_snapshot', { p_game: gameId })) as Snapshot | null;
  },
  async commit({ gameId, version, userId, type, payload, state }) {
    const { error } = await admin.rpc('commit_game_state', {
      p_game: gameId, p_expected_version: version, p_user: userId,
      p_type: type, p_payload: payload, p_state: state,
    });
    if (error?.message.includes('VERSION_CONFLICT')) return false;
    if (error) throw new Error(error.message);
    return true;
  },
  async findPlayer(username) {
    return check(await admin.rpc('find_player', { p_username: username })) as string | null;
  },
  async create(a) {
    return check(await admin.rpc('create_game', {
      p_user: a.userId, p_invited: a.invitedId, p_faction: a.faction, p_invite_code: a.inviteCode,
      p_rules_version: a.rulesVersion, p_players: a.players, p_territories: a.territories,
    })) as string;
  },
  async accept(userId, gameId, hostFaction, players) {
    const { data, error } = await admin.rpc('accept_invite', {
      p_user: userId, p_game: gameId, p_host_faction: hostFaction, p_players: players,
    });
    if (error?.message.includes('INVITE_GONE')) return null;
    if (error) throw new Error(error.message);
    return data as string;
  },
  async decline(userId, gameId) {
    check(await admin.from('games').delete()
      .eq('id', gameId).eq('invited_user', userId).eq('status', 'waiting'));
  },
  async cancel(userId, gameId) {
    const mine = check(await admin.from('game_players').select('game_id')
      .eq('game_id', gameId).eq('user_id', userId));
    if (mine?.length) check(await admin.from('games').delete().eq('id', gameId).eq('status', 'waiting'));
  },
};

const accounts: Accounts = {
  async allowSignup(clientIp) {
    // 원본 IP는 저장하지 않고 해시만 남긴다
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(clientIp));
    const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    return check(await admin.rpc('register_signup_attempt', { p_ip_hash: hash })) === true;
  },
  async createUser(email, password) {
    const { data, error } = await admin.auth.admin.createUser({
      email, password, email_confirm: true, app_metadata: { account: 'username' },
    });
    if (error?.code === 'email_exists') return null;
    if (error) throw new Error(error.message);
    return data.user.id;
  },
  async setNickname(userId, nickname) {
    const { error } = await admin.from('profiles').update({ display_name: nickname }).eq('id', userId);
    if (error?.code === '23505') return false;
    if (error) throw new Error(error.message);
    return true;
  },
  async deleteUser(userId) {
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error) throw new Error(error.message);
  },
};

/** CORS, 요청 크기 제한, 오류 숨김 */
function listen(route: (req: Request, body: () => Promise<unknown>) => Promise<Reply>) {
  Deno.serve(async (req) => {
    const origin = req.headers.get('Origin') ?? '';
    const headers = {
      'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-region',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      Vary: 'Origin',
      'Content-Type': 'application/json',
    };
    const send = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
    if (req.method === 'OPTIONS') return new Response(null, { headers });
    if (req.method !== 'POST') return send(405, { error: 'BAD_REQUEST' });
    try {
      const result = await route(req, async () => {
        const text = await req.text();
        if (text.length > 2000) return null;
        try { return JSON.parse(text); } catch { return null; }
      });
      return send(result.status, result.body);
    } catch (e) {
      console.error(e); // 내부 오류 내용은 응답에 담지 않는다
      return send(500, { error: 'SERVER_ERROR' });
    }
  });
}

/** 로그인한 플레이어만 */
export function serve(handler: (db: Db, user: User, body: unknown) => Promise<Reply>) {
  listen(async (req, body) => {
    const token = req.headers.get('Authorization')?.replace(/^Bearer /, '');
    if (!token) return { status: 401, body: { error: 'UNAUTHORIZED' } };
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) return { status: 401, body: { error: 'UNAUTHORIZED' } };
    if (!isPlayer(data.user)) return { status: 403, body: { error: 'UNAUTHORIZED' } };
    return handler(db, data.user, await body());
  });
}

/** 가입처럼 로그인 전에 부르는 함수 */
export function servePublic(handler: (accounts: Accounts, clientIp: string, body: unknown) => Promise<Reply>) {
  listen(async (req, body) => {
    const ip = req.headers.get('cf-connecting-ip')
      ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim()
      ?? 'unknown';
    return handler(accounts, ip, await body());
  });
}
