# Architecture

![Architecture](./images/architecture.png)

## 요청 흐름

```
Browser ──HTTPS──▶ Nginx (frontend 컨테이너, 443)
                    ├─ 정적 파일 (React 빌드 결과, SPA fallback)
                    └─ /api/*  ──▶ backend:3000  (/api 프리픽스 제거 후 전달)
                                    │
             route → [rateLimit] → authenticate → validate(Zod) → controller → service → Prisma ─▶ PostgreSQL (RDS)
                                                                                     ├─▶ S3 (이력서, 서명 URL)
                                                                                     ├─▶ Groq (AI, 25초 타임아웃 · 재시도 1회)
                                                                                     ├─▶ Resend (비밀번호 재설정 메일)
                                                                                     └─▶ Solapi (아이디 찾기 SMS)
```

- 계층: `route`(경로·미들웨어 조합, Swagger 주석) → `controller`(요청/응답만) → `service`(비즈니스 로직 + Prisma 쿼리, 소유권 확인)
- 에러: 예상 가능한 실패는 `AppError(message, status)` → `errorHandler` 가 상태 코드로 응답, 그 외는 500 + pino 로그 + 오류 추적 연결 지점(`config/errorReporter.ts`, 지금은 등록된 서비스 없음)
- 로그: pino (운영은 한 줄 JSON·ISO 시각·`service` 필드, 개발은 pino-pretty). 요청마다 `X-Request-Id`(앞단 값 이어 쓰기 또는 UUID)를 `req.id` 로 남기고 응답 헤더로 돌려줌. 5xx 는 error·4xx 는 warn. 쿠키·인증 헤더·`set-cookie` 는 `[REDACTED]`
- 프로세스 오류: `unhandledRejection`·`uncaughtException` 은 fatal 로그 + 오류 추적 후 graceful shutdown(종료 코드 1) → 컨테이너 재시작 정책이 다시 띄움
- 인증: httpOnly 쿠키(Access 1시간 / Refresh 30일), Refresh 는 `tokenVersion` 으로 서버 측 무효화
- 소셜 로그인: Google·GitHub·카카오 OAuth 2.0 인가 코드 흐름을 백엔드가 처리 (state 서명 쿠키 대조 → 토큰 교환·프로필 조회 → 같은 토큰 쿠키 발급). 제공자 어댑터는 `services/oauth/providers.ts`, 로컬·테스트는 가짜 제공자(`OAUTH_MOCK=true`, 운영 제외). 제공자 앱 콜백 주소는 `https://<도메인>/api/auth/oauth/<provider>/callback` (실제 제공자는 앱 등록 전, 미검증)
- 정기 작업: 별도 작업 큐 없이 서버 프로세스 안 타이머로 탈퇴 유예(30일)가 지난 계정을 삭제 (시작 1분 뒤 한 번, 이후 하루 1번, `accountDeletion.service.ts`). D-1 리마인더(`reminder.service.ts`)는 발송 대상 조회·중복 방지까지만 있고 스케줄러와 실제 메일 발송은 연결 전
- 공개 데이터: `/public-job-postings` 는 `authenticate` 없이 게시된 공고만 조회. 데이터는 운영자가 스크립트로 등록
- 동시 요청: 공고로 지원 내역 만들기·적합도 분석 요청은 트랜잭션 안에서 공고 행을 `SELECT ... FOR UPDATE` 로 잠가 중복 생성을 막는다 (409)

## AI 호출

