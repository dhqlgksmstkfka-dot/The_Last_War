# 6단계: 온라인 멀티플레이

## 구성
- `supabase/functions/signup`: 회원가입 (`03-auth.md`)
- `supabase/functions/lobby`: 상대 아이디로 대전 신청, 수락, 거절, 신청 취소
- `supabase/functions/game-action`: 모든 게임 행동. 진영은 로그인한 사용자로 정한다.
- `supabase/functions/_shared/handlers.ts`: 판정 로직 (`tests/handlers.test.ts`)
- `src/net/`: 로그인, 서버 호출, Realtime 구독
- `.github/workflows/deploy.yml`: 모든 push에서 테스트, `main`에서 GitHub Pages 배포

## 대전 신청과 자리 비움

- 상대 아이디를 입력해 신청한다. 상대가 로비에서 수락해야 시작한다.
- 진영은 수락하는 순간 서버가 무작위로 정한다.
- 화면은 3초마다 접속 신호(`heartbeat`)를 보낸다. 시각은 서버 것만 쓴다.
- 진행 중인 게임에서 한 사람의 신호가 20초 넘게 없고 다른 사람이 자리에 있으면, 남은 사람이 이긴다. 창 닫기, 연결 끊김, 로비로 나가기가 모두 해당한다.
- 판정은 남은 사람의 신호(또는 늦게 돌아온 사람의 신호)가 올 때 한다. 둘 다 떠나 있으면 결정하지 않고, 먼저 돌아온 사람이 20초를 기다려도 상대가 없으면 이긴다.

## 직접 설정할 것
1. GitHub → Settings → Pages → Source: GitHub Actions
2. 작업 브랜치를 `main`에 병합
3. (권장) Supabase → Authentication → Sign In / Providers에서 "Allow new users to sign up" 끄기.
   가입 함수는 계속 동작한다. Email 제공자는 켜 둔다.

## 배포 상태
- DB 마이그레이션과 Edge Function 3개를 `Thelastwar` 프로젝트에 적용했다.
- 함수는 이 저장소의 커밋 `cedad64`을 가져와 배포했다. `_shared/`를 바꾸면 다시 배포해야 한다.
