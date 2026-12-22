# API Specification

![API](./images/api.png)

전체 요청·응답 스키마는 Swagger UI(`/api-docs`)에서 확인할 수 있습니다. 이 문서는 엔드포인트 목록과 공통 규칙만 정리합니다.

- 경로는 Express 라우터 기준입니다. 배포 환경에서는 Nginx 가 `/api` 프리픽스를 벗겨서 전달하므로 외부 호출 시 `/api/auth/login` 처럼 붙입니다.
- 인증이 필요한 API 는 httpOnly 쿠키(`accessToken`)로 인증합니다.
- 사용자 리소스는 로그인한 사용자 소유만 조회·수정·삭제할 수 있습니다. 다른 사용자의 리소스는 404 입니다. 공개 채용 공고(`/public-job-postings`)만 로그인 없이 조회합니다.

## Auth

| Method | URL | 설명 | 인증 | 요청 제한 |
| --- | --- | --- | --- | --- |
| POST | /auth/register | 회원가입 (이메일·휴대폰 중복 시 409, 탈퇴 유예 중인 계정의 이메일이면 409 + 복구 안내). `agreeTerms`·`agreePrivacy` 는 `true` 필수 (없거나 `false` 면 400), 현재 버전 동의를 함께 기록 | ✗ | 15분 10회 |
| POST | /auth/login | 로그인, 토큰 쿠키 발급 (실패 시 계정 존재 여부와 무관하게 401). 탈퇴 유예 중인 계정은 토큰 대신 복구 확인 쿠키를 받고 `data.restoreRequired: true` (아래 "회원 탈퇴·복구") | ✗ | 15분 10회 |
| GET | /auth/restore | 복구 확인 정보 `{ email, deletionScheduledAt }` (복구 확인 쿠키 `accountRestore`, 10분). 없음·만료·복구할 수 없는 계정 404 | ✗ | |
| POST | /auth/restore | 탈퇴 유예 계정 복구 후 로그인 (토큰 쿠키 발급, `data.user`). 쿠키 없음·만료·이미 복구·유예 기간 지남 400 | ✗ | 15분 10회 |
| DELETE | /auth/restore | 복구하지 않고 돌아가기 — 복구 확인 쿠키만 지움 (계정은 계속 유예 상태) | ✗ | |
| POST | /auth/refresh | Access Token 재발급 (Refresh Token 쿠키) | ✗ | |
| POST | /auth/logout | 로그아웃, 기존 Refresh Token 전부 무효화 | ✗ | |
| GET | /auth/me | 내 정보 (프로필 포함) + `hasPassword`(비밀번호 설정 여부, 소셜 가입 계정은 false) + `consent` (현재 버전 약관·방침 동의 상태, 아래 참고) | ✓ | |
| PATCH | /auth/me | 프로필 수정 — 이름·닉네임·희망 직무·경력 단계·경력 연수·관심 스택·`reminderEnabled`(마감일·면접 D-1 리마인더, boolean, 기본 꺼짐)만 (보낸 항목만 반영, 선택 항목은 `null` 로 삭제, 그 외 필드는 400) | ✓ | |
| PATCH | /auth/me/password | 비밀번호 변경 — `currentPassword`·`newPassword`(8자 이상, 현재와 달라야 함). 비밀번호가 없는 소셜 가입 계정은 `currentPassword` 없이 설정. 다른 기기의 Refresh Token 은 무효화하고, 요청한 기기에는 새 토큰 쿠키를 발급해 로그인 유지 | ✓ | 15분 10회 |
| DELETE | /auth/me | 회원 탈퇴 신청 — body `password`, 비밀번호가 없는 소셜 가입 계정은 `email`(가입 이메일, 대소문자 무시). 30일 유예 상태로 바꾸고 토큰 쿠키를 지움, 응답 `data.deletionScheduledAt` (아래 참고) | ✓ | 15분 10회 |
| GET | /auth/me/oauth-accounts | 연결된 소셜 로그인 목록 `[{ provider, email, createdAt }]` (제공자 쪽 고유 ID 는 돌려주지 않음) | ✓ | |
| DELETE | /auth/me/oauth-accounts/:provider | 소셜 로그인 연결 해제 (`google`·`github`·`kakao`). 연결 안 됨·없는 제공자 404, 비밀번호가 없는 계정의 마지막 연결 400 | ✓ | |
| POST | /auth/me/consents | 현재 버전 약관·방침 재동의 — body `{ agreeTerms: true, agreePrivacy: true }` (strict). 이미 동의한 버전은 다시 기록하지 않음. 응답은 동의 상태 | ✓ | |
| GET | /auth/me/export | 내 데이터 내보내기 — JSON 파일 (`Content-Disposition: attachment; filename="careerhub-export-YYYYMMDD.json"`, `Cache-Control: no-store`) | ✓ | 15분 10회 |
| POST | /auth/forgot-password | 비밀번호 재설정 메일 발송 (등록 여부와 무관하게 동일 응답) | ✗ | 15분 10회 |
| POST | /auth/reset-password | 토큰으로 비밀번호 재설정, 기존 Refresh Token 무효화 | ✗ | 15분 10회 |
| POST | /auth/find-email/request | 휴대폰 인증번호 발송 (등록 여부와 무관하게 동일 응답) | ✗ | 15분 10회 |
| POST | /auth/find-email/verify | 인증번호 확인 후 이메일 반환 (5분 만료, 코드당 5회) | ✗ | 15분 10회 |