| 기능 | 입력 | 저장 |
| --- | --- | --- |
| 자기소개서·면접 질문 (`/ai`) | 지원 내역 + 프로젝트·학습 기록 5건 | `AiAnalysis` (텍스트, 누적) |
| 공고 적합도 (`/job-postings/:id/fit-analyses`) | 공고 본문 + 프로필·프로젝트·학습 기록 5건 | `JobFitAnalysis` (점수·목록, PENDING → COMPLETED/FAILED) |
| 이력서 분석 (`/resumes/:id/analyses`) | S3 이력서에서 뽑은 텍스트(최대 6,000자) + 선택한 공고 본문(최대 3,000자) | `ResumeAnalysis` (총평·목록, PENDING → COMPLETED/FAILED) |
| 모의 면접 (`/ai/mock-interviews`) | 지원 내역(연결된 공고 본문 포함) + 프로필·프로젝트·학습 기록 + 이전 질문·답변 | `MockInterviewSession`·`MockInterviewTurn` (질문·답변·피드백·점수, 최대 5문항) |
| 사용량 한도 (모든 AI 기능) | 기능별 하루 10회 (한국 시간 0시 초기화) | `AiUsage` (호출 시도별 행, 결과·토큰 수. 10분 넘은 PENDING 은 집계 제외) |

- 적합도 분석은 지시문을 `system`, 공고·지원자 정보를 `user` 메시지의 구분 태그 안에 넣고 JSON 모드 응답을 Zod 로 검증한 뒤 저장한다
- 요청 안에서 끝낸다(최대 약 50초, Nginx 60초 이내). 별도 작업 큐가 없으므로 서버가 중간에 내려가 `PENDING` 으로 남은 기록은 2분 뒤 조회·요청 시 `FAILED` 로 정리
- AI 요청 제한은 IP 기준 1시간 20회 (자기소개서·면접 질문·적합도·이력서 분석·모의 면접 공유)

## 인프라

| 구성 요소 | 내용 |
| --- | --- |
| EC2 (Ubuntu) | `docker-compose.yml` 로 frontend(Nginx) · backend(Express) 컨테이너 실행 |
| RDS (PostgreSQL) | private subnet — EC2 에서만 접근 |
| S3 | 이력서 저장, 퍼블릭 액세스 차단, 다운로드는 5분 서명 URL. 회원 탈퇴 시 DB 커밋 뒤 삭제 (실패는 로그만) |
| Let's Encrypt | 인증서는 Docker volume 에 저장, Nginx 가 SSL 종료 — [SSL.md](./SSL.md) |
| Docker Hub | backend / frontend 이미지 저장소 |

백엔드 컨테이너는 non-root(`node`)로 실행되고, `CMD ["node", "dist/server.js"]` 로 서버만 띄웁니다 (node 가 PID 1 이라 `docker stop` 의 SIGTERM 으로 graceful shutdown). 마이그레이션은 같은 이미지의 `migrate` 서비스(`profiles`)로 배포 단계에서 서버 교체 전에 한 번 적용합니다.

## CI/CD

```
PR → dev·main, push → dev : ci.yml     — backend(audit·tsc·test·커버리지) / frontend(audit·tsc·lint·test·커버리지·build) / e2e(Playwright, 테스트 DB + 가짜 Groq)
push → main               : deploy.yml — ci.yml 호출(같은 커밋) 통과 → Docker 이미지 빌드·푸시(latest + SHA) → (SSH) EC2 deploy-image.sh SHA (pull → migrate → up)
```

- 작업 브랜치 → `dev` → `main`. `main` 머지는 자동 배포 (2026-11-28 부터 AWS 비용 문제로 운영 배포 보류, `dev` 까지만 머지)
- 커버리지 기준: backend `services/`, frontend `api/`·`hooks/` 80%
- 롤백: EC2 에서 `bash scripts/deploy-image.sh --list` 로 직전 SHA 확인 → `bash scripts/deploy-image.sh --rollback <SHA>`. 마이그레이션 없이 이미지만 되돌리며 DB 는 되돌리지 않는다 (호환되지 않는 마이그레이션은 TODO H-8)
- 현재 SSH 배포 단계는 EC2 보안그룹을 관리자 IP로 제한한 뒤 동작하지 않아 수동 배포 중 (OIDC + SSM 전환 예정)

## 로컬 개발

```
docker-compose.dev.yml (PostgreSQL 16) ◀── backend (npm run dev:local, :3000) ◀── frontend (Vite, :5173)
```

환경 변수는 `backend/.env.example`, `frontend/.env.example` 참고. 실행 절차는 README "실행 방법".
