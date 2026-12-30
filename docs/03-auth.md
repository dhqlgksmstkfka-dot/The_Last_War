# 로그인 설계: Google 계정

## 구조
- Supabase Auth의 Google 로그인만 사용한다. 이메일/비밀번호, 익명 로그인은 끈다.
- 인증 코드 흐름 + PKCE를 사용한다. 비밀번호는 이 사이트가 다루지 않는다.
- Google Client Secret은 Supabase 대시보드에만 입력한다. 저장소와 채팅에 남기지 않는다.
- 브라우저에는 publishable 키만 둔다. secret 키는 Edge Function에만 둔다.
- 리디렉션 URL은 실제 사이트 주소와 로컬 개발 주소만 정확히 허용한다.
- Google에 요청하는 정보는 기본 범위(openid, email, profile)로 제한한다.

## 서버 검사
- Edge Function은 요청마다 토큰으로 사용자를 다시 확인한다. 요청 본문의 사용자 ID는 믿지 않는다.
- Google로 가입한 계정인지 확인한다.
- 게임 참가자이며 자신의 차례(방어는 방어자)인지 확인한다.

## 개인정보
- 상대에게는 표시 이름만 보인다. 이메일은 게임 테이블에 복사하지 않는다.
- 표시 이름은 Google 실명을 자동으로 가져오지 않고 기본값에서 시작한다.

## 브라우저 보호
- 세션은 브라우저 저장소에 보관되므로 스크립트 주입(XSS) 방지가 중요하다.
  Content-Security-Policy를 적용하고 HTML 직접 삽입을 쓰지 않는다.
- HttpOnly 쿠키 방식은 더 강하지만 별도 서버(SSR)가 필요하다. 현재는 채택하지 않는다.

## 설계자가 직접 할 일 (구현 단계에서 안내)
1. Google Cloud Console에서 OAuth 클라이언트 생성
2. Supabase 대시보드에 Client ID와 Secret 입력, 다른 로그인 방식 끄기
3. 일시정지된 Supabase 프로젝트 재개
