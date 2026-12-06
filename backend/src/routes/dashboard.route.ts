import { Router } from "express";
import * as dashboardController from "../controllers/dashboard.controller";
import { authenticate } from "../middlewares/auth.middleware";

const router = Router();

/**
 * @swagger
 * /dashboard:
 *   get:
 *     summary: 대시보드 집계 (학습·프로젝트·지원 개수, 주간 학습, 지원 퍼널)
 *     tags: [Dashboard]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: 본인 데이터 기준 집계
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
 *                     studies:
 *                       type: integer
 *                     projects:
 *                       type: integer
 *                     applications:
 *                       type: integer
 *                     weeklyStudy:
 *                       type: object
 *                       description: 최근 7일(한국 시간, 오늘 포함) 학습 시간. 기록이 없는 날은 0
 *                       properties:
 *                         from:
 *                           type: string
 *                           example: "2026-12-01"
 *                         to:
 *                           type: string
 *                           example: "2026-12-07"
 *                         totalMinutes:
 *                           type: integer
 *                         days:
 *                           type: array
 *                           items:
 *                             type: object
 *                             properties:
 *                               date:
 *                                 type: string
 *                                 example: "2026-12-01"
 *                               minutes:
 *                                 type: integer
 *                     funnel:
 *                       type: object
 *                       description: 현재 단계 기준 누적 지원 수 (지원 → 서류 → 면접 → 최종 합격). rejected 는 탈락 건수
 *                       properties:
 *                         applied:
 *                           type: integer
 *                         documentPass:
 *                           type: integer
 *                         interview:
 *                           type: integer
 *                         finalPass:
 *                           type: integer
 *                         rejected:
 *                           type: integer
 *       401:
 *         description: 인증 필요
 */
router.get("/", authenticate, dashboardController.getDashboardStats);

export default router;
