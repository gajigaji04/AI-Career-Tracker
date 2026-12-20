import { Router } from "express";
import * as applicationController from "../controllers/application.controller";
import { authenticate } from "../middlewares/auth.middleware";
import { validate } from "../middlewares/validate.middleware";
import {
  createApplicationSchema,
  updateApplicationSchema,
  createInterviewSchema,
  updateInterviewSchema,
} from "../validations/application.validation";

const router = Router();

/**
 * @swagger
 * tags:
 *   name: Applications
 *   description: 취업 지원 관리 API
 */

/**
 * @swagger
 * /applications:
 *   post:
 *     summary: 지원 내역 생성
 *     tags: [Applications]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - companyName
 *               - position
 *               - status
 *             properties:
 *               companyName:
 *                 type: string
 *                 example: 카카오
 *               position:
 *                 type: string
 *                 example: 백엔드 개발자
 *               status:
 *                 type: string
 *                 enum: [APPLIED, DOCUMENT_PASS, INTERVIEW, FINAL_PASS, REJECTED]
 *                 example: APPLIED
 *               appliedAt:
 *                 type: string
 *                 example: "2026-06-15"
 *               deadlineAt:
 *                 type: string
 *                 description: 공고 마감일 (선택). 면접 일정은 /applications/{id}/interviews 로 등록
 *                 example: "2026-06-30"
 *               memo:
 *                 type: string
 *                 example: 서류 제출 완료
 *     responses:
 *       201:
 *         description: 생성 성공 (최초 단계가 단계 변경 기록의 첫 행으로 저장됨)
 *       401:
 *         description: 인증 필요
 */
router.post(
  "/",
  authenticate,
  validate(createApplicationSchema),
  applicationController.createApplication,
);

/**
 * @swagger
 * /applications:
 *   get:
 *     summary: 지원 내역 목록 조회 (검색·단계 필터·cursor 페이지네이션)
 *     description: 지원일 최신순, 같은 시각은 id 역순
 *     tags: [Applications]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 50
 *         description: 한 페이지 개수. 없으면 조건에 맞는 전체를 반환 (nextCursor 는 null)
 *       - in: query
 *         name: cursor
 *         schema:
 *           type: string
 *         description: 이전 응답의 nextCursor. 그 다음 항목부터 반환 (형식이 잘못되면 400)
 *       - in: query
 *         name: q
 *         schema:
 *           type: string
 *           maxLength: 100
 *         description: 회사명·직무·메모 부분 일치 검색, 대소문자 무시
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [APPLIED, DOCUMENT_PASS, INTERVIEW, FINAL_PASS, REJECTED]
 *         description: 이 지원 단계만
 *     responses:
 *       200:
 *         description: 목록과 다음 페이지 cursor
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data:
 *                 - id: "app-1"
 *                   companyName: "카카오"
 *                   position: "프론트엔드 개발자"
 *                   status: "INTERVIEW"
 *                   appliedAt: "2026-12-01T00:00:00.000Z"
 *               nextCursor: "WyIyMDI2LTEyLTAxVDAwOjAwOjAwLjAwMFoiLCJpZC0xIl0"
 *       400:
 *         description: 쿼리 검증 실패 (limit 범위, cursor 형식 등)
 *       401:
 *         description: 인증 필요
 */
router.get("/", authenticate, applicationController.getApplications);

/**
 * @swagger
 * /applications/status-counts:
 *   get:
 *     summary: 단계별 지원 내역 수
 *     description: 검색·필터와 관계없이 내 전체 지원 내역을 단계별로 센다 (없는 단계는 0)
 *     tags: [Applications]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: 단계별 건수
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data:
 *                 APPLIED: 3
 *                 DOCUMENT_PASS: 2
 *                 INTERVIEW: 1
 *                 FINAL_PASS: 0
 *                 REJECTED: 1
 *       401:
 *         description: 인증 필요
 */
router.get("/status-counts", authenticate, applicationController.getStatusCounts);

/**
 * @swagger
 * /applications/{id}:
 *   get:
 *     summary: 지원 내역 단건 조회
 *     tags: [Applications]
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
 *         description: 지원 내역 반환
 *       404:
 *         description: 존재하지 않음
 */
router.get("/:id", authenticate, applicationController.getApplicationById);

