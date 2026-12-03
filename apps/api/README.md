# api

백엔드 API 서버 (포트 4000). DB는 Postgres(Supabase 호스팅) + Prisma, 인증은 API가 직접 처리(JWT access + DB refresh, Google OAuth). Node 22.9 이상 필요

## 구조

```
src/
├─ server.js          # 포트 열기
├─ app.js             # express 설정, /api/v1 라우터 등록, 에러 핸들러
├─ routes/            # URL → 컨트롤러 연결 (auth.routes.js, health.routes.js, image.routes.js, card.routes.js)
├─ controllers/       # 요청 본문 검사(superstruct), 응답 형태 결정 (auth.controller.js, image.controller.js, card.controller.js)
├─ services/          # 비즈니스 로직, Supabase·DB 조합 (auth.service.js, image.service.js, card.service.js)
├─ repositories/      # Prisma 쿼리 (user.repository.js, image.repository.js, card.repository.js)
├─ middlewares/       # error-handler, csrf, require-auth (로그인 여부 확인, req.user 채움)
└─ lib/               # prisma, supabase 클라이언트, ApiError, score-config(관상 지수 축), score-model(ML 추론), card-flavor(태그 자동 생성)
```

파일 이름은 `{도메인}.{계층}.js`로 통일한다 (`auth.routes.js`, `auth.controller.js`, `auth.service.js`, `user.repository.js`). 새 도메인은 같은 규칙으로 파일을 추가한다.

## 응답 규약

- 성공: `{ "data": ... }`
- 실패: `{ "code": "UPPER_SNAKE", "message": "설명" }` (docs/conventions.md §3)

## 관제(Admin Board) API

관제 서버가 서버 간 호출로 쓰는 읽기 전용 API다. 사용자 로그인이 아니라 `.env`의 `ADMIN_API_TOKEN`(32자 이상)으로 보호하며, 값이 비어 있으면 503으로 닫힌다. 요청 예시는 `test/admin.http`.

| 경로                                             | 내용                                                         |
| ------------------------------------------------ | ------------------------------------------------------------ |
| `GET /api/v1/health/db`                          | DB 연결 확인 (토큰 불필요, 3초 초과 시 503)                  |
| `GET /api/v1/admin/overview`                     | 사용자, 포인트, 카드, 판매, 교환의 현재 누적 수치            |
| `GET /api/v1/admin/timeseries?days=30`           | 날짜별 가입, 업로드, 판매, 구매, 교환 수 (한국 시간, 1~90일) |
| `GET /api/v1/admin/activity?limit=50&before=ISO` | 최근 활동 목록 (최신순, 응답의 `nextBefore`로 이어 보기)     |

- "포인트 구매"와 "교환 성사"는 둘 다 `Sale.status = SOLD_OUT`이다. 수락된 교환이 있으면 교환, 없으면 구매로 센다
- `Sale.buyerId`, `Exchange.offererId`는 `20261203000000_admin_stats` 마이그레이션부터 기록된다. 그 전 행은 null이라 활동 목록에서 행동한 사용자가 비어 나온다
- 포인트 뽑기 기록은 DB에 남지 않아 아직 집계하지 않는다

### API 호출 이력 전송

`.env`에 `ADMIN_BOARD_URL`이 있으면 요청마다 메서드, 경로(UUID·숫자는 `:id`로 바꿈), 상태 코드, 오류 코드(`{ code }`), 처리 시간을 모아 5초마다 Admin Board(`POST /api/ingest/requests`)로 보낸다 (`middlewares/request-log.js`, `lib/admin-board-reporter.js`).

- 헬스 체크와 관리자 API 호출, 쿼리 문자열, 사용자 정보, 요청·응답 본문은 보내지 않는다
- 전송에 실패하면 그 묶음은 버리고 1분 동안 모으지 않는다. API 응답에는 영향이 없다
- 이 서비스의 DB에는 아무것도 쓰지 않는다

## Supabase Storage (이미지 업로드용) 수동 설정

`POST /images/upload`는 Supabase Storage에 파일을 올린다. 코드만으로는 버킷이 안 생기므로, Supabase 대시보드에서 한 번만 설정한다 (지금 공용 개발 DB엔 이미 되어 있음 — 새 프로젝트로 옮길 때만 다시 필요).

1. Storage → New bucket → 이름 `card-images` (`.env`의 `SUPABASE_STORAGE_BUCKET`과 동일하게), **Public bucket** 체크
2. Settings → API Keys의 Secret key(`sb_secret_...`)를 `.env`의 `SUPABASE_SERVICE_ROLE_KEY`에 넣는다. RLS를 우회하는 서버 전용 키라 웹(`NEXT_PUBLIC_*`)에는 절대 넣지 않는다

업로드는 API가 이 키로 하므로 Storage 정책(Policies)은 필요 없다. 업로드 경로의 첫 폴더명은 `User.id`다.

## 테스트

- `test/health.http`: 서버 상태, 404
- `test/auth.http`: 회원가입(201·409·400), 로그인(200·401·400), 토큰 재발급·로그아웃(CSRF 헤더 필요, 403), 소셜 로그인 시작(302·400) 케이스
- `test/images.http`: 이미지 업로드 (인증·CSRF 필요, 201·400·401·403)
- `test/cards.http`: 카드 생성 (인증·CSRF 필요, 201·400·401·403·404·409)
