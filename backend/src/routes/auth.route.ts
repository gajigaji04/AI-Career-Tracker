import { Router } from "express";
import * as authController from "../controllers/auth.controller";
import { authenticate } from "../middlewares/auth.middleware";
import { validate } from "../middlewares/validate.middleware";
import { authLimiter } from "../middlewares/rateLimit.middleware";
import {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  findEmailRequestSchema,
  findEmailVerifySchema,
  updateProfileSchema,
  changePasswordSchema,
  deleteAccountSchema,
  consentSchema,
} from "../validations/auth.validation";

const router = Router();

/**
 * @swagger
 * tags:
 *   name: Auth
 *   description: 인증 관련 API
 */

/**
 * @swagger
 * /auth/register:
 *   post:
 *     summary: 회원가입
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *               - password
 *               - agreeTerms
 *               - agreePrivacy
 *             properties:
 *               email:
 *                 type: string
 *                 example: user@example.com
 *               password:
 *                 type: string
 *                 example: password123
 *               agreeTerms:
 *                 type: boolean
 *                 enum: [true]
 *                 description: 이용약관 동의 (필수, 현재 버전으로 기록)
 *               agreePrivacy:
 *                 type: boolean
 *                 enum: [true]
 *                 description: 개인정보처리방침 동의 (필수, 현재 버전으로 기록)
 *     responses:
 *       201:
 *         description: 회원가입 성공
 *       400:
 *         description: 잘못된 요청 (필수 동의 누락 포함)
 *       409:
 *         description: 이미 사용 중인 이메일 또는 휴대폰 번호
 */
router.post("/register", authLimiter, validate(registerSchema), authController.register);

/**
 * @swagger
 * /auth/login:
 *   post:
 *     summary: 로그인
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *               - password
 *             properties:
 *               email:
 *                 type: string
 *                 example: user@example.com
 *               password:
 *                 type: string
 *                 example: password123
 *     responses:
 *       200:
 *         description: |
 *           로그인 성공 (토큰 쿠키 발급, `data.user`).
 *           탈퇴 유예 중인 계정이면 토큰 쿠키 대신 복구 확인 쿠키(10분)를 발급하고
 *           `data.restoreRequired: true`·`data.deletionScheduledAt` 을 돌려줍니다 (`POST /auth/restore` 로 복구).
 *       400:
 *         description: 잘못된 요청 (이메일 형식 오류, 필드 누락)
 *       401:
 *         description: 이메일 또는 비밀번호 불일치 (계정 존재 여부와 무관하게 동일 응답, 유예 기간이 지난 탈퇴 계정 포함)
 */
router.post("/login", authLimiter, validate(loginSchema), authController.login);

/**
 * @swagger
 * /auth/restore:
 *   get:
 *     summary: 탈퇴 유예 계정 복구 확인 정보
 *     description: 로그인·소셜 로그인에서 받은 복구 확인 쿠키로 이메일과 삭제 예정 시각을 돌려줍니다.
 *     tags: [Auth]
 *     responses:
 *       200:
 *         description: 복구 확인 정보
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data: { email: "user@example.com", deletionScheduledAt: "2027-01-19T03:00:00.000Z" }
 *       404:
 *         description: 복구 확인 쿠키가 없거나 만료됨, 또는 복구할 수 없는 계정
 *   post:
 *     summary: 탈퇴 유예 계정 복구
 *     description: 복구 확인 쿠키로 탈퇴 신청을 취소하고 로그인합니다 (토큰 쿠키 발급). 탈퇴 때 지운 휴대폰 번호는 복구되지 않습니다. 요청 제한(15분 10회)이 적용됩니다.
 *     tags: [Auth]
 *     responses:
 *       200:
 *         description: 복구 후 로그인 (`data.user`)
 *       400:
 *         description: 복구 확인 쿠키가 없거나 만료됨, 이미 복구됐거나 유예 기간이 지남
 *       429:
 *         description: 요청 제한 초과
 *   delete:
 *     summary: 복구하지 않고 돌아가기
 *     description: 복구 확인 쿠키만 지웁니다. 계정은 계속 탈퇴 유예 상태입니다.
 *     tags: [Auth]
 *     responses:
 *       200:
 *         description: 쿠키 삭제
 */
