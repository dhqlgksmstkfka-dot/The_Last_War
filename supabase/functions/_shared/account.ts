// 계정 규칙. 화면의 안내와 서버의 검사가 같은 코드를 쓴다.
export const ACCOUNT = {
  username: { min: 4, max: 20 },
  // bcrypt는 72바이트까지만 반영한다
  password: { min: 10, maxBytes: 72 },
  nickname: { min: 2, max: 20 },
} as const;

/** 실제로는 메일이 갈 수 없는 도메인. Supabase Auth가 이메일 형식을 요구해서 쓴다. */
export const toEmail = (username: string) => `${username.trim().toLowerCase()}@users.factionwar.invalid`;

export const USERNAME = /^[a-z0-9_]{4,20}$/;

export type AccountError = 'BAD_USERNAME' | 'BAD_PASSWORD' | 'WEAK_PASSWORD' | 'BAD_NICKNAME';

const COMMON = ['password', '1234567890', '0123456789', 'qwertyuiop', '1q2w3e4r5t'];

export function checkSignup(input: { username: unknown; password: unknown; nickname: unknown }): AccountError | null {
  const { username, password, nickname } = input;
  if (typeof username !== 'string' || !USERNAME.test(username)) return 'BAD_USERNAME';
  if (typeof password !== 'string' || password.length < ACCOUNT.password.min
    || new TextEncoder().encode(password).length > ACCOUNT.password.maxBytes) return 'BAD_PASSWORD';
  const lower = password.toLowerCase();
  if (lower.includes(username) || new Set(lower).size < 5 || COMMON.some((c) => lower.includes(c))) {
    return 'WEAK_PASSWORD';
  }
  if (typeof nickname !== 'string' || nickname !== nickname.trim()
    || [...nickname].length < ACCOUNT.nickname.min || [...nickname].length > ACCOUNT.nickname.max
    // 제어 문자와 보이지 않는 문자는 다른 사람 사칭에 쓰일 수 있다
    || /[\p{Cc}\p{Cf}]/u.test(nickname) || nickname === '플레이어') return 'BAD_NICKNAME';
  return null;
}
