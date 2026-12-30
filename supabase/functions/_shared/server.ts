// Edge Function 공통부: CORS, 로그인 확인, DB 연결
import { createClient } from 'npm:@supabase/supabase-js@2';
import { type Db, isGoogleUser, type Reply, type Snapshot, type User } from './handlers.ts';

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
  async create(a) {
    return check(await admin.rpc('create_game', {
      p_user: a.userId, p_faction: a.faction, p_invite_code: a.inviteCode,
      p_rules_version: a.rulesVersion, p_players: a.players, p_territories: a.territories,
    })) as string;
  },
  async join(userId, inviteCode, players) {
    const { data, error } = await admin.rpc('join_game', {
      p_user: userId, p_invite_code: inviteCode, p_players: players,
    });
    if (error && /GAME_NOT_JOINABLE|ALREADY_JOINED/.test(error.message)) return null;
    if (error) throw new Error(error.message);
    return data as string;
  },
  async cancel(userId, gameId) {
    const mine = check(await admin.from('game_players').select('game_id')
      .eq('game_id', gameId).eq('user_id', userId));
    if (mine?.length) check(await admin.from('games').delete().eq('id', gameId).eq('status', 'waiting'));
  },
};

export function serve(handler: (db: Db, user: User, body: unknown) => Promise<Reply>) {
  Deno.serve(async (req) => {
    const origin = req.headers.get('Origin') ?? '';
    const headers = {
      'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      Vary: 'Origin',
      'Content-Type': 'application/json',
    };
    const send = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
    if (req.method === 'OPTIONS') return new Response(null, { headers });
    if (req.method !== 'POST') return send(405, { error: 'BAD_REQUEST' });
    try {
      const token = req.headers.get('Authorization')?.replace(/^Bearer /, '');
      if (!token) return send(401, { error: 'UNAUTHORIZED' });
      const { data, error } = await admin.auth.getUser(token);
      if (error || !data.user) return send(401, { error: 'UNAUTHORIZED' });
      if (!isGoogleUser(data.user)) return send(403, { error: 'GOOGLE_ONLY' });

      const text = await req.text();
      if (text.length > 2000) return send(400, { error: 'BAD_REQUEST' });
      let body: unknown;
      try { body = JSON.parse(text); } catch { return send(400, { error: 'BAD_REQUEST' }); }

      const result = await handler(db, data.user, body);
      return send(result.status, result.body);
    } catch (e) {
      console.error(e); // 내부 오류 내용은 응답에 담지 않는다
      return send(500, { error: 'SERVER_ERROR' });
    }
  });
}