router.get("/restore", authController.getRestore);
router.post("/restore", authLimiter, authController.restore);
router.delete("/restore", authController.cancelRestore);

/**
 * @swagger
 * /auth/refresh:
 *   post:
 *     summary: Access Token 재발급
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - refreshToken
 *             properties:
 *               refreshToken:
 *                 type: string
 *     responses:
 *       200:
 *         description: 새 Access Token 반환
 *       401:
 *         description: 유효하지 않은 리프레시 토큰
 */
router.post("/refresh", authController.refresh);

/**
 * @swagger
 * /auth/logout:
 *   post:
 *     summary: 로그아웃
 *     description: 리프레시 토큰 쿠키가 있으면 해당 사용자의 리프레시 토큰을 무효화하고, 인증 쿠키를 지웁니다. 쿠키가 없어도 200 입니다.
 *     tags: [Auth]
 *     responses:
 *       200:
 *         description: 로그아웃 완료 (인증 쿠키 삭제)
 */
router.post("/logout", authController.logout);

/**
 * @swagger
 * /auth/me:
 *   get:
 *     summary: 내 정보 조회
 *     tags: [Auth]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: 유저 정보 반환
 *       401:
 *         description: 인증 필요
 */
router.get("/me", authenticate, authController.getMe);

/**
 * @swagger
 * /auth/me/consents:
 *   post:
 *     summary: 현재 버전 약관·개인정보처리방침 재동의
 *     description: GET /auth/me 의 consent.required 가 true 인 기존 사용자가 현재 버전에 동의합니다. 이미 동의한 버전은 다시 기록하지 않고, 이전 버전 기록은 남습니다.
 *     tags: [Auth]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             additionalProperties: false
 *             required: [agreeTerms, agreePrivacy]
 *             properties:
 *               agreeTerms:
 *                 type: boolean
 *                 enum: [true]
 *               agreePrivacy:
 *                 type: boolean
 *                 enum: [true]
 *     responses:
 *       200:
 *         description: "동의 상태 { required, terms: { currentVersion, agreedAt }, privacy: { currentVersion, agreedAt } }"
 *       400:
 *         description: 동의 값 누락·false 또는 알 수 없는 필드
 *       401:
 *         description: 인증 필요
 */
router.post("/me/consents", authenticate, validate(consentSchema), authController.agreeConsents);

/**
 * @swagger
 * /auth/me/export:
 *   get:
 *     summary: 내 데이터 내보내기 (JSON 파일)
 *     description: 프로필·동의 기록·학습·프로젝트·지원 내역(단계 기록·면접)·채용 공고·적합도 분석·이력서 목록·이력서 분석·AI 결과·모의 면접·AI 사용 기록을 본인 것만 담아 내려받습니다. 비밀번호 해시·인증번호·재설정 토큰·이력서 저장 경로와 이력서 원본 파일은 포함하지 않습니다.
 *     tags: [Auth]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: "JSON 파일 (Content-Disposition: attachment; filename=careerhub-export-YYYYMMDD.json)"
 *       401:
 *         description: 인증 필요
 */
router.get("/me/export", authenticate, authLimiter, authController.exportMe);

