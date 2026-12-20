import { Router } from "express";
import * as oauthController from "../controllers/oauth.controller";
import { validate } from "../middlewares/validate.middleware";
import { oauthLimiter } from "../middlewares/rateLimit.middleware";
import { oauthCompleteSchema } from "../validations/auth.validation";

const router = Router();

// 고정 경로(/providers, /pending, /complete, /mock/...)를 /:provider 보다 먼저 등록한다

/**
 * @swagger
 * /auth/oauth/providers:
 *   get:
 *     summary: 사용할 수 있는 소셜 로그인 제공자
 *     description: |
 *       클라이언트 ID·시크릿 환경 변수가 설정된 제공자만 돌려줍니다.
 *       개발용 가짜 제공자(OAUTH_MOCK=true, 운영 제외)가 켜져 있으면 google·github·kakao 를 모두 돌려주고 mock 이 true 입니다.
 *     tags: [Auth]
 *     responses:
 *       200:
 *         description: 제공자 목록
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data: { providers: ["google", "github", "kakao"], mock: true }
 */
router.get("/providers", oauthController.listProviders);

/**
 * @swagger
 * /auth/oauth/pending:
 *   get:
 *     summary: 진행 중인 소셜 가입 정보
 *     description: 콜백에서 새 사용자로 확인돼 발급한 가입 대기 쿠키(15분)를 읽어 제공자·이메일·이름을 돌려줍니다.
 *     tags: [Auth]
 *     responses:
 *       200:
 *         description: 가입 대기 정보
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data: { provider: "GITHUB", email: "user@example.com", name: "홍길동" }
 *       404:
 *         description: 가입 대기 쿠키가 없거나 만료됨
 */
router.get("/pending", oauthController.getPending);

/**
 * @swagger
 * /auth/oauth/complete:
 *   post:
 *     summary: 소셜 가입 완료
 *     description: |
 *       가입 대기 쿠키의 제공자 계정·이메일(제공자가 확인한 이메일)로 비밀번호 없는 계정을 만들고,
 *       현재 버전 약관 동의를 기록한 뒤 로그인 토큰 쿠키를 발급합니다. 요청 제한(15분 30회, 소셜 로그인 공용).
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             additionalProperties: false
 *             required: [name, nickname, agreeTerms, agreePrivacy]
 *             properties:
 *               name: { type: string, maxLength: 50 }
 *               nickname: { type: string, maxLength: 30 }
 *               agreeTerms: { type: boolean, enum: [true] }
 *               agreePrivacy: { type: boolean, enum: [true] }
 *     responses:
 *       201:
 *         description: 가입 완료 (토큰 쿠키 발급)
 *       400:
 *         description: 검증 실패 또는 가입 대기 쿠키 만료
 *       409:
 *         description: 그 사이 같은 이메일·소셜 계정으로 가입됨
 *       429:
 *         description: 요청 제한 초과
 */
router.post("/complete", oauthLimiter, validate(oauthCompleteSchema), oauthController.complete);

/**
 * @swagger
 * /auth/oauth/mock/authorize:
 *   get:
 *     summary: 가짜 제공자 인증 화면 (개발용)
 *     description: OAUTH_MOCK=true 이고 운영이 아닐 때만 동작합니다. 제공자 계정 ID·이메일·이메일 확인 여부를 직접 고르는 HTML 화면.
 *     tags: [Auth]
 *     parameters:
 *       - { in: query, name: provider, required: true, schema: { type: string, enum: [google, github, kakao] } }
 *       - { in: query, name: state, required: true, schema: { type: string } }
 *     responses:
 *       200:
 *         description: HTML 화면
 *       404:
 *         description: 가짜 제공자가 꺼져 있음
 */
router.get("/mock/authorize", oauthController.mockAuthorize);

/**
 * @swagger
 * /auth/oauth/mock/approve:
 *   get:
 *     summary: 가짜 제공자 인증 제출 (개발용)
 *     description: 고른 프로필을 가짜 인가 코드로 만들어 콜백으로 302 이동합니다 (deny 가 있으면 error=access_denied).
 *     tags: [Auth]
 *     responses:
 *       302:
 *         description: 콜백으로 이동
 *       404:
 *         description: 가짜 제공자가 꺼져 있음
 */
router.get("/mock/approve", oauthController.mockApprove);

/**
 * @swagger
 * /auth/oauth/{provider}:
 *   get:
 *     summary: 소셜 로그인 시작
 *     description: state 쿠키(10분)를 심고 제공자 인증 화면으로 302 이동합니다. 브라우저 이동으로 호출합니다 (fetch 아님).
 *     tags: [Auth]
 *     parameters:
 *       - { in: path, name: provider, required: true, schema: { type: string, enum: [google, github, kakao] } }
 *     responses:
 *       302:
 *         description: 제공자 인증 화면으로 이동
 *       404:
 *         description: 꺼져 있거나 없는 제공자
 *       429:
 *         description: 요청 제한 초과
 */
router.get("/:provider", oauthLimiter, oauthController.start);

/**
 * @swagger
 * /auth/oauth/{provider}/callback:
 *   get:
 *     summary: 소셜 로그인 콜백
 *     description: |
 *       state 쿠키와 돌아온 state 가 같을 때만 처리하고, 결과에 따라 프론트로 302 이동합니다.
 *       - 연결된 제공자 계정이거나, 제공자가 확인한 이메일이 기존 계정과 같으면(자동 연결) 로그인 → `/oauth/callback`
 *       - 확인된 이메일의 새 사용자 → 가입 대기 쿠키(15분) 발급 → `/oauth/signup`
 *       - 실패 → `/login?oauthError=<코드>` (invalid_state·cancelled·unavailable·provider_error·email_unverified·already_linked)
 *       확인되지 않은 이메일은 기존 계정 연결·새 가입 모두 하지 않습니다.
 *     tags: [Auth]
 *     parameters:
 *       - { in: path, name: provider, required: true, schema: { type: string, enum: [google, github, kakao] } }
 *       - { in: query, name: code, schema: { type: string } }
 *       - { in: query, name: state, schema: { type: string } }
 *       - { in: query, name: error, schema: { type: string } }
 *     responses:
 *       302:
 *         description: 프론트로 이동 (결과는 이동 주소로 구분)
 *       429:
 *         description: 요청 제한 초과
 */
router.get("/:provider/callback", oauthLimiter, oauthController.callback);

export default router;