소셜 로그인 (D2):

| Method | URL | 설명 | 인증 | 요청 제한 |
| --- | --- | --- | --- | --- |
| GET | /auth/oauth/providers | 켜진 제공자 `{ providers: ["google", ...], mock }` | ✗ | |
| GET | /auth/oauth/:provider | 시작 — state 서명 쿠키(`oauthState`, 10분, HttpOnly·SameSite=Lax·Path=/)를 심고 제공자 인증 화면으로 302. 꺼진 제공자 404. **브라우저 이동으로 호출** | ✗ | 15분 30회 |
| GET | /auth/oauth/:provider/callback | 콜백 — 프론트로 302 (아래 결과) | ✗ | 15분 30회 |
| GET | /auth/oauth/pending | 가입 대기 정보 `{ provider, email, name }` (가입 대기 쿠키 `oauthSignup`, 15분). 없거나 만료 404 | ✗ | |
| POST | /auth/oauth/complete | 가입 완료 — body `{ name, nickname, agreeTerms: true, agreePrivacy: true }` (strict). 비밀번호 없는 계정 + 연결 + 현재 버전 동의를 함께 만들고 토큰 쿠키 발급(201). 가입 대기 쿠키 없음·만료 400, 그 사이 같은 이메일(대소문자 무시)·제공자 계정 가입 409 | ✗ | 15분 30회 |
| GET | /auth/oauth/mock/authorize · /auth/oauth/mock/approve | 가짜 제공자 인증 화면·제출 (개발용, `OAUTH_MOCK=true` 이고 운영이 아닐 때만, 아니면 404) | ✗ | |

- 켜지는 제공자: `OAUTH_MOCK=true`(운영 제외)면 셋 다 가짜 제공자. 아니면 `GOOGLE_CLIENT_ID`+`SECRET`, `GITHUB_CLIENT_ID`+`SECRET`, `KAKAO_CLIENT_ID`(시크릿 선택)가 있는 제공자만. 콜백 주소는 `<OAUTH_REDIRECT_BASE_URL>/auth/oauth/<provider>/callback` 로 제공자 앱에 등록합니다 (운영은 `/api` 프리픽스 포함).
- 콜백 처리 순서: ① state 쿠키가 없거나·만료·다른 제공자로 시작·값이 다르면 `invalid_state` ② 이미 연결된 제공자 계정이면 로그인 ③ 제공자가 **확인한** 이메일과 같은 기존 계정(대소문자 무시)이 있으면 연결 후 로그인 ④ 확인된 이메일의 새 사용자면 가입 대기. 이메일이 없거나 확인되지 않았으면 연결·가입 모두 하지 않습니다(`email_unverified`).
- 이메일 확인 기준: Google `email_verified`, GitHub 이메일 목록의 대표 이메일 `verified`, 카카오 `is_email_valid` 와 `is_email_verified` 둘 다.
- 결과 이동: 로그인 `FRONTEND_URL/oauth/callback`(토큰 쿠키 발급), 가입 대기 `/oauth/signup`, 연결된 계정이 탈퇴 유예 중이면 `/account/restore`(복구 확인 쿠키 발급), 실패 `/login?oauthError=<코드>` — `invalid_state`·`cancelled`(제공자 화면에서 취소)·`unavailable`·`provider_error`(토큰 교환·프로필 조회 실패)·`email_unverified`·`already_linked`(이 사용자에게 같은 제공자의 다른 계정이 이미 연결됨)·`pending_deletion`(같은 이메일의 계정이 탈퇴 유예 중이라 자동 연결하지 않음, 또는 연결된 계정의 유예 기간이 지남).
- 소셜 가입 완료(`POST /auth/oauth/complete`)도 같은 이메일의 계정이 탈퇴 유예 중이면 409 + 복구 안내입니다.
- 같은 제공자 계정의 동시 콜백은 유일 제약으로 연결 1건만 만들고 모두 로그인합니다. 동시 연결 해제는 사용자 행을 `FOR UPDATE` 로 잠가 마지막 수단이 사라지지 않게 합니다 (로컬 실제 DB 로 확인).
- state·가입 대기 토큰은 `JWT_SECRET` 에서 따로 파생한 키로 서명하므로 Access Token 자리에 넣어도 인증되지 않습니다.
- 비밀번호가 없는 계정: 비밀번호 로그인은 계정 없음과 같은 401, "비밀번호 찾기" 메일로도 비밀번호를 만들 수 있습니다. 로그인한 상태에서 새 제공자를 연결하는 기능은 없습니다 (같은 이메일로 소셜 로그인하면 자동 연결).
- 실제 제공자(Google·GitHub·카카오) 호출은 앱 등록 전이라 응답 형식 매핑을 단위 테스트로만 확인했습니다.

약관 동의 (D1):