/**
 * @swagger
 * /auth/me:
 *   patch:
 *     summary: 내 프로필 수정
 *     description: 보낸 항목만 수정합니다. 희망 직무·경력 단계·경력 연수는 null 로 지울 수 있습니다. 이메일·전화번호·비밀번호는 이 API 로 바꿀 수 없습니다 (알 수 없는 필드가 있으면 400).
 *     tags: [Auth]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             minProperties: 1
 *             additionalProperties: false
 *             properties:
 *               name:
 *                 type: string
 *                 maxLength: 50
 *               nickname:
 *                 type: string
 *                 maxLength: 30
 *               jobTitle:
 *                 type: string
 *                 nullable: true
 *                 maxLength: 100
 *                 description: 빈 문자열은 null 로 저장
 *               experienceLevel:
 *                 type: string
 *                 nullable: true
 *                 enum: [STUDENT, JOB_SEEKER, NEW_DEVELOPER, JUNIOR_DEVELOPER, EXPERIENCED_DEVELOPER]
 *               yearsOfExperience:
 *                 type: integer
 *                 nullable: true
 *                 minimum: 0
 *                 maximum: 60
 *               reminderEnabled:
 *                 type: boolean
 *                 description: 마감일·면접 D-1 리마인더 수신 (기본 꺼짐, 실발송은 운영 재개 후)
 *               interestedStack:
 *                 type: array
 *                 maxItems: 20
 *                 description: 각 30자 이하, 대소문자만 다른 중복은 하나만 저장
 *                 items:
 *                   type: string
 *           example:
 *             jobTitle: 백엔드 개발자
 *             experienceLevel: JUNIOR_DEVELOPER
 *             yearsOfExperience: 2
 *             interestedStack: [Node.js, TypeScript, PostgreSQL]
 *     responses:
 *       200:
 *         description: 수정된 내 정보 반환
 *       400:
 *         description: 입력값 오류 또는 수정할 수 없는 필드 포함
 *       401:
 *         description: 인증 필요
 *       404:
 *         description: 사용자를 찾을 수 없음
 */
router.patch("/me", authenticate, validate(updateProfileSchema), authController.updateMe);

/**
 * @swagger
 * /auth/me/password:
 *   patch:
 *     summary: 비밀번호 변경·설정
 *     description: |
 *       현재 비밀번호를 확인한 뒤 새 비밀번호로 바꿉니다. 비밀번호가 없는 소셜 가입 계정은
 *       현재 비밀번호 없이 새 비밀번호를 설정합니다 (me 의 hasPassword 가 false). 다른 기기의 리프레시 토큰은 모두 무효화되고,
 *       요청한 기기에는 새 토큰 쿠키를 다시 발급해 로그인이 유지됩니다. 요청 제한(15분 10회)이 적용됩니다.
 *     tags: [Auth]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             additionalProperties: false
 *             required:
 *               - newPassword
 *             properties:
 *               currentPassword:
 *                 type: string
 *                 description: 비밀번호가 있는 계정은 필수
 *               newPassword:
 *                 type: string
 *                 minLength: 8
 *                 description: 8자 이상, 현재 비밀번호와 달라야 함
 *     responses:
 *       200:
 *         description: 변경 성공 (새 토큰 쿠키 발급)
 *       400:
 *         description: 검증 실패 또는 현재 비밀번호 불일치
 *       401:
 *         description: 로그인 필요
 *       404:
 *         description: 사용자가 없음 (탈퇴한 계정)
 *       429:
 *         description: 요청 제한 초과
 */
router.patch(
  "/me/password",
  authenticate,
  authLimiter,
  validate(changePasswordSchema),
  authController.changePassword,
);

/**
 * @swagger
 * /auth/me:
 *   delete:
 *     summary: 회원 탈퇴 신청 (30일 유예)
 *     description: |
 *       본인 확인(비밀번호, 비밀번호가 없는 소셜 가입 계정은 가입 이메일) 뒤 계정을 30일 유예 상태로 바꾸고 토큰 쿠키를 지웁니다.
 *       모든 세션이 끊기고, 휴대폰 번호·비밀번호 재설정 링크는 바로 지워집니다.
 *       유예 중 다시 로그인하면 복구 확인(`/auth/restore`)으로 이어지고, 같은 이메일로 가입·소셜 자동 연결은 409 입니다.
 *       30일이 지나면 서버의 삭제 작업(하루 1번)이 계정과 연결된 데이터(학습·프로젝트·지원 내역·단계 기록·면접·이력서·이력서 분석·
 *       채용 공고·적합도 분석·AI 생성 결과)를 삭제하고, 이력서 S3 파일은 DB 삭제 뒤에 지웁니다 (실패는 서버 로그에만 남음).
 *       요청 제한(15분 10회)이 적용됩니다.
 *     tags: [Auth]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             additionalProperties: false
 *             properties:
 *               password:
 *                 type: string
 *                 description: 비밀번호가 있는 계정
 *               email:
 *                 type: string
 *                 description: 비밀번호가 없는 소셜 가입 계정 (가입 이메일 재입력)
 *     responses:
 *       200:
 *         description: 탈퇴 신청 완료 (토큰 쿠키 삭제, `data.deletionScheduledAt` 삭제 예정 시각)
 *       400:
 *         description: 검증 실패 또는 비밀번호 불일치
 *       401:
 *         description: 로그인 필요
 *       404:
 *         description: 사용자가 없음 (이미 탈퇴한 계정)
 *       429:
 *         description: 요청 제한 초과
 */
