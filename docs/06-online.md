# 6단계: 온라인 멀티플레이

## 구성
- `supabase/functions/lobby`: 게임 만들기, 참가, 대기 중 취소
- `supabase/functions/game-action`: 모든 게임 행동. 진영은 로그인한 사용자로 정한다.
- `supabase/functions/_shared/handlers.ts`: 판정 로직 (`tests/handlers.test.ts`)
- `src/net/`: 로그인, 서버 호출, Realtime 구독
- `.github/workflows/deploy.yml`: 모든 push에서 테스트, `main`에서 GitHub Pages 배포

## 직접 설정할 것
1. Google Cloud Console → OAuth 클라이언트(웹) 생성
   - 승인된 JavaScript 원본: `https://dhqlgksmstkfka-dot.github.io`
   - 승인된 리디렉션 URI: `https://owxogxtklvvfvmegzvns.supabase.co/auth/v1/callback`
2. Supabase → Authentication → Sign In / Providers
   - Google 켜고 Client ID, Secret 입력
   - Email, Anonymous 끄기
3. Supabase → Authentication → URL Configuration
   - Site URL: `https://dhqlgksmstkfka-dot.github.io/The_Last_War/`
   - Redirect URLs: 위 주소, `http://localhost:5173/`
4. GitHub → Settings → Pages → Source: GitHub Actions
5. 작업 브랜치를 `main`에 병합

## 배포 상태
- DB 마이그레이션과 Edge Function 2개를 `Thelastwar` 프로젝트에 적용했다.
- 함수는 이 저장소의 커밋 `b157e80`을 가져와 배포했다. `_shared/`를 바꾸면 다시 배포해야 한다.
