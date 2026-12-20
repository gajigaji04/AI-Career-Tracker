import { Router } from "express";
import { authenticate } from "../middlewares/auth.middleware";
import { validate } from "../middlewares/validate.middleware";
import { aiLimiter } from "../middlewares/rateLimit.middleware";
import { generateAnalysisSchema, updateAnalysisSchema } from "../validations/ai.validation";
import { answerMockInterviewSchema, startMockInterviewSchema } from "../validations/mockInterview.validation";
import {
  answerMockInterviewController,
  getMockInterviewController,
  listMockInterviewsController,
  startMockInterviewController,
} from "../controllers/mockInterview.controller";
import {
  coverLetterController,
  interviewQuestionsController,
  getAiAnalysesController,
  getAiAnalysisRevisionsController,
  getAiUsageController,
  updateAiAnalysisController,
  deleteAiAnalysisController,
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

/**
 * @swagger
 * /ai/cover-letter:
 *   post:
 *     summary: 자기소개서 초안 생성
 *     description: |
 *       지원 건의 공고·프로필·이력서 정보를 바탕으로 자기소개서 초안을 만들고 생성 이력으로 저장합니다.
 *       하루 기능별 10회까지 쓸 수 있습니다 (한국 시간 0시 초기화). 외부 AI 호출을 시작한 요청은 실패해도 횟수에 포함됩니다.
 *       AI 요청 제한(시간당 20회)이 적용됩니다.
 *     tags: [AI]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [applicationId]
 *             properties:
 *               applicationId:
 *                 type: string
 *                 description: 지원 내역 ID (본인 것만)
 *     responses:
 *       201:
 *         description: 생성된 자기소개서 이력
 *       400:
 *         description: 검증 실패
 *       404:
 *         description: 지원 내역이 없거나 본인 것이 아님
 *       429:
 *         description: 오늘의 사용 한도 또는 시간당 요청 제한 초과
 *       502:
 *         description: AI 응답 실패 (사용량에는 포함됨)
 */
router.post("/cover-letter", aiLimiter, validate(generateAnalysisSchema), coverLetterController);
/**
 * @swagger
 * /ai/interview-questions:
 *   post:
 *     summary: 예상 면접 질문 생성
 *     description: |
 *       지원 건의 공고·프로필·이력서 정보를 바탕으로 예상 면접 질문을 만들고 생성 이력으로 저장합니다.
 *       하루 기능별 10회까지 쓸 수 있습니다 (한국 시간 0시 초기화). AI 요청 제한(시간당 20회)이 적용됩니다.
 *     tags: [AI]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [applicationId]
 *             properties:
 *               applicationId:
 *                 type: string
 *                 description: 지원 내역 ID (본인 것만)
 *     responses:
 *       201:
 *         description: 생성된 면접 질문 이력
 *       400:
 *         description: 검증 실패
 *       404:
 *         description: 지원 내역이 없거나 본인 것이 아님
 *       429:
 *         description: 오늘의 사용 한도 또는 시간당 요청 제한 초과
 *       502:
 *         description: AI 응답 실패
 */
router.post(
  "/interview-questions",
  aiLimiter,
  validate(generateAnalysisSchema),
  interviewQuestionsController,
);
/**
 * @swagger
 * /ai/analyses/{applicationId}:
 *   get:
 *     summary: 지원 건별 AI 생성 이력
 *     description: 자기소개서·면접 질문 생성 이력을 최신순으로 돌려줍니다.
 *     tags: [AI]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: applicationId
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: cursor
 *         schema:
 *           type: string
 *         description: 이전 응답의 nextCursor. 생략하면 첫 페이지
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 50
 *         description: 한 번에 받을 개수. 생략하면 전체 목록 (nextCursor 는 null)
 *     responses:
 *       200:
 *         description: 생성 이력 목록 (data) 과 다음 페이지 cursor (nextCursor)
 *       401:
 *         description: 인증 필요
 *       404:
 *         description: 지원 내역이 없거나 본인 것이 아님
 */
router.get("/analyses/:applicationId", getAiAnalysesController);

/**
 * @swagger
 * /ai/analyses/{id}:
 *   patch:
 *     summary: AI 결과 편집본 저장
 *     description: |
 *       원본(content)은 그대로 두고 편집본(editedContent)만 저장합니다. editedContent 를 null 로 보내면 편집을 지우고 원본을 다시 보여줍니다 (편집 이력은 남습니다).
 *       편집본을 저장할 때마다 편집 이력을 1건 남깁니다 (가장 최근 이력과 같은 내용이면 건너뜀, 결과당 최근 20건 유지).
 *       이력 버전으로 되돌릴 때도 그 내용을 editedContent 로 보내면 됩니다.
 *       외부 AI 호출이 없어서 일일 사용 한도에는 영향이 없습니다.
 *     tags: [AI]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [editedContent]
 *             properties:
 *               editedContent:
 *                 type: string
 *                 nullable: true
 *                 maxLength: 10000
 *                 description: 편집한 본문. null 이면 편집 취소
 *     responses:
 *       200:
 *         description: 수정된 AI 결과
 *       400:
 *         description: 검증 실패 (빈 문자열, 길이 초과, 허용되지 않은 필드)
 *       401:
 *         description: 인증 필요
 *       404:
 *         description: AI 결과가 없거나 본인 것이 아님
 */
router.patch("/analyses/:id", validate(updateAnalysisSchema), updateAiAnalysisController);

/**
 * @swagger
 * /ai/analyses/{id}/revisions:
 *   get:
 *     summary: AI 결과 편집 이력
 *     description: 편집본을 저장할 때마다 남은 이력을 최신순으로 돌려줍니다 (결과당 최근 20건). 외부 AI 호출이 없어서 일일 사용 한도에는 영향이 없습니다.
 *     tags: [AI]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: cursor
 *         schema:
 *           type: string
 *         description: 이전 응답의 nextCursor. 생략하면 첫 페이지
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 50
 *         description: 한 번에 받을 개수. 생략하면 전체 목록 (nextCursor 는 null)
 *     responses:
 *       200:
 *         description: "{ data: [{ id, content, createdAt }], nextCursor }"
 *       400:
 *         description: 잘못된 cursor·limit
 *       401:
 *         description: 인증 필요
 *       404:
 *         description: AI 결과가 없거나 본인 것이 아님
 */
router.get("/analyses/:id/revisions", getAiAnalysisRevisionsController);

/**
 * @swagger
 * /ai/analyses/{id}:
 *   delete:
 *     summary: AI 결과 삭제
 *     description: 외부 AI 호출이 없으므로 일일 사용 한도에는 영향이 없습니다.
 *     tags: [AI]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: 삭제 완료
 *       401:
 *         description: 인증 필요
 *       404:
 *         description: AI 결과가 없거나 본인 것이 아님
 */
router.delete("/analyses/:id", deleteAiAnalysisController);

/**
 * @swagger
 * /ai/mock-interviews:
 *   post:
 *     summary: 모의 면접 시작 (첫 질문 생성, AI 한도 1회 차감)
 *     tags: [AI]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [applicationId]
 *             properties:
 *               applicationId:
 *                 type: string
 *     responses:
 *       201:
 *         description: 세션과 첫 질문 (turns[0].question)
 *       400:
 *         description: 검증 실패
 *       404:
 *         description: 지원 내역이 없거나 본인 것이 아님
 *       429:
 *         description: 오늘 한도 초과
 *       502:
 *         description: AI 호출 실패 또는 응답 형식 오류
 *       401:
 *         description: 인증 필요
 */
router.post("/mock-interviews", aiLimiter, validate(startMockInterviewSchema), startMockInterviewController);

/**
 * @swagger
 * /ai/mock-interviews:
 *   get:
 *     summary: 내 모의 면접 세션 목록 (최근 시작 순, 턴 본문 제외)
 *     tags: [AI]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: cursor
 *         schema:
 *           type: string
 *         description: 이전 응답의 nextCursor
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 50
 *         description: 없으면 전체
 *     responses:
 *       200:
 *         description: "{ data: [{ id, status, score, createdAt, updatedAt, applicationId, application: { companyName, position }, questionCount }], nextCursor }. score 는 끝난 세션의 종합 점수(0~100, 문항 평균), 진행 중·점수 도입 전 세션은 null"
 *       400:
 *         description: 잘못된 cursor·limit
 *       401:
 *         description: 인증 필요
 */
router.get("/mock-interviews", listMockInterviewsController);

/**
 * @swagger
 * /ai/mock-interviews/{id}:
 *   get:
 *     summary: 모의 면접 세션 조회 (질문·답변·피드백·점수 턴 목록, 끝난 세션은 종합 점수)
 *     tags: [AI]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: 세션
 *       404:
 *         description: 세션이 없거나 본인 것이 아님
 *       401:
 *         description: 인증 필요
 */
router.get("/mock-interviews/:id", getMockInterviewController);

/**
 * @swagger
 * /ai/mock-interviews/{id}/answers:
 *   post:
 *     summary: 마지막 질문에 답변 → 피드백·점수(0~100)와 다음 질문 생성 (AI 한도 1회 차감). 마지막 질문이면 세션 종료 + 종합 점수(문항 평균) 저장
 *     tags: [AI]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [answer]
 *             properties:
 *               answer:
 *                 type: string
 *                 maxLength: 3000
 *     responses:
 *       200:
 *         description: 갱신된 세션
 *       400:
 *         description: 검증 실패
 *       404:
 *         description: 세션이 없거나 본인 것이 아님
 *       409:
 *         description: 이미 끝난 세션 또는 이미 답변한 질문
 *       429:
 *         description: 오늘 한도 초과
 *       502:
 *         description: AI 호출 실패 또는 응답 형식 오류 — 점수 누락·범위 밖 포함 (답변은 저장되지 않음)
 *       401:
 *         description: 인증 필요
 */
router.post("/mock-interviews/:id/answers", aiLimiter, validate(answerMockInterviewSchema), answerMockInterviewController);

export default router;
