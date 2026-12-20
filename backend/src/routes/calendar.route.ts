import { Router } from "express";
import * as calendarController from "../controllers/calendar.controller";
import { authenticate } from "../middlewares/auth.middleware";

const router = Router();

/**
 * @swagger
 * tags:
 *   name: Calendar
 *   description: 학습·지원 일정 캘린더 API
 */

/**
 * @swagger
 * /calendar:
 *   get:
 *     summary: 기간 안의 일정 조회 (학습 기록, 지원일·공고 마감일·면접 일시, 채용 공고 마감일)
 *     description: |
 *       from 이상 to 미만의 일정을 날짜순으로 반환합니다. 조회 기간은 최대 400일입니다.
 *       지원 내역 하나에서 지원일·마감일·면접일이 각각 기간 안에 있으면 일정이 여러 개 나옵니다.
 *       채용 공고 마감일(JOB_POSTING_DEADLINE)은 지원 내역이 연결되지 않은 공고만 포함합니다
 *       (연결된 공고는 지원 내역의 마감일 DEADLINE 으로 표시).
 *     tags: [Calendar]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: from
 *         required: true
 *         schema:
 *           type: string
 *           example: "2026-10-31T15:00:00.000Z"
 *       - in: query
 *         name: to
 *         required: true
 *         schema:
 *           type: string
 *           example: "2026-11-30T15:00:00.000Z"
 *     responses:
 *       200:
 *         description: 일정 목록
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data:
 *                 - type: STUDY
 *                   date: "2026-11-20T00:00:00.000Z"
 *                   studyId: "study-1"
 *                   title: "React Query 정리"
 *                   category: "Frontend"
 *                   studyTime: 90
 *                 - type: INTERVIEW
 *                   date: "2026-11-21T05:00:00.000Z"
 *                   applicationId: "app-1"
 *                   companyName: "카카오"
 *                   position: "프론트엔드 개발자"
 *                   status: "INTERVIEW"
 *                 - type: JOB_POSTING_DEADLINE
 *                   date: "2026-11-25T00:00:00.000Z"
 *                   jobPostingId: "posting-1"
 *                   companyName: "네이버"
 *                   position: "백엔드 개발자"
 *       400:
 *         description: 날짜 형식 오류, to 가 from 보다 앞섬, 기간 400일 초과
 *       401:
 *         description: 인증 필요
 */
router.get("/", authenticate, calendarController.getCalendarEvents);

export default router;
