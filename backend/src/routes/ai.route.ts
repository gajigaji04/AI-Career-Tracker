import { Router } from "express";
import { authenticate } from "../middlewares/auth.middleware";
import { validate } from "../middlewares/validate.middleware";
import { aiLimiter } from "../middlewares/rateLimit.middleware";
import { generateAnalysisSchema } from "../validations/ai.validation";
import {
  coverLetterController,
  interviewQuestionsController,
  getAiAnalysesController,
  getAiUsageController,
} from "../controllers/ai.controller";

const router = Router();

router.use(authenticate);

/**
 * @swagger
 * /ai/usage:
 *   get:
 *     summary: 오늘의 AI 기능별 사용량·남은 횟수
 *     description: |
 *       기능마다 하루 10회까지 쓸 수 있다. 한도는 한국 시간 0시에 초기화된다.
 *       외부 AI 호출을 시작한 요청은 실패해도 횟수에 포함되고, 한도 초과로 막힌 요청은 포함되지 않는다.
 *     tags: [AI]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: 조회 성공
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *                   properties:
 *                     limit:
 *                       type: integer
 *                       example: 10
 *                     resetsAt:
 *                       type: string
 *                       format: date-time
 *                       description: 다음 초기화 시각 (한국 시간 자정)
 *                     features:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           feature:
 *                             type: string
 *                             enum: [COVER_LETTER, INTERVIEW_QUESTIONS, JOB_FIT, RESUME_ANALYSIS]
 *                           used:
 *                             type: integer
 *                             example: 3
 *                           remaining:
 *                             type: integer
 *                             example: 7
 *       401:
 *         description: 인증 필요
 */
router.get("/usage", getAiUsageController);

router.post("/cover-letter", aiLimiter, validate(generateAnalysisSchema), coverLetterController);
router.post(
  "/interview-questions",
  aiLimiter,
  validate(generateAnalysisSchema),
  interviewQuestionsController,
);
router.get("/analyses/:applicationId", getAiAnalysesController);

export default router;