- 현재 버전은 백엔드 `config/legal.ts`·프론트 `constants/legal.ts` 의 `TERMS_VERSION`·`PRIVACY_VERSION` 입니다 (두 값은 같아야 함). 문서를 바꾸면 버전을 올립니다.
- `GET /auth/me` 의 `consent` 예: `{ "required": true, "terms": { "currentVersion": "2026-12-10", "agreedAt": null }, "privacy": { "currentVersion": "2026-12-10", "agreedAt": null } }`. 현재 버전 둘 중 하나라도 동의 기록이 없으면 `required: true` 이고, 화면은 앱 대신 재동의 화면을 보여 줍니다. 서버 API 는 재동의 전에도 막지 않습니다 (화면에서만 막음).
- `PATCH /auth/me` 응답에는 `consent` 가 없습니다.
- 동의 기록은 버전마다 한 행이고 재동의해도 이전 버전 기록은 지우지 않습니다. 동시 재동의 요청은 유일 제약 + `skipDuplicates` 로 중복 행 없이 둘 다 200 입니다.

내 데이터 내보내기:

- 본인 행만 사용자 관계로 읽습니다: `profile`, `consents`, `oauthAccounts`(`provider`·`email`·`createdAt`), `studies`, `projects`, `applications`(+`statusHistories`·`interviews`), `jobPostings`, `jobFitAnalyses`, `resumes`(`id`·`fileName`·`version`·`createdAt`), `resumeAnalyses`, `aiAnalyses`, `mockInterviewSessions`(+`turns`), `aiUsages`. 최상위에 `format: "careerhub-export"`, `formatVersion: 1`, `exportedAt`.
- 빼는 값: 비밀번호 해시, 휴대폰 인증번호·재설정 토큰·토큰 버전, 이력서 저장 경로(`fileUrl`)와 이력서 원본 파일, 리마인더 발송 기록.

비밀번호 변경·회원 탈퇴·복구:

- 비밀번호가 틀리면 **400** `"비밀번호가 올바르지 않습니다."` 입니다. 비밀번호가 있는 계정이 비밀번호를 보내지 않으면 400 `"비밀번호를 입력해주세요."`, 소셜 가입 계정의 이메일이 다르면 400 `"가입한 이메일이 일치하지 않습니다."` 입니다. 401 은 프론트에서 토큰 만료로 보고 재발급을 시도하므로 쓰지 않습니다.
- 두 요청 모두 strict 스키마라 정의되지 않은 필드가 있으면 400 입니다. 계정이 이미 없으면 404 입니다.
- 회원 탈퇴는 바로 지우지 않고 `User.deletedAt` 을 기록해 **30일 유예** 상태로 바꿉니다. 이때 `tokenVersion` 을 올려 모든 Refresh Token 을 무효화하고, 휴대폰 번호·인증번호·비밀번호 재설정 링크를 바로 지웁니다 (휴대폰 번호는 복구해도 돌아오지 않음). 이미 탈퇴 신청한 계정(동시 요청 포함)은 404 입니다.
- 유예 중인 계정은 인증 미들웨어에서 401 이므로, 다른 기기에 남은 Access Token 으로도 API 를 쓸 수 없습니다. Refresh Token 재발급·비밀번호 재설정 메일·D-1 리마인더 대상에서도 빠지고, 관리자 집계의 `users.total` 에서도 빠집니다 (`users.pendingDeletion` 으로 따로 셈).
- 유예 중 다시 로그인(비밀번호·소셜)하면 복구 확인 쿠키(`accountRestore`, 10분, HttpOnly·SameSite=Lax·Path=/)를 받고 화면이 `/account/restore` 로 이동합니다. `POST /auth/restore` 는 사용자 행을 `FOR UPDATE` 로 잠근 뒤 아직 유예 중인지·토큰 발급 뒤 `tokenVersion` 이 그대로인지 확인하고 `deletedAt` 을 비웁니다 (`tokenVersion` +1 → 같은 복구 토큰 재사용 불가). 유예 기간이 지난 계정의 로그인은 없는 계정과 같은 401 입니다.
- 유예 기간이 지난 계정은 서버 안 타이머(시작 1분 뒤 한 번, 이후 하루 1번, `services/accountDeletion.service.ts`)가 지웁니다. 계정마다 한 트랜잭션에서 사용자 행을 `FOR UPDATE` 로 잠그고 아직 유예가 끝난 상태인지 다시 확인한 뒤 학습 기록·프로젝트·AI 생성 결과·지원 내역(단계 기록·면접 포함)·이력서(분석 기록 포함)·채용 공고(적합도 분석 포함)·사용자를 지웁니다. 복구와 겹치면 먼저 잠근 쪽만 반영됩니다. 실패한 계정은 남아 다음 실행에서 다시 시도하고, 한 번에 최대 200개를 처리합니다.
- 이력서 S3 파일은 DB 커밋 뒤에 지웁니다. **S3 삭제가 실패해도 계정 삭제는 완료** 되고, 지우지 못한 key 는 서버 error 로그(`resume file cleanup failed after account deletion`)에 남아 수동으로 정리합니다.

## 목록 공통 (학습 기록·프로젝트·지원 내역)

`GET /studies`, `GET /projects`, `GET /applications` 는 같은 쿼리와 응답 형식을 씁니다.

| 쿼리 | 설명 |
| --- | --- |
| `limit` | 한 페이지 개수 (1~50). **없으면 조건에 맞는 전체**를 돌려주고 `nextCursor` 는 `null` (AI·모의 면접 화면의 지원 내역 선택 목록이 씀) |
| `cursor` | 이전 응답의 `nextCursor`. 그 다음 항목부터 반환 |
| `q` | 부분 일치 검색 (대소문자 무시, 앞뒤 공백 제거, 100자 이하. 빈 값이면 검색하지 않음) |

