import { Router } from "express";
import * as jobPostingController from "../controllers/jobPosting.controller";
import { authenticate } from "../middlewares/auth.middleware";
import { validate } from "../middlewares/validate.middleware";
import { aiLimiter } from "../middlewares/rateLimit.middleware";
import { createJobPostingSchema, updateJobPostingSchema } from "../validations/jobPosting.validation";

const router = Router();

router.use(authenticate);

/**
 * @swagger
 * tags:
 *   name: JobPostings
 *   description: 관심 채용 공고 관리 및 AI 적합도 분석 API
 *
 * components:
 *   schemas:
 *     JobPostingInput:
 *       type: object
 *       required: [companyName, position, content]
 *       properties:
 *         companyName:
 *           type: string
 *           maxLength: 100
 *           example: 카카오
 *         position:
 *           type: string
 *           maxLength: 100
 *           example: 프론트엔드 개발자
 *         url:
 *           type: string
 *           description: 공고 URL (http/https 만 허용, 선택)
 *           example: https://careers.example.com/jobs/123
 *         content:
 *           type: string
 *           maxLength: 6000
 *           description: 공고 본문 (최대 6000자)
 *           example: "React, TypeScript 경험 2년 이상 ..."
 *         deadlineAt:
 *           type: string
 *           description: 마감일 (선택)
 *           example: "2026-12-15"
 *     JobFitAnalysis:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         status:
 *           type: string
 *           enum: [PENDING, COMPLETED, FAILED]
 *         score:
 *           type: integer
 *           nullable: true
 *           minimum: 0
 *           maximum: 100
 *         matched:
 *           type: array
 *           items:
 *             type: string
 *         missing:
 *           type: array
 *           items:
 *             type: string
 *         suggestions:
 *           type: array
 *           items:
 *             type: string
 *         errorMessage:
 *           type: string
 *           nullable: true
 *         createdAt:
 *           type: string
 *         completedAt:
 *           type: string
 *           nullable: true
 */

/**
 * @swagger
 * /job-postings:
 *   post:
 *     summary: 채용 공고 등록
 *     tags: [JobPostings]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/JobPostingInput'
 *     responses:
 *       201:
 *         description: 등록 성공
 *       400:
 *         description: 검증 실패 (필수값 누락, 본문 6000자 초과, http(s) 가 아닌 URL 등)
 *       401:
 *         description: 인증 필요
 */
router.post("/", validate(createJobPostingSchema), jobPostingController.createJobPosting);

/**
 * @swagger
 * /job-postings:
 *   get:
 *     summary: 채용 공고 목록 조회 (검색·정렬)
 *     description: |
 *       목록에는 본문을 빼고, 연결된 지원 내역 ID(applicationId)와 최신 적합도 분석 요약(latestAnalysis)을 함께 반환합니다.
 *       마감 임박순은 마감 전 공고(마감일 빠른 순) → 마감일 없는 공고 → 마감 지난 공고 순입니다.
 *     tags: [JobPostings]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: q
 *         schema:
 *           type: string
 *           maxLength: 100
 *         description: 회사명·직무명·본문(기술 키워드) 부분 일치 검색, 대소문자 무시
 *       - in: query
 *         name: sort
 *         schema:
 *           type: string
 *           enum: [recent, deadline]
 *           default: recent
 *         description: recent = 등록순(최신 먼저), deadline = 마감 임박순
 *     responses:
 *       200:
 *         description: 공고 목록
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data:
 *                 - id: "posting-1"
 *                   companyName: "카카오"
 *                   position: "프론트엔드 개발자"
 *                   url: "https://careers.example.com/jobs/123"
 *                   deadlineAt: "2026-12-15T00:00:00.000Z"
 *                   createdAt: "2026-11-29T01:00:00.000Z"
 *                   updatedAt: "2026-11-29T01:00:00.000Z"
 *                   applicationId: null
 *                   latestAnalysis:
 *                     id: "analysis-1"
 *                     status: "COMPLETED"
 *                     score: 78
 *                     createdAt: "2026-11-29T01:05:00.000Z"
 *       400:
 *         description: 쿼리 검증 실패
 *       401:
 *         description: 인증 필요
 */
