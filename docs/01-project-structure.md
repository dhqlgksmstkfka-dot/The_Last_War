# 1단계: 프로젝트 구조 제안

대상 규칙: 세력전쟁 v0.3

## 기술 스택
| 영역 | 선택 |
|---|---|
| 프런트엔드 | Vite + React + TypeScript |
| 맵 | SVG (불규칙한 영토 모양, 클릭 판정) |
| 게임 규칙 | 외부 의존성 없는 순수 TypeScript 모듈 |
| 서버 | Supabase Auth, Postgres + RLS, Edge Functions, Realtime |
| 테스트 | Vitest |
| 소스 관리/CI | GitHub, GitHub Actions |

## 폴더 구조
```
The_Last_War/
├─ docs/                      설계 문서, 미정 규칙
├─ src/
│  ├─ ui/                     화면 컴포넌트 (맵, 플레이어 패널, 행동 메뉴, 전투, 승리)
│  ├─ net/                    Supabase 클라이언트, 인증, 게임방, Realtime 구독
│  └─ state/                  화면 상태
├─ supabase/
│  ├─ migrations/             테이블, RLS 정책, DB 함수
│  └─ functions/
│     ├─ game-action/         모든 게임 행동의 단일 진입점
│     └─ _shared/engine/      게임 규칙 (클라이언트도 같은 코드를 사용)
│        ├─ config.ts         가격, 한도, 요구 공격력 등 설정값
│        ├─ map.ts            영토와 인접 관계
│        ├─ types.ts          게임 상태, 행동 타입
│        ├─ validate.ts       행동 유효성 검사
│        └─ apply.ts          상태 변경
├─ tests/                     규칙 테스트
└─ .github/workflows/         테스트와 배포
```

## 행동 처리 흐름
1. 클라이언트는 "무엇을 하겠다"는 요청만 보낸다 (결과 값은 보내지 않는다).
2. `game-action` 함수가 로그인, 참가 여부, 차례, 규칙을 검사한다.
3. 같은 규칙 모듈로 새 상태를 계산하고, 상태 버전이 일치할 때만 저장한다.
4. Realtime이 두 플레이어에게 변경을 전달한다.

클라이언트의 검사는 버튼 비활성화 같은 안내용이며, 판정은 서버가 한다.

## 보안 원칙
- 게임 테이블은 RLS로 참가자에게 읽기만 허용한다.
- 클라이언트의 직접 insert/update/delete는 허용하지 않는다.
- service role 키는 서버에만 두고 GitHub에 커밋하지 않는다.

## GitHub ↔ Supabase 연동
- 스키마와 함수는 저장소의 `supabase/`가 원본이다.
- PR에서 테스트를 실행하고, `main` 병합 시 마이그레이션과 함수를 배포한다.
- 배포 토큰은 GitHub Actions Secrets에 저장한다.

## 단계
(2단계 설계: `02-database.md`)
1. 구조 제안 ← 현재
2. DB/Supabase 설계
3. 게임 상태/데이터 구조
4. 규칙 구현
5. 맵/UI
6. 온라인 멀티플레이
7. 테스트/밸런스