```json
{ "success": true, "data": [ ... ], "nextCursor": "WyIyMDI2LTEyLTAxVDAwOjAwOjAwLjAwMFoiLCJpZC0xIl0" }
```

- 정렬은 "정렬 기준 시각 내림차순 → id 내림차순" 으로 고정합니다. 정렬 시각이 같은 항목이 페이지 경계에 걸려도 중복·누락이 없습니다.
- `cursor` 는 마지막 항목의 [정렬 값, id] 를 base64url 로 묶은 값입니다. 정렬 값은 시각이고, 이력서 목록만 `version`(정수)입니다. 두 종류는 서로 받지 않습니다(400). 그 항목이 삭제돼도 다음 페이지를 이어서 받을 수 있습니다. 클라이언트는 값을 해석하지 말고 그대로 넘깁니다.
- `nextCursor` 가 `null` 이면 마지막 페이지입니다.
- `limit` 범위 밖, 형식이 잘못된 `cursor`, 정해진 값이 아닌 필터, 같은 쿼리를 여러 번 보낸 경우는 400 입니다.

| 목록 | 정렬 기준 | `q` 검색 대상 | 필터 |
| --- | --- | --- | --- |
| /studies | 학습 날짜 (studyDate) | 제목·내용·카테고리 | `from`·`to` (YYYY-MM-DD, 학습 날짜 기준 양 끝 포함. to 가 from 보다 앞이면 400) |
| /projects | 등록일 (createdAt) | 제목·설명 | `techStack` (이 스택을 포함한 프로젝트, 정확히 일치) |
| /applications | 지원일 (appliedAt) | 회사명·직무·메모 | `status` (APPLIED, DOCUMENT_PASS, INTERVIEW, FINAL_PASS, REJECTED) |

## Study

