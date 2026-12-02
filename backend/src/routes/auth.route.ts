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
 *             properties:
 *               email:
 *                 type: string
 *                 example: user@example.com
 *               password:
 *                 type: string
 *                 example: password123
 *     responses:
 *       201:
 *         description: 회원가입 성공
 *       400:
 *         description: 잘못된 요청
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
 *         description: 로그인 성공 (JWT 토큰 반환)
 *       400:
 *         description: 잘못된 요청 (이메일 형식 오류, 필드 누락)
 *       401:
 *         description: 이메일 또는 비밀번호 불일치 (계정 존재 여부와 무관하게 동일 응답)
 */
router.post("/login", authLimiter, validate(loginSchema), authController.login);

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
