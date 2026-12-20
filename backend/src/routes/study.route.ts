import { Router } from "express";
import * as studyController from "../controllers/study.controller";
import { authenticate } from "../middlewares/auth.middleware";
import { validate } from "../middlewares/validate.middleware";
import { createStudySchema, updateStudySchema } from "../validations/study.validation";

const router = Router();

/**
 * @swagger
 * tags:
 *   name: Studies
 *   description: 학습 기록 API
 */

/**
 * @swagger
 * /studies:
 *   post:
 *     summary: 학습 기록 생성
 *     tags: [Studies]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - title
 *               - content
 *               - category
 *               - studyTime
 *               - studyDate
 *             properties:
 *               title:
 *                 type: string
 *                 example: TypeScript 기초
 *               content:
 *                 type: string
 *                 example: 타입 시스템 공부
 *               category:
 *                 type: string
 *                 example: 프로그래밍
 *               studyTime:
 *                 type: number
 *                 example: 120
 *               studyDate:
 *                 type: string
 *                 example: "2026-06-15"
 *     responses:
 *       201:
 *         description: 생성 성공
 *       401:
 *         description: 인증 필요
 */
router.post(
  "/",
  authenticate,
  validate(createStudySchema),
  studyController.createStudy,
);

/**
 * @swagger
 * /studies:
 *   get:
 *     summary: 학습 기록 목록 조회 (검색·기간 필터·cursor 페이지네이션)
 *     description: 학습 날짜 최신순, 같은 날짜는 id 역순
 *     tags: [Studies]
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
 *         description: 제목·내용·카테고리 부분 일치 검색, 대소문자 무시
 *       - in: query
 *         name: from
 *         schema:
 *           type: string
 *           example: "2026-11-01"
 *         description: 학습 날짜 시작 (YYYY-MM-DD, 포함)
 *       - in: query
 *         name: to
 *         schema:
 *           type: string
 *           example: "2026-11-30"
 *         description: 학습 날짜 끝 (YYYY-MM-DD, 포함). from 보다 앞이면 400
 *     responses:
 *       200:
 *         description: 목록과 다음 페이지 cursor
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data:
 *                 - id: "study-1"
 *                   title: "TypeScript 기초"
 *                   content: "타입 시스템 공부"
 *                   category: "프로그래밍"
 *                   studyTime: 120
 *                   studyDate: "2026-12-01T00:00:00.000Z"
 *               nextCursor: "WyIyMDI2LTEyLTAxVDAwOjAwOjAwLjAwMFoiLCJpZC0xIl0"
 *       400:
 *         description: 쿼리 검증 실패 (limit 범위, cursor 형식 등)
 *       401:
 *         description: 인증 필요
 */
router.get("/", authenticate, studyController.getStudies);

/**
 * @swagger
 * /studies/{id}:
 *   get:
 *     summary: 학습 기록 단건 조회
 *     tags: [Studies]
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
 *         description: 학습 기록 반환
 *       404:
 *         description: 존재하지 않음
 */
router.get("/:id", authenticate, studyController.getStudyById);

/**
 * @swagger
 * /studies/{id}:
 *   patch:
 *     summary: 학습 기록 수정
 *     tags: [Studies]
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
 *               title:
 *                 type: string
 *               content:
 *                 type: string
 *               category:
 *                 type: string
 *               studyTime:
 *                 type: number
 *               studyDate:
 *                 type: string
 *     responses:
 *       200:
 *         description: 수정 성공
 *       404:
 *         description: 존재하지 않음
 */
router.patch("/:id", authenticate, validate(updateStudySchema), studyController.updateStudy);

/**
 * @swagger
 * /studies/{id}:
 *   delete:
 *     summary: 학습 기록 삭제
 *     tags: [Studies]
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
router.delete("/:id", authenticate, studyController.deleteStudy);

export default router;
