# ERD

![ERD](./images/erd.png)

> 그림은 핵심 모델만 그린 요약도입니다. 전체 모델은 아래 표와 [README 의 ERD](../README.md#erd)를 봅니다.

> 기준: `backend/src/prisma/schema.prisma`. 테이블·컬럼 이름은 Prisma 기본값 그대로(PascalCase 테이블, camelCase 컬럼)입니다.
> 모든 `id` 는 UUID, 모든 사용자 데이터는 `userId` 로 소유자를 가집니다 (지원 내역에 딸린 단계 변경 기록·면접 일정은 지원 내역의 `userId` 로 확인).

## User

| Column | Type | Description |
| --- | --- | --- |
| id | String (PK) | 사용자 ID |
| email | String (unique) | 로그인 이메일 |
| password | String? | bcrypt 해시. 소셜 로그인으로만 가입한 사용자는 null (비밀번호 로그인 불가, 프로필에서 설정 가능) |
| name | String | 이름 |
| nickname | String | 닉네임 |
| jobTitle | String? | 희망 직무 |
| experienceLevel | Enum? | STUDENT, JOB_SEEKER, NEW_DEVELOPER, JUNIOR_DEVELOPER, EXPERIENCED_DEVELOPER |
| yearsOfExperience | Int? | 경력 연차 |
| interestedStack | String[] | 관심 기술 (기본 `[]`) |
| reminderEnabled | Boolean | 마감일·면접 D-1 리마인더 수신 (opt-in, 기본 `false`) |
| phone | String? (unique) | 휴대폰 번호 — 아이디 찾기용 |
| phoneVerificationCode | String? | 아이디 찾기 인증번호 (6자리) |
| phoneVerificationCodeExpiresAt | DateTime? | 인증번호 만료 시각 (발급 후 5분) |
| phoneVerificationAttempts | Int | 인증번호 검증 시도 횟수 (기본 0, 5회 도달 시 코드 폐기, 재발급 시 0) |
| passwordResetToken | String? (unique) | 비밀번호 재설정 토큰 (1회용) |
| passwordResetTokenExpiresAt | DateTime? | 재설정 토큰 만료 시각 (1시간) |
| tokenVersion | Int | Refresh Token 버전 (기본 0). 로그아웃·비밀번호 재설정·탈퇴 신청·복구 시 +1 → 이전 Refresh Token 전부 무효 |
| role | Enum | USER, ADMIN (기본 `USER`). 관리자 화면(`GET /admin/stats`) 접근 권한. 인증 때마다 DB 에서 읽으므로 바꾸면 바로 반영. API·화면으로는 바꿀 수 없고 운영자가 DB 에서 직접 변경 |
| deletedAt | DateTime? (index) | 탈퇴 신청 시각. null 이면 정상 계정, 값이 있으면 30일 유예 중 (로그인하면 복구 확인, 지나면 삭제 작업이 계정을 지움) |
| createdAt / updatedAt | DateTime | 생성일 / 수정일 |

---

## Study

학습 기록

| Column | Type | Description |
| --- | --- | --- |
| id | String (PK) | 학습 기록 ID |
| userId | String (FK → User) | 작성자 |
| title | String | 제목 |
| content | String | 내용 |
| category | String | 카테고리 |
| studyTime | Int | 학습 시간 (분) |
| studyDate | DateTime | 학습 날짜 |
| createdAt / updatedAt | DateTime | 생성일 / 수정일 |

인덱스: `(userId, studyDate, id)` (목록: 학습 날짜 최신순 cursor 페이지네이션)

---

## Project

| Column | Type | Description |
| --- | --- | --- |
| id | String (PK) | 프로젝트 ID |
| userId | String (FK → User) | 작성자 |
| title | String | 프로젝트명 |
| description | String | 설명 |
| githubUrl | String? | GitHub 주소 |
| deployUrl | String? | 배포 주소 |
| githubRepoId | String? | GitHub 저장소에서 가져온 프로젝트의 저장소 숫자 ID (문자열). 직접 만든 프로젝트는 null |
| techStack | String[] | 기술 스택 (입력은 콤마 구분 문자열, 서버에서 배열로 변환) |
| createdAt / updatedAt | DateTime | 생성일 / 수정일 |

인덱스: `(userId, createdAt, id)` (목록: 등록일 최신순 cursor 페이지네이션)
유니크: `(userId, githubRepoId)` — 같은 저장소는 한 번만 가져온다 (null 은 여러 개 허용)

---

## Application

지원 현황

| Column | Type | Description |
| --- | --- | --- |
| id | String (PK) | 지원 ID |
| userId | String (FK → User) | 작성자 |
| companyName | String | 회사명 |
| position | String | 지원 포지션 |
| status | Enum | APPLIED, DOCUMENT_PASS, INTERVIEW, FINAL_PASS, REJECTED |
| appliedAt | DateTime | 지원일 |
| deadlineAt | DateTime? | 공고 마감일 (캘린더 표시용, 선택) |
| memo | String? | 메모 |
| jobPostingId | String? (FK → JobPosting, **ON DELETE SET NULL**) | 공고에서 만든 지원 내역이면 원본 공고 |
| createdAt / updatedAt | DateTime | 생성일 / 수정일 |

인덱스: `(jobPostingId)`, `(userId, appliedAt, id)` (목록: 지원일 최신순 cursor 페이지네이션)

면접 일시는 `Interview` 테이블로 옮겼습니다 (2026-12-01, 기존 `interviewAt` 값은 1차 면접으로 이관 후 컬럼 삭제).

---

## ApplicationStatusHistory

지원 내역 단계 변경 기록 (지원 내역 생성 시 첫 행, 단계가 바뀔 때마다 한 행)

| Column | Type | Description |
| --- | --- | --- |
| id | String (PK) | 기록 ID |
| applicationId | String (FK → Application, **ON DELETE CASCADE**) | 지원 내역 |
| fromStatus | Enum? | 이전 단계 (최초 기록이면 null) |
| toStatus | Enum | 바뀐 단계 |
| memo | String? | 단계 변경 메모 (500자 이하) |
| changedAt | DateTime | 변경 시각 |

인덱스: `(applicationId, changedAt)`. 마이그레이션 전부터 있던 지원 내역은 현재 단계를 첫 기록으로 넣었습니다 (changedAt = 마지막 수정 시각, 메모 "단계 기록 기능 도입 전 마지막 단계").

---

## Interview

면접 일정 (지원 내역 하나에 여러 건)

| Column | Type | Description |
| --- | --- | --- |
| id | String (PK) | 면접 ID |
| applicationId | String (FK → Application, **ON DELETE CASCADE**) | 지원 내역 |
| round | Int | 면접 차수 (1~20) |
| type | Enum | ONLINE, OFFLINE, PHONE, OTHER |
| scheduledAt | DateTime | 면접 일시 |
| location | String? | 장소 (200자 이하) |
| memo | String? | 메모 (1000자 이하) |
| createdAt / updatedAt | DateTime | 생성일 / 수정일 |

인덱스: `(applicationId, scheduledAt)`, `(scheduledAt)` (캘린더 기간 조회)

---

## JobPosting

사용자가 직접 등록한 관심 채용 공고

| Column | Type | Description |
| --- | --- | --- |
| id | String (PK) | 공고 ID |
| userId | String (FK → User, ON DELETE CASCADE) | 등록한 사용자 |
| companyName | String | 회사명 (100자 이하, 요청 검증) |
| position | String | 직무명 (100자 이하) |
| url | String? | 공고 URL (http/https 만) |
| content | String | 공고 본문 (6,000자 이하) |
| deadlineAt | DateTime? | 마감일 (캘린더 표시용, 선택) |
| createdAt / updatedAt | DateTime | 생성일 / 수정일 |

인덱스: `(userId, createdAt)`, `(userId, deadlineAt)`

---

## JobFitAnalysis

공고 대비 AI 적합도 분석 (요청마다 한 행, 최신 행을 결과로 표시)

| Column | Type | Description |
| --- | --- | --- |
| id | String (PK) | 분석 ID |
| userId | String (FK → User, ON DELETE CASCADE) | 요청한 사용자 |
| jobPostingId | String (FK → JobPosting, **ON DELETE CASCADE**) | 대상 공고 |
| status | Enum | PENDING, COMPLETED, FAILED |
| score | Int? | 적합도 0~100 (완료 시) |
| matched / missing / suggestions | String[] | 일치 역량 / 부족 역량 / 보완 제안 |
| errorMessage | String? | 실패 시 사용자에게 보여줄 메시지 (외부 API 원문 오류는 저장하지 않음) |
| createdAt | DateTime | 요청 시각 (2분 넘게 PENDING 이면 실패로 정리) |
| completedAt | DateTime? | 완료·실패 시각 |

인덱스: `(jobPostingId, createdAt)`

---

## Resume

| Column | Type | Description |
| --- | --- | --- |
| id | String (PK) | 이력서 ID |
| userId | String (FK → User) | 업로드한 사용자 |
| fileName | String | 원본 파일명 |
| fileUrl | String | S3 객체 주소 (조회 시 5분 서명 URL 로 바꿔서 응답) |
| version | Int | 사용자별 버전 (업로드마다 최대값 + 1) |
| createdAt | DateTime | 업로드일 |

제약: `@@unique([userId, version])` — 동시 업로드로 같은 버전이 생기지 않도록 DB 에서 보장 (충돌 시 서버가 버전을 다시 계산해 재시도).

---

## ResumeAnalysis

이력서 AI 분석 (요청마다 한 행, 최신 행을 결과로 표시)

| Column | Type | Description |
| --- | --- | --- |
| id | String (PK) | 분석 ID |
| userId | String (FK → User, ON DELETE CASCADE) | 요청한 사용자 |
| resumeId | String (FK → Resume, **ON DELETE CASCADE**) | 대상 이력서 (버전) |
| jobPostingId | String? (FK → JobPosting, **ON DELETE SET NULL**) | 기준 공고 (선택) |
| status | Enum | PENDING, COMPLETED, FAILED |
| summary | String? | 총평 (완료 시) |
| strengths / improvements / suggestions | String[] | 강점 / 보완이 필요한 부분 / 추천 수정 사항 |
| errorMessage | String? | 실패 시 사용자에게 보여줄 사유 (라이브러리·외부 API 원문 오류는 저장하지 않음) |
| createdAt | DateTime | 요청 시각 (2분 넘게 PENDING 이면 실패로 정리) |
| completedAt | DateTime? | 완료·실패 시각 |

인덱스: `(resumeId, createdAt, id)` (목록: 분석 기록 최신순 cursor 페이지네이션), `(jobPostingId)`

---

## AiAnalysis

AI 생성 결과 (덮어쓰지 않고 누적). `content` 는 AI 원본이고 사용자 편집은 `editedContent` 에 따로 둡니다 (원본 보존).

| Column | Type | Description |
| --- | --- | --- |
| id | String (PK) | 분석 ID |
| userId | String (FK → User) | 요청한 사용자 |
| applicationId | String (FK → Application, **ON DELETE CASCADE**) | 대상 지원 건 |
| jobPostingId | String? (FK → JobPosting, **ON DELETE SET NULL**) | 생성할 때 반영한 공고 (지원에 공고가 연결된 경우에만) |
| type | Enum | COVER_LETTER, INTERVIEW_QUESTIONS |
| content | String | 생성 결과 원본 (수정하지 않음) |
| editedContent | String? | 사용자 편집본 (없으면 null → 원본 표시) |
| editedAt | DateTime? | 편집 시각 (편집을 지우면 null) |
| createdAt | DateTime | 생성일 |

---

## AiAnalysisRevision

AI 결과 편집 이력. 편집본을 저장할 때마다 1건 남깁니다 (가장 최근 이력과 같은 내용이면 건너뜀, 결과당 최근 20건 유지, 편집 취소해도 남김). 마이그레이션 때 기존 편집본은 `editedAt` 시각으로 첫 이력에 옮겼습니다.

| Column | Type | Description |
| --- | --- | --- |
| id | String (PK) | 이력 ID |
| analysisId | String (FK → AiAnalysis, **ON DELETE CASCADE**) | 대상 AI 결과 |
| content | String | 저장한 편집본 |
| createdAt | DateTime | 저장 시각 |

인덱스: `(analysisId, createdAt, id)` (목록: 최신순 cursor 페이지네이션)

---

## ReminderDispatch

리마인더 발송 기록. 같은 일정은 한 번만 보내도록 `(userId, kind, targetId, targetAt)` 를 유일 제약으로 둡니다. 발송이 실패하면 기록을 지워 다음 실행에서 다시 보냅니다. 실발송은 아직 없고 로컬 mock 발송만 기록합니다 (P2-8 이후 연결).

| Column | Type | Description |
| --- | --- | --- |
| id | String (PK) | 기록 ID |
| userId | String (FK → User, **ON DELETE CASCADE**) | 수신 사용자 |
| kind | Enum | DEADLINE (지원 마감), INTERVIEW (면접) |
| targetId | String | 지원 내역 ID (DEADLINE) 또는 면접 ID (INTERVIEW) |
| targetAt | DateTime | 발송 대상 일정 시각 (면접 시각을 바꾸면 새 일정으로 다시 보낼 수 있음) |
| sentAt | DateTime | 기록 시각 |

유일 제약: `(userId, kind, targetId, targetAt)`

## AiUsage

AI 호출 시도 기록 (기능별 일일 한도 집계용). 외부 AI 호출을 시작한 요청만 한 행으로 남기며, 한도 초과로 막힌 요청은 남기지 않습니다. 서버 중단으로 10분 넘게 PENDING 에 머문 행은 집계에서 빠집니다.

| Column | Type | Description |
| --- | --- | --- |
| id | String (PK) | 기록 ID |
| userId | String (FK → User, **ON DELETE CASCADE**) | 요청한 사용자 |
| feature | Enum | COVER_LETTER, INTERVIEW_QUESTIONS, JOB_FIT, RESUME_ANALYSIS, MOCK_INTERVIEW |
| status | Enum | PENDING, SUCCEEDED, FAILED (실패도 횟수에 포함, 10분 넘은 PENDING 은 집계 제외·상태는 그대로) |
| promptTokens | Int? | 성공 응답의 입력 토큰 수 (응답에 없으면 null) |
| completionTokens | Int? | 성공 응답의 출력 토큰 수 (응답에 없으면 null) |
| createdAt | DateTime | 호출 시도 시각 (한국 시간 0시 기준으로 하루를 셈) |
| completedAt | DateTime? | 결과 기록 시각 |

인덱스: `(userId, feature, createdAt)`

---

## UserConsent

약관·개인정보처리방침 동의 기록. 가입 때 현재 버전 두 행을 사용자와 함께 만들고, 문서 버전이 바뀌면 재동의 때 새 버전 행을 추가합니다 (이전 버전 행은 남김).

| Column | Type | Description |
| --- | --- | --- |
| id | String (PK) | 기록 ID |
| type | Enum | TERMS (이용약관), PRIVACY (개인정보처리방침) |
| version | String | 동의한 문서 버전 (`config/legal.ts`) |
| agreedAt | DateTime | 동의 시각 |
| userId | String (FK → User, **ON DELETE CASCADE**) | 동의한 사용자 |

유일 제약: `(userId, type, version)`

---

## OAuthAccount

소셜 로그인 연결 (D2). 제공자가 확인한 이메일로 기존 계정에 자동 연결하거나, 소셜 가입 때 사용자와 함께 만듭니다.

| Column | Type | Description |
| --- | --- | --- |
| id | String (PK) | 연결 ID |
| provider | Enum | GOOGLE, GITHUB, KAKAO |
| providerAccountId | String | 제공자의 사용자 고유 ID (로그인 때 이 값으로 찾는다, 응답·내보내기에는 넣지 않음) |
| email | String? | 연결할 때 제공자가 준 이메일 (표시용) |
| createdAt | DateTime | 연결 시각 |
| userId | String (FK → User, **ON DELETE CASCADE**) | 연결된 사용자 |

유일 제약: `(provider, providerAccountId)` — 제공자 계정 하나는 사용자 한 명에게만, `(userId, provider)` — 사용자는 제공자마다 계정 하나만

---

## MockInterviewSession

모의 면접 세션. 질문·답변·피드백·점수는 턴(`MockInterviewTurn`)에 쌓습니다. 사용자·지원 내역 삭제 시 함께 삭제됩니다 (CASCADE).

| Column | Type | Description |
| --- | --- | --- |
| id | String (PK) | 세션 ID |
| status | Enum | IN_PROGRESS, COMPLETED (마지막 질문에 답하면 COMPLETED) |
| score | Int? | 종합 점수 0~100. 끝날 때 문항 점수 평균(반올림, null 문항 제외)으로 저장. 진행 중·점수 도입 전 세션은 null |
| userId | String (FK → User, **ON DELETE CASCADE**) | 소유자 |
| applicationId | String (FK → Application, **ON DELETE CASCADE**) | 대상 지원 내역 |
| createdAt / updatedAt | DateTime | 생성·수정 시각 |

인덱스: `(userId, createdAt, id)`

## MockInterviewTurn

모의 면접의 질문 한 개와 그 답변·피드백·점수. `answer` 는 답변 전에는 null 이고, 답변 저장 시 한 번만 채웁니다 (`answer IS NULL` 조건으로 잠가 중복 제출을 막음).

| Column | Type | Description |
| --- | --- | --- |
| id | String (PK) | 턴 ID |
| seq | Int | 질문 순번 (1부터) |
| question | String | 질문 |
| answer | String? | 지원자 답변 (답변 전 null) |
| feedback | String? | AI 피드백 |
| score | Int? | 답변 점수 0~100 (AI 채점, 피드백과 함께 저장). 답변 전·점수 도입 전 답변은 null |
| createdAt | DateTime | 생성 시각 |
| sessionId | String (FK → MockInterviewSession, **ON DELETE CASCADE**) | 세션 |

유일 제약: `(sessionId, seq)`

---

## PublicJobPosting

로그인 없이 보는 공개 채용 공고. 사용자와 연결되지 않으며, 사용자가 직접 등록하는 `JobPosting` 과 별개입니다. 운영자가 가져오기 스크립트(`backend/scripts/import-public-jobs.ts`)로만 넣습니다.

| Column | Type | Description |
| --- | --- | --- |
| id | String (PK) | 공고 ID |
| sourceKey | String (unique) | 가져오기 중복 방지 키 (같은 키는 갱신, 새 키는 생성) |
| source | Enum | SAMPLE (가상 회사 샘플), MANUAL (운영자 직접 등록) |
| sourceName | String? | 출처 이름 |
| sourceUpdatedAt | DateTime? | 출처 갱신일 |
| companyName | String | 회사명 |
| position | String | 직무명 |
| url | String? | 원문 주소 (http/https) |
| content | String | 공고 본문 (6,000자 이하) |
| region | String? | 지역 |
| employmentType | Enum? | FULL_TIME, CONTRACT, INTERN, PART_TIME, OTHER |
| careerMin / careerMax | Int? | 경력 범위(년). `careerMax` 가 null 이면 상한 없음, 신입은 0~0 |
| techStacks | String[] | 기술 스택 (기본 `[]`) |
| deadlineAt | DateTime? | 마감일 |
| isPublished | Boolean | 게시 여부 (기본 `true`). false 면 목록·상세에서 숨김 |
| createdAt / updatedAt | DateTime | 생성일 / 수정일 |

인덱스: `(isPublished, createdAt, id)` (목록: 최신순 cursor 페이지네이션), `(isPublished, deadlineAt)`

---

## Relationships

```
User (1)
├── Study (N)
├── Project (N)
├── Application (N)
│   ├── AiAnalysis (N)   ← Application 삭제 시 함께 삭제 (CASCADE)
│   │   └── AiAnalysisRevision (N) ← 편집 이력, AiAnalysis 삭제 시 함께 삭제 (CASCADE)
│   ├── ApplicationStatusHistory (N) ← 단계 변경 기록 (CASCADE)
│   ├── Interview (N)    ← 면접 일정 (CASCADE)
│   └── MockInterviewSession (N) ← 대상 지원 내역 (CASCADE)
├── JobPosting (N)
│   ├── Application (0..N) ← JobPosting 삭제 시 연결만 해제 (SET NULL), 서비스에서 공고당 1건으로 제한
│   └── JobFitAnalysis (N) ← JobPosting 삭제 시 함께 삭제 (CASCADE)
├── Resume (N)           ← (userId, version) unique
│   └── ResumeAnalysis (N) ← Resume 삭제 시 함께 삭제 (CASCADE), 기준 공고(JobPosting) 삭제 시 연결만 해제 (SET NULL)
├── AiUsage (N)          ← 기능별 일일 한도 집계용 (CASCADE)
├── ReminderDispatch (N) ← 리마인더 발송 기록 (CASCADE, 유일 제약)
├── UserConsent (N)      ← 약관·방침 버전별 동의 기록 (CASCADE, (userId, type, version) 유일)
├── OAuthAccount (N)     ← 소셜 로그인 연결 (CASCADE, (provider, providerAccountId)·(userId, provider) 유일)
├── MockInterviewSession (N) ← 모의 면접 세션 (CASCADE)
│   └── MockInterviewTurn (N) ← 세션 삭제 시 함께 삭제 (CASCADE, (sessionId, seq) 유일)
└── AiAnalysis (N)

PublicJobPosting         ← 다른 모델과 관계 없음 (공개 데이터)
```

- 기존 모델(`Study`·`Project`·`Application`·`Resume`·`AiAnalysis`)의 `User` FK 는 `onDelete` 미지정(기본 RESTRICT)입니다. 회원 탈퇴(`DELETE /auth/me`)는 `deletedAt` 만 기록하고(30일 유예), 유예가 지난 계정을 지우는 삭제 작업(`accountDeletion.service.ts`)이 FK 를 바꾸지 않고 한 트랜잭션 안에 사용자 행을 `FOR UPDATE` 로 잠근 뒤 유예가 끝났는지 다시 확인하고 `AiAnalysis`(편집 이력 CASCADE) → `Application`(단계 기록·면접 CASCADE) → `Study` → `Project` → `Resume`(분석 기록 CASCADE) → `User`(`JobPosting`·`JobFitAnalysis`·`ResumeAnalysis`·`AiUsage` CASCADE) 순서로 지웁니다. 이력서 S3 파일은 커밋 뒤에 지우고 실패는 로그로 남깁니다 ([API.md](./API.md#auth)).