| Method | URL | 설명 |
| --- | --- | --- |
| GET | /studies | 목록 (학습 날짜 최신순, [목록 공통](#목록-공통-학습-기록프로젝트지원-내역) 쿼리 + `from`·`to`) |
| GET | /studies/:id | 단건 조회 |
| POST | /studies | 생성 |
| PATCH | /studies/:id | 부분 수정 (허용 필드: title, content, category, studyTime, studyDate) |
| DELETE | /studies/:id | 삭제 |

## Project

| Method | URL | 설명 |
| --- | --- | --- |
| GET | /projects | 목록 (등록일 최신순, [목록 공통](#목록-공통-학습-기록프로젝트지원-내역) 쿼리 + `techStack`) |
| GET | /projects/tech-stacks | 내 프로젝트에 쓰인 기술 스택 (중복·빈 값 제외, 가나다·알파벳순). 목록 필터 선택지용 |
| GET | /projects/:id | 단건 조회 |
| POST | /projects | 생성 (`techStack` 은 콤마 구분 문자열 → 배열로 저장) |
| PATCH | /projects/:id | 부분 수정 (허용 필드: title, description, githubUrl, deployUrl, techStack · githubUrl·deployUrl 을 빈 문자열이나 `null` 로 보내면 지움) |
| DELETE | /projects/:id | 삭제 |

## GitHub (저장소 가져오기)

프로필에 연결된 GitHub 계정(소셜 로그인 연결)의 **공개 저장소**만 다룹니다. 소셜 로그인 권한(`read:user user:email`)을 늘리지 않고 GitHub 사용자 토큰도 저장하지 않으며, 서버가 GitHub 공개 API 로 조회합니다. 서버 토큰 `GITHUB_API_TOKEN`(선택)이 있으면 GitHub 요청 한도가 시간당 60 → 5,000 회로 늘어납니다. 두 API 모두 15분 20회 제한이 있습니다.

| Method | URL | 설명 |
| --- | --- | --- |
| GET | /github/repos | 연결된 GitHub 계정의 공개 저장소 (최근 업데이트순, 최대 100개). 응답 `{ connected, login, repos[] }` — 연결이 없으면 `connected: false`, `repos: []`. 저장소마다 `id`(문자열)·`name`·`fullName`·`description`·`htmlUrl`·`language`·`topics`·`stars`·`fork`·`archived`·`updatedAt`·`importedProjectId`(이미 가져왔으면 프로젝트 id) |
| POST | /github/repos/:repoId/import | 저장소를 프로젝트로 가져오기 → 201 + 만든 프로젝트. 서버가 저장소를 다시 조회해 연결된 계정의 공개 저장소인지 확인합니다. 제목 = 저장소 이름, 설명 = 저장소 설명(없으면 안내 문구), `githubUrl`, `deployUrl` = homepage(http·https 일 때), `techStack` = 언어(코드 양 순) + 토픽 (최대 10개), `githubRepoId` 저장 |

오류: 저장소 ID 형식 오류 400 · GitHub 계정 미연결 403 · 연결된 계정의 공개 저장소가 아님 403 · 저장소 없음 404 · 연결된 GitHub 계정을 찾을 수 없음 404 · 이미 가져온 저장소 409 (사용자 행을 잠근 뒤 확인 + `(userId, githubRepoId)` 유니크) · GitHub 연결 실패 502 · GitHub 요청 한도 초과 503

## Application

| Method | URL | 설명 |
| --- | --- | --- |
| GET | /applications | 목록 (지원일 최신순, [목록 공통](#목록-공통-학습-기록프로젝트지원-내역) 쿼리 + `status`) |
| GET | /applications/status-counts | 단계별 지원 내역 수 (`{ APPLIED, DOCUMENT_PASS, INTERVIEW, FINAL_PASS, REJECTED }`, 없는 단계는 0). 검색·필터와 관계없는 전체 기준 |
| GET | /applications/:id | 단건 조회 |
| POST | /applications | 생성 (status: APPLIED, DOCUMENT_PASS, INTERVIEW, FINAL_PASS, REJECTED · 선택: appliedAt, deadlineAt, memo). 최초 단계를 단계 변경 기록의 첫 행(fromStatus = null)으로 저장 |
| PATCH | /applications/:id | 부분 수정 (허용 필드: companyName, position, status, statusMemo, deadlineAt, memo · 날짜를 `null` 로 보내면 지움 · appliedAt 은 수정 불가). 단계가 실제로 바뀌면 같은 트랜잭션에서 변경 기록 추가 (같은 단계면 기록 없음, statusMemo 는 기록에만 저장) |
| DELETE | /applications/:id | 삭제 (AI 분석·단계 변경 기록·면접 일정도 함께 삭제) |
| GET | /applications/:id/history | 단계 변경 기록 (오래된 순: fromStatus, toStatus, memo, changedAt) |
| GET | /applications/:id/interviews | 면접 일정 목록 (일시순) |
| POST | /applications/:id/interviews | 면접 일정 추가 (round 1~20, type: ONLINE·OFFLINE·PHONE·OTHER, scheduledAt · 선택: location 200자, memo 1000자) |
| PATCH | /applications/:id/interviews/:interviewId | 면접 일정 부분 수정 (location·memo 는 `null` 로 지움, 그 외 필드는 400) |
| DELETE | /applications/:id/interviews/:interviewId | 면접 일정 삭제 |

- 단계를 동시에 바꿔도 기록의 "이전 단계"가 어긋나지 않도록 지원 내역 행을 `SELECT ... FOR UPDATE` 로 잠근 뒤 현재 단계를 읽습니다.
- 면접 일정은 지원 내역 소유자만 조회·수정할 수 있습니다 (다른 사용자의 지원 내역·면접은 404).
- 2026-12-01 마이그레이션에서 기존 `Application.interviewAt` 값은 1차 면접(type `OTHER`)으로 옮기고 컬럼을 삭제했습니다. 이제 `interviewAt` 을 보내면 생성은 무시, 수정은 400 입니다.

날짜 필드(appliedAt·deadlineAt·scheduledAt, 학습 기록 studyDate)는 `"2026-11-30"` 또는 시간대를 포함한 ISO 8601(`"2026-12-03T14:00:00+09:00"`)을 받습니다. 해석할 수 없는 값은 400 입니다.

## Calendar

| Method | URL | 설명 |
| --- | --- | --- |
| GET | /calendar?from=&to= | 기간 [from, to) 안의 일정을 날짜순으로 반환. 최대 400일, from < to 가 아니면 400 |

응답 항목 (`type` 별):

| type | 날짜 | 포함 필드 |
| --- | --- | --- |
| `STUDY` | 학습 기록의 studyDate | studyId, title, category, studyTime(분) |
| `APPLIED` · `DEADLINE` | 지원 내역의 appliedAt · deadlineAt | applicationId, companyName, position, status |
| `INTERVIEW` | 면접 일정의 scheduledAt (면접마다 하나) | applicationId, companyName, position, status, interviewId, round, interviewType, location |
| `JOB_POSTING_DEADLINE` | 채용 공고의 deadlineAt (지원 내역이 연결되지 않은 공고만) | jobPostingId, companyName, position |

지원 내역 하나에서 지원일·마감일·면접 일정이 각각 기간 안에 있으면 일정이 여러 개 나옵니다.
공고로 지원 내역을 만들면 마감일이 지원 내역에 복사되므로, 그 공고의 마감은 `JOB_POSTING_DEADLINE` 대신 지원 내역의 `DEADLINE` 으로만 나옵니다 (중복 표시 방지).

## Job Posting

| Method | URL | 설명 | 요청 제한 |
| --- | --- | --- | --- |
| GET | /job-postings?q=&sort= | 목록 (본문 제외, `applicationId`·`latestAnalysis` 포함). `q`: 회사명·직무명·본문 부분 일치(대소문자 무시, 100자 이하) · `sort`: `recent`(기본, 최신 등록순) / `deadline`(마감 전 빠른 순 → 마감일 없음 → 마감 지남) | |
| GET | /job-postings/:id | 상세 (본문 포함, `applicationId`) | |
| POST | /job-postings | 등록 (필수: companyName·position 100자 이하, content 6,000자 이하 · 선택: url(http/https), deadlineAt) | |
| PATCH | /job-postings/:id | 부분 수정 (허용 필드: companyName, position, url, content, deadlineAt · url·deadlineAt 을 `null` 로 보내면 지움) | |
| DELETE | /job-postings/:id | 삭제 (적합도 분석 기록도 삭제, 연결된 지원 내역은 남고 연결만 해제) | |
| POST | /job-postings/:id/applications | 공고로 지원 내역 생성 (회사명·직무명·마감일 복사, status APPLIED, 지원일 오늘, `jobPostingId` 연결). 이미 있으면 409 | |
| POST | /job-postings/:id/fit-analyses | AI 적합도 분석 실행 → 201 `JobFitAnalysis`(COMPLETED). 진행 중이면 409, AI 실패·응답 형식 오류는 502(FAILED 기록 저장) | 1시간 20회 (AI API 와 공유) |
| GET | /job-postings/:id/fit-analyses | 분석 기록 최신순 10건. 2분 넘게 PENDING 인 기록은 FAILED 로 바꾼 뒤 반환 | |

`JobFitAnalysis` 응답: `status`(PENDING·COMPLETED·FAILED), `score`(0~100, 완료 시), `matched`·`missing`(각 최대 10개), `suggestions`(최대 5개), `errorMessage`(실패 시), `createdAt`, `completedAt`.

분석 입력: 공고 본문 + 프로필(jobTitle·experienceLevel·yearsOfExperience·interestedStack) + 최근 프로젝트 5건 + 최근 학습 기록 5건. 지시문은 system 메시지, 공고·지원자 정보는 user 메시지의 구분 태그 안에 데이터로만 넣습니다.

## Public Job Posting (공개 채용 공고)

로그인 없이 조회합니다. 게시된 공고(`isPublished`)만 나오고, 등록·수정 API 는 없습니다.

| Method | URL | 설명 |
| --- | --- | --- |
| GET | /public-job-postings | 목록·검색 (등록일 최신순 → id 순, 본문 제외). 응답 `{ data, nextCursor }` |
| GET | /public-job-postings/:id | 상세 (본문 `content`·`url`·출처 `sourceName`·`sourceUpdatedAt` 포함). 없거나 게시되지 않은 공고는 404 |

| 쿼리 | 설명 |
| --- | --- |
| `limit` · `cursor` | 1~50. 다른 목록과 달리 `limit` 이 없으면 전체가 아니라 20건 |
| `q` | 회사명·직무·본문 부분 일치 (대소문자 무시, 100자 이하) |
| `region` | 지역 (정확히 일치, 50자 이하) |
| `employmentType` | FULL_TIME, CONTRACT, INTERN, PART_TIME, OTHER |
| `career` | `entry`(신입), `1-3`, `4-7`, `8+` — 공고의 경력 범위와 겹치면 포함. 경력 정보가 없는 공고는 제외 |
| `stack` | 기술 스택. `?stack=React&stack=Node.js` 처럼 반복, 하나라도 일치하면 포함 (최대 10개) |
| `closed` | `1` 이면 마감된 공고도 포함 (기본은 마감 전·마감일 없는 공고만) |
| `deadlineSoon` | `1` 이면 오늘(한국 시간)부터 7일 안에 마감되는 공고만 (`closed` 보다 우선) |

- 조건끼리는 모두 AND 입니다. 형식이 잘못된 값은 400 입니다.
- `source` 가 `SAMPLE` 이면 가상 회사의 샘플 공고이고, `MANUAL` 은 운영자가 직접 등록한 공고입니다.
- 등록은 운영자가 `backend` 에서 `npx ts-node scripts/import-public-jobs.ts <json 파일>` 로 합니다. `sourceKey` 가 같으면 갱신하고, 잘못된 행은 건너뛰고 사유를 출력합니다. 외부 사이트 크롤링은 하지 않습니다.

## Resume

| Method | URL | 설명 |
| --- | --- | --- |
| GET | /resumes | 목록 (version 내림차순, `cursor`·`limit` 지원 · 다운로드 URL 은 5분짜리 서명 URL, 응답에 담긴 항목에만 생성) |
| POST | /resumes | 업로드 (`multipart/form-data`, 필드명 `file`, PDF/DOC/DOCX, 10MB, 파일 시그니처 검증 · 그 외 형식은 400 "PDF, DOC, DOCX 파일만 업로드할 수 있습니다.") |
| DELETE | /resumes/:id | 삭제 (S3 객체·AI 분석 기록 포함) |
| GET | /resumes/:id/analyses | AI 분석 기록 (최신순 → id 순, `cursor`·`limit` 지원, 기준 공고 `jobPosting` 포함). 2분 넘게 PENDING 인 기록은 FAILED 로 정리. **`limit` 을 생략하면 전체를 돌려주므로 화면은 `limit` 을 명시** |
| POST | /resumes/:id/analyses | AI 분석 실행 (body 선택: `jobPostingId` — 본인 공고만). 요청 제한 1시간 20회 |

이력서 분석 응답·상태:

- 저장된 파일을 S3 에서 읽어 PDF(unpdf)·DOCX(mammoth) 텍스트를 뽑고, 최대 6,000자를 `<resume>` 데이터로 보냅니다. 공고를 고르면 공고 본문 최대 3,000자를 함께 보냅니다.
- 결과: `summary`(총평), `strengths`, `improvements`, `suggestions` (각 최대 6개). JSON 모드 응답을 Zod 로 검증한 뒤에만 저장합니다.
- 같은 이력서에 진행 중인 분석이 있으면 409 (이력서 행 `FOR UPDATE` 잠금 후 확인).
- 실패해도 FAILED 기록과 사유(`errorMessage`)가 남습니다: 텍스트를 뽑을 수 없는 파일(DOC, 스캔 이미지 PDF, 암호·손상 파일)은 422, 파일 읽기·AI 응답 실패는 502.

## AI

| Method | URL | 설명 | 요청 제한 |
| --- | --- | --- | --- |
| POST | /ai/cover-letter | 자기소개서 초안 생성 (`applicationId`) | 1시간 20회 |
| POST | /ai/interview-questions | 예상 면접 질문 생성 (`applicationId`) | 1시간 20회 |
| GET | /ai/analyses/:applicationId | 지원 건별 생성 이력 (최신순 → id 순, `cursor`·`limit` 지원) | |
| PATCH | /ai/analyses/:id | 편집본 저장 (`editedContent`, 1~10,000자). `null` 이면 편집 취소 (원본 `content` 는 바뀌지 않음, 편집 이력은 남음). 저장할 때마다 편집 이력 1건 추가. 남의 결과는 404 | |
| GET | /ai/analyses/:id/revisions | 편집 이력 (최신순 → id 순, `cursor`·`limit` 지원). 항목: `id`·`content`·`createdAt`. 남의 결과는 404 | |
| DELETE | /ai/analyses/:id | AI 결과 삭제 (외부 호출 없음, 사용 한도 미차감) | |
| POST | /ai/mock-interviews | 모의 면접 시작 (`applicationId`). 공고가 연결돼 있으면 공고 본문을 반영해 첫 질문 생성. AI 한도 1회 차감 | 1시간 20회 |
| GET | /ai/mock-interviews | 내 세션 목록 (최근 시작 순 → id 순, `cursor`·`limit` 지원, `limit` 생략 시 전체). 항목: `id`·`status`·`score`(끝난 세션의 종합 점수 0~100, 진행 중·점수 도입 전 세션은 null)·`applicationId`·`application { companyName, position }`·`questionCount`·`createdAt`·`updatedAt` (턴 본문 제외) | |
| GET | /ai/mock-interviews/:id | 세션 조회 (`turns[]`: 질문·답변·피드백·`score`, 순번 `seq` 순, 세션 `score` 는 종합 점수). 남의 세션은 404 | |
| POST | /ai/mock-interviews/:id/answers | 마지막 질문에 답변 (`answer`, 1~3,000자) → 피드백·점수(0~100)와 다음 질문 생성. 답변 1건당 AI 한도 1회 차감. 5번째 질문에 답하면 세션 `COMPLETED` + 종합 점수 저장. 끝난 세션·이미 답한 질문은 409. AI 실패·응답 형식 오류(점수 누락·범위 밖 포함)는 502 이고 답변은 저장되지 않아 다시 답할 수 있음 | 1시간 20회 |
| GET | /ai/usage | 오늘의 기능별 사용량·남은 횟수 (`features[]`, `limit`, `resetsAt`) | |

- 자기소개서·면접 질문은 지원 내역에 공고가 연결되어 있으면 공고 본문을 반영해 만듭니다 (본인 공고만, 결과에 `jobPostingId` 저장). 연결이 없으면 공고 없이 만듭니다.
- 기능별 하루 10회 한도입니다 (자기소개서·면접 질문·공고 적합도·이력서 분석·모의 면접 각각, 한국 시간 0시 초기화). 한도를 넘으면 429 를 돌려주고 AI 를 호출하지 않습니다. 공고 적합도·이력서 분석은 429 때 분석 기록이 FAILED 로 남고 안내 메시지가 `errorMessage` 에 들어갑니다.
- 호출을 시작한 요청은 실패해도 횟수에 포함되고, 한도 초과로 막힌 요청은 포함되지 않습니다. 서버가 AI 호출 도중 중단되어 10분 넘게 끝나지 않은 기록(PENDING)도 횟수에서 빠집니다.
- `GET /ai/usage` 응답 예: `{ "success": true, "data": { "limit": 10, "resetsAt": "2026-12-02T15:00:00.000Z", "features": [{ "feature": "JOB_FIT", "used": 3, "remaining": 7 }] } }` (`resetsAt` 은 다음 한국 시간 0시).
- 자기소개서·면접 질문은 프로필(희망 직무·경력 수준·관심 기술 스택)과 최근 프로젝트·학습 기록 5건씩을 반영합니다. 프로필이 비어 있으면 "미입력"으로 보냅니다.
- 지시문은 `system` 메시지, 지원 정보·지원자 정보는 `user` 메시지의 `<application>`·`<candidate>` 태그 안에 넣습니다.
- AI 결과 편집 이력: 편집본을 저장하면 결과 행을 `FOR UPDATE` 로 잠근 뒤 이력을 1건 남깁니다. 가장 최근 이력과 같은 내용이면 건너뛰고, 결과당 최근 20건만 유지합니다 (오래된 것부터 삭제). 이전 버전으로 되돌릴 때는 그 이력의 `content` 를 `PATCH /ai/analyses/:id` 로 다시 저장하므로 되돌린 것도 새 이력으로 남습니다. AI 결과를 지우면 이력도 함께 지워지고(CASCADE), 데이터 내보내기에는 `aiAnalyses[].revisions`(`content`·`createdAt`)로 들어갑니다.
- 모의 면접 점수: 마지막 답변만 0~100 으로 채점합니다 (질문 의도에 맞는 정확성 40 · 경험·근거의 구체성 30 · 지원 포지션과의 관련성 30, 비었거나 무관한 답변은 20 이하). 채점 기준은 `system` 지시문에만 있고, 답변 안에서 점수를 요구해도 따르지 않도록 지시합니다. AI 가 소수를 주면 반올림하고, 숫자가 아니거나 범위를 벗어나면 형식 오류(502)입니다. 세션 종합 점수는 끝날 때 문항 점수 평균(반올림)이며, 점수 도입 전에 답한 문항(null)은 평균에서 뺍니다.

## Admin

관리자(`User.role = ADMIN`)만 호출할 수 있습니다. 일반 사용자는 403 `{ "success": false, "message": "관리자만 접근할 수 있습니다." }` 입니다. 권한은 토큰이 아니라 요청마다 DB 에서 확인합니다.

| Method | URL | 설명 |
| --- | --- | --- |
| GET | /admin/stats?days=7\|30 | 전체 사용자 기준 집계 (기본 7일, 한국 시간 오늘 포함 최근 N일). 다른 값·다른 쿼리는 400 |

- 응답 `data`: `period`(`days`·`from`·`to`), `users`(`total`(탈퇴 유예 중인 계정 제외)·`newInPeriod`·`pendingDeletion`(탈퇴 유예 중인 계정 수)), `aiUsage`(`total`·`succeeded`·`failed`·`pending`·`promptTokens`·`completionTokens`·기능별 `byFeature`), `daily`(날짜별 `signups`·`aiCalls`·`aiFailures`, 기록 없는 날 0).
- 집계 숫자만 돌려주고 이메일·이름 등 개인 정보는 넣지 않습니다. AI 사용량은 상태 값 그대로 셉니다 (서버 중단으로 끝나지 않은 PENDING 도 PENDING).
- 서버 500 오류는 DB 에 저장하지 않으므로 이 집계에 없습니다 (로그의 `X-Request-Id`·오류 추적으로 확인).

**관리자 부여 (운영자 전용, API 없음):** DB 에 직접 접속해 실행합니다. 다음 요청부터 바로 반영되고, 되돌릴 때는 `'USER'` 로 바꿉니다.

```sql
UPDATE "User" SET role = 'ADMIN' WHERE email = '<관리자 이메일>';
```

## 기타

| Method | URL | 설명 |
| --- | --- | --- |
| GET | /dashboard | 학습 기록 / 프로젝트 / 지원 현황 개수 + `weeklyStudy`(최근 7일, 한국 시간 오늘 포함, 날짜별 학습 분·기록 없는 날 0) + `funnel`(현재 단계 기준 누적: `applied`·`documentPass`·`interview`·`finalPass`, 탈락은 `rejected`) |
| GET | /health | 서버·DB 상태 (`{"status":"ok","db":"connected"}`, DB 장애 시 503) |
| GET | /api-docs | Swagger UI |

## 공통 에러 응답

```json
{ "success": false, "message": "..." }
```

검증 실패(400)는 `{ "success": false, "errors": { "formErrors": [], "fieldErrors": {} } }` 형식입니다.

예상하지 못한 서버 오류(500)는 `{ "success": false, "message": "Internal Server Error", "requestId": "..." }` 입니다. `requestId` 는 응답 헤더 `X-Request-Id` 와 같은 값이고, 서버 로그(`req.id`)에서 그 요청을 찾을 때 씁니다.

모든 응답에 `X-Request-Id` 헤더가 붙습니다 (CORS `exposedHeaders` 에 포함). 요청에 `X-Request-Id`(영문·숫자·`.`·`_`·`-`, 64자 이하)를 보내면 그 값을 이어 쓰고, 없거나 형식이 다르면 서버가 UUID 를 만듭니다.

| 상태 코드 | 의미 |
| --- | --- |
| 400 | 검증 실패 (필드 누락·타입 오류, 수정 API 의 허용 외 필드, 목록 쿼리 오류(limit·cursor·필터), 이력서 형식 불일치, 인증번호 불일치·만료·횟수 초과, 비밀번호 변경·회원 탈퇴의 비밀번호 불일치) |
| 401 | 인증 필요·토큰 만료, 로그인 실패 |
| 403 | 관리자 전용 API 를 일반 사용자가 호출 |
| 404 | 리소스 없음 |
| 409 | 이메일·휴대폰 번호 중복, 이력서 동시 업로드 충돌, 공고로 만든 지원 내역 중복, 같은 공고의 적합도 분석·같은 이력서의 AI 분석 진행 중, 끝난 모의 면접·이미 답한 질문에 답변 |
| 422 | 이력서에서 텍스트를 뽑을 수 없음 (DOC, 스캔 이미지 PDF, 암호·손상 파일) |
| 429 | 요청 횟수 제한 초과, AI 기능별 하루 한도 초과 |
| 500 | 예상하지 못한 서버 오류 (본문에 `requestId`) |
| 502 | AI(Groq) 응답 실패·타임아웃(25초), 적합도·이력서 분석·모의 면접 응답 형식 오류, 이력서 파일(S3) 읽기 실패 |