router.delete("/me", authenticate, authLimiter, validate(deleteAccountSchema), authController.deleteMe);

/**
 * @swagger
 * /auth/me/oauth-accounts:
 *   get:
 *     summary: 연결된 소셜 로그인 목록
 *     tags: [Auth]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: 연결 목록 (제공자 쪽 고유 ID 는 돌려주지 않음)
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data: [{ provider: "GITHUB", email: "user@example.com", createdAt: "2026-12-19T03:00:00.000Z" }]
 *       401:
 *         description: 로그인 필요
 */
router.get("/me/oauth-accounts", authenticate, authController.listOAuthAccounts);

/**
 * @swagger
 * /auth/me/oauth-accounts/{provider}:
 *   delete:
 *     summary: 소셜 로그인 연결 해제
 *     description: 비밀번호가 없는 계정의 마지막 연결은 해제할 수 없습니다 (400, 비밀번호를 먼저 설정).
 *     tags: [Auth]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: provider, required: true, schema: { type: string, enum: [google, github, kakao] } }
 *     responses:
 *       200:
 *         description: 해제 완료
 *       400:
 *         description: 마지막 로그인 수단이라 해제할 수 없음
 *       401:
 *         description: 로그인 필요
 *       404:
 *         description: 연결되지 않은 제공자
 */
router.delete("/me/oauth-accounts/:provider", authenticate, authController.unlinkOAuthAccount);

/**
 * @swagger
 * /auth/forgot-password:
 *   post:
 *     summary: 비밀번호 재설정 이메일 발송
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *             properties:
 *               email:
 *                 type: string
 *     responses:
 *       200:
 *         description: 이메일 발송 요청 처리됨 (계정 존재 여부와 무관하게 항상 200)
 */
router.post(
  "/forgot-password",
  authLimiter,
  validate(forgotPasswordSchema),
  authController.forgotPassword,
);

/**
 * @swagger
 * /auth/reset-password:
 *   post:
 *     summary: 토큰으로 비밀번호 재설정
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - token
 *               - password
 *             properties:
 *               token:
 *                 type: string
 *               password:
 *                 type: string
 *     responses:
 *       200:
 *         description: 비밀번호 재설정 성공
 *       400:
 *         description: 유효하지 않거나 만료된 토큰
 *       429:
 *         description: 요청 제한 초과 (15분에 10회)
 */
router.post(
  "/reset-password",
  authLimiter,
  validate(resetPasswordSchema),
  authController.resetPassword,
);

/**
 * @swagger
 * /auth/find-email/request:
 *   post:
 *     summary: 휴대폰 번호로 아이디(이메일) 찾기 인증번호 발송
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - phone
 *             properties:
 *               phone:
 *                 type: string
 *                 example: "01012345678"
 *     responses:
 *       200:
 *         description: 인증번호 발송 요청 처리됨 (번호 등록 여부와 무관하게 항상 200)
 */
router.post(
  "/find-email/request",
  authLimiter,
  validate(findEmailRequestSchema),
  authController.requestFindEmail,
);

/**
 * @swagger
 * /auth/find-email/verify:
 *   post:
 *     summary: 인증번호 확인 후 이메일 반환
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - phone
 *               - code
 *             properties:
 *               phone:
 *                 type: string
 *               code:
 *                 type: string
 *                 example: "123456"
 *     responses:
 *       200:
 *         description: 인증 성공, 이메일 반환
 *       400:
 *         description: 인증번호가 올바르지 않거나 만료됨
 */
router.post(
  "/find-email/verify",
  authLimiter,
  validate(findEmailVerifySchema),
  authController.verifyFindEmail,
);

export default router;
