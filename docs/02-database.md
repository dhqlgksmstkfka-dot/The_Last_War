# 2단계: DB / Supabase 설계

SQL: `supabase/migrations/20261230033604_init.sql` (원격 프로젝트에 적용됨)
검증: `supabase/tests/run.sh` (로컬 Postgres, Supabase 기본 객체는 대체물 사용)

## 테이블
| 테이블 | 내용 |
|---|---|
| profiles | 사용자 표시 이름 (가입 시 자동 생성) |
| games | 게임방 코드, 진행 상태, 차례, 액션 사용 여부, 승자, 버전 |
| game_players | 진영, 라스, 공격/방어 칩, 대기 병력 |
| territory_states | 영토 소유자, 배치된 병력 |
| pending_battles | 방어자 응답을 기다리는 전투 |
| game_actions | 행동 기록 |

계정은 Supabase Auth가 관리한다. 영토 모양, 인접 관계, 가격 같은 고정값은 DB가 아니라 설정 파일에 둔다.

## 진행 상태
`waiting`(상대 대기) → `playing` ⇄ `battle`(방어 대기) → `finished`

칩은 전투가 해결될 때 양쪽 모두 차감한다. `battle` 상태에서는 방어자의 응답만 받는다. 공격 출발 영토는 한 곳이다.

## 쓰기 경로
- `lobby` 함수 → `find_player`, `create_game`, `accept_invite`
- 클라이언트 → `heartbeat` (접속 신호와 이탈 판정. 본인 자리만 갱신하고 승패는 DB가 정한다)
- `game-action` 함수 → 규칙 검사 → `commit_game_state`
- 세 DB 함수는 service_role만 실행할 수 있다.
- 저장 시 버전이 다르면 거절하므로 중복 요청이 두 번 반영되지 않는다.

## 읽기와 동기화
- 참가자만 자기 게임을 조회할 수 있다 (RLS).
- 클라이언트는 `games`를 Realtime으로 구독하고, 버전이 바뀌면 `get_game_snapshot`을 호출한다.

## DB 제약 (이중 안전장치)
라스 0~65, 칩과 병력 음수 금지, 영토당 병력 종류별 최대 3, 중립 영토에는 병력 없음.
보유 한도처럼 예외가 있는 규칙은 서버의 규칙 모듈에서만 검사한다.

## 나중에 정할 것
- (로그인: `03-auth.md`)
- 게임 초기화: 한쪽 요청으로 가능한지, 양쪽 동의가 필요한지
