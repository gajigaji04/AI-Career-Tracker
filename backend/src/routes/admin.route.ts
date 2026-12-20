import { Router } from "express";
import * as adminController from "../controllers/admin.controller";
import { authenticate, requireAdmin } from "../middlewares/auth.middleware";

const router = Router();

/**
 * @swagger
 * /admin/stats:
 *   get:
 *     summary: 관리자 집계 (가입자·AI 사용량·AI 실패, 개인 정보 없음)
 *     description: 관리자(role ADMIN)만 호출할 수 있다. 관리자 부여는 운영자가 DB 에서 직접 바꾼다.
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: days
 *         schema:
 *           type: string
 *           enum: ["7", "30"]
 *           default: "7"
 *         description: 한국 시간 오늘을 포함한 최근 N일
 *     responses:
 *       200:
 *         description: 전체 사용자 기준 집계
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: object
 *                   properties:
 *                     period:
 *                       type: object
 *                       properties:
 *                         days:
 *                           type: integer
 *                           example: 7
 *                         from:
 *                           type: string
 *                           example: "2026-12-13"
 *                         to:
 *                           type: string
 *                           example: "2026-12-19"
 *                     users:
 *                       type: object
 *                       properties:
 *                         total:
 *                           type: integer
 *                           description: 전체 사용자 (탈퇴 유예 중인 계정 제외)
 *                         newInPeriod:
 *                           type: integer
 *                         pendingDeletion:
 *                           type: integer
 *                           description: 탈퇴 유예 중인 계정 수
 *                     aiUsage:
 *                       type: object
 *                       properties:
 *                         total:
 *                           type: integer
 *                         succeeded:
 *                           type: integer
 *                         failed:
 *                           type: integer
 *                         pending:
 *                           type: integer
 *                         promptTokens:
 *                           type: integer
 *                         completionTokens:
 *                           type: integer
 *                         byFeature:
 *                           type: array
 *                           items:
 *                             type: object
 *                             properties:
 *                               feature:
 *                                 type: string
 *                                 example: COVER_LETTER
 *                               label:
 *                                 type: string
 *                                 example: 자기소개서 생성
 *                               total:
 *                                 type: integer
 *                               succeeded:
 *                                 type: integer
 *                               failed:
 *                                 type: integer
 *                               pending:
 *                                 type: integer
 *                     daily:
 *                       type: array
 *                       description: 기간 안의 날짜별 값 (기록이 없는 날은 0)
 *                       items:
 *                         type: object
 *                         properties:
 *                           date:
 *                             type: string
 *                             example: "2026-12-19"
 *                           signups:
 *                             type: integer
 *                           aiCalls:
 *                             type: integer
 *                           aiFailures:
 *                             type: integer
 *       400:
 *         description: days 값 오류
 *       401:
 *         description: 인증 필요
 *       403:
 *         description: 관리자가 아님
 */
router.get("/stats", authenticate, requireAdmin, adminController.getAdminStats);

export default router;