router.get("/", jobPostingController.getJobPostings);

/**
 * @swagger
 * /job-postings/{id}:
 *   get:
 *     summary: 채용 공고 상세 조회 (본문 포함)
 *     tags: [JobPostings]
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
 *         description: 공고 상세 (applicationId = 연결된 지원 내역 ID 또는 null)
 *       404:
 *         description: 없거나 본인 공고가 아님
 */
router.get("/:id", jobPostingController.getJobPostingById);

/**
 * @swagger
 * /job-postings/{id}:
 *   patch:
 *     summary: 채용 공고 수정
 *     tags: [JobPostings]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               companyName:
 *                 type: string
 *               position:
 *                 type: string
 *               url:
 *                 type: string
 *                 nullable: true
 *                 description: null 이면 지움
 *               content:
 *                 type: string
 *               deadlineAt:
 *                 type: string
 *                 nullable: true
 *                 description: null 이면 지움
 *     responses:
 *       200:
 *         description: 수정 성공
 *       400:
 *         description: 검증 실패 (스키마에 없는 필드 포함)
 *       404:
 *         description: 없거나 본인 공고가 아님
 */
router.patch("/:id", validate(updateJobPostingSchema), jobPostingController.updateJobPosting);

/**
 * @swagger
 * /job-postings/{id}:
 *   delete:
 *     summary: 채용 공고 삭제
 *     description: 연결된 지원 내역은 남고 연결만 해제됩니다. 적합도 분석 기록은 함께 삭제됩니다.
 *     tags: [JobPostings]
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
 *         description: 삭제 성공
 *       404:
 *         description: 없거나 본인 공고가 아님
 */
router.delete("/:id", jobPostingController.deleteJobPosting);

/**
 * @swagger
 * /job-postings/{id}/applications:
 *   post:
 *     summary: 공고로 지원 내역 생성
 *     description: 회사명·직무명·마감일을 공고에서 복사하고(상태 APPLIED, 지원일 오늘) 원본 공고와 연결합니다. 공고 하나에 지원 내역은 하나만 만들 수 있습니다.
 *     tags: [JobPostings]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       201:
 *         description: 생성된 지원 내역 (jobPostingId 포함)
 *       404:
 *         description: 없거나 본인 공고가 아님
 *       409:
 *         description: 이미 이 공고로 만든 지원 내역이 있음
 */
router.post("/:id/applications", jobPostingController.createApplicationFromJobPosting);

/**
 * @swagger
 * /job-postings/{id}/fit-analyses:
 *   post:
 *     summary: AI 적합도 분석 실행
 *     description: |
 *       공고 본문과 사용자 프로필(희망 직무·경력 수준·관심 기술 스택), 최근 프로젝트·학습 기록 각 5건을 비교해 분석합니다.
 *       요청 안에서 분석을 끝내고(최대 약 50초) 결과를 저장합니다. 실패해도 FAILED 기록이 남습니다.
 *       AI 요청 제한(시간당 20회)이 적용됩니다.
 *     tags: [JobPostings]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       201:
 *         description: 분석 완료 (status COMPLETED)
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   $ref: '#/components/schemas/JobFitAnalysis'
 *       404:
 *         description: 없거나 본인 공고가 아님
 *       409:
 *         description: 같은 공고의 분석이 이미 진행 중
 *       429:
 *         description: AI 요청 제한 초과
 *       502:
 *         description: AI 호출 실패 또는 응답 형식 오류 (FAILED 기록 저장됨)
 *   get:
 *     summary: AI 적합도 분석 기록 조회 (최신순 10건)
 *     description: 2분 넘게 진행 중으로 남은 분석은 중단된 것으로 보고 FAILED 로 바꾼 뒤 반환합니다.
 *     tags: [JobPostings]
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
 *         description: 분석 기록
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/JobFitAnalysis'
 *       404:
 *         description: 없거나 본인 공고가 아님
 */
router.post("/:id/fit-analyses", aiLimiter, jobPostingController.analyzeJobFit);
router.get("/:id/fit-analyses", jobPostingController.getFitAnalyses);

export default router;