/**
 * @swagger
 * /applications/{id}:
 *   patch:
 *     summary: 지원 내역 수정
 *     tags: [Applications]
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
 *               status:
 *                 type: string
 *                 enum: [APPLIED, DOCUMENT_PASS, INTERVIEW, FINAL_PASS, REJECTED]
 *                 description: 현재 단계와 다르면 단계 변경 기록이 한 행 추가됨
 *               statusMemo:
 *                 type: string
 *                 maxLength: 500
 *                 description: 단계 변경 기록에 남길 메모 (단계가 바뀔 때만 저장)
 *               deadlineAt:
 *                 type: string
 *                 nullable: true
 *                 description: 공고 마감일. null 이면 지움
 *               memo:
 *                 type: string
 *     responses:
 *       200:
 *         description: 수정 성공
 *       400:
 *         description: 검증 실패 (날짜 형식 오류, 스키마에 없는 필드 포함)
 *       404:
 *         description: 존재하지 않음
 */
router.patch(
  "/:id",
  authenticate,
  validate(updateApplicationSchema),
  applicationController.updateApplication,
);

/**
 * @swagger
 * /applications/{id}:
 *   delete:
 *     summary: 지원 내역 삭제
 *     tags: [Applications]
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
 *         description: 존재하지 않음
 */
router.delete("/:id", authenticate, applicationController.deleteApplication);

/**
 * @swagger
 * components:
 *   schemas:
 *     InterviewInput:
 *       type: object
 *       properties:
 *         round:
 *           type: integer
 *           minimum: 1
 *           maximum: 20
 *           description: 면접 차수
 *         type:
 *           type: string
 *           enum: [ONLINE, OFFLINE, PHONE, OTHER]
 *         scheduledAt:
 *           type: string
 *           description: 면접 일시 (ISO 8601, 시간대 포함)
 *           example: "2026-12-10T14:00:00+09:00"
 *         location:
 *           type: string
 *           nullable: true
 *           maxLength: 200
 *         memo:
 *           type: string
 *           nullable: true
 *           maxLength: 1000
 */

/**
 * @swagger
 * /applications/{id}/history:
 *   get:
 *     summary: 단계 변경 기록 (오래된 순)
 *     description: 첫 행은 생성 시 최초 단계(fromStatus = null)입니다.
 *     tags: [Applications]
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
 *         description: 변경 기록 목록 (fromStatus, toStatus, memo, changedAt)
 *       404:
 *         description: 지원 내역이 없거나 다른 사용자의 지원 내역
 */
router.get("/:id/history", authenticate, applicationController.getStatusHistory);

/**
 * @swagger
 * /applications/{id}/interviews:
 *   get:
 *     summary: 면접 일정 목록 (일시순)
 *     tags: [Applications]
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
 *         description: 면접 일정 목록
 *       404:
 *         description: 지원 내역이 없거나 다른 사용자의 지원 내역
 *   post:
 *     summary: 면접 일정 추가
 *     tags: [Applications]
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
 *             allOf:
 *               - $ref: '#/components/schemas/InterviewInput'
 *               - required: [round, type, scheduledAt]
 *     responses:
 *       201:
 *         description: 추가된 면접 일정
 *       400:
 *         description: 검증 실패
 *       404:
 *         description: 지원 내역이 없거나 다른 사용자의 지원 내역
 */
router.get("/:id/interviews", authenticate, applicationController.getInterviews);
router.post(
  "/:id/interviews",
  authenticate,
  validate(createInterviewSchema),
  applicationController.createInterview,
);

/**
 * @swagger
 * /applications/{id}/interviews/{interviewId}:
 *   patch:
 *     summary: 면접 일정 수정 (보낸 항목만, 장소·메모는 null 로 지움)
 *     tags: [Applications]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *       - in: path
 *         name: interviewId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/InterviewInput'
 *     responses:
 *       200:
 *         description: 수정된 면접 일정
 *       400:
 *         description: 검증 실패 (스키마에 없는 필드 포함)
 *       404:
 *         description: 면접 일정이 없거나 다른 사용자의 일정
 *   delete:
 *     summary: 면접 일정 삭제
 *     tags: [Applications]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *       - in: path
 *         name: interviewId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: 삭제 성공
 *       404:
 *         description: 면접 일정이 없거나 다른 사용자의 일정
 */
router.patch(
  "/:id/interviews/:interviewId",
  authenticate,
  validate(updateInterviewSchema),
  applicationController.updateInterview,
);
router.delete("/:id/interviews/:interviewId", authenticate, applicationController.deleteInterview);

export default router;
