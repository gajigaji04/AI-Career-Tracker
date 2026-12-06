import { Router } from "express";
import * as publicJobController from "../controllers/publicJobPosting.controller";

const router = Router();

/**
 * @swagger
 * /public-job-postings:
 *   get:
 *     summary: 공개 채용 공고 목록·검색 (인증 불필요, 최신순 cursor 페이지네이션)
 *     tags: [PublicJobPostings]
 *     parameters:
 *       - in: query
 *         name: q
 *         schema:
 *           type: string
 *           maxLength: 100
 *         description: 회사명·직무·본문 부분 일치 (대소문자 무시)
 *       - in: query
 *         name: region
 *         schema:
 *           type: string
 *         description: 지역 (정확히 일치)
 *       - in: query
 *         name: employmentType
 *         schema:
 *           type: string
 *           enum: [FULL_TIME, CONTRACT, INTERN, PART_TIME, OTHER]
 *       - in: query
 *         name: career
 *         schema:
 *           type: string
 *           enum: [entry, 1-3, 4-7, 8+]
 *         description: 경력 구간. 공고의 경력 범위와 겹치면 포함 (경력 정보가 없는 공고는 제외)
 *       - in: query
 *         name: stack
 *         schema:
 *           type: array
 *           items:
 *             type: string
 *         style: form
 *         explode: true
 *         description: 기술 스택. 하나라도 일치하면 포함 (OR), 최대 10개
 *       - in: query
 *         name: closed
 *         schema:
 *           type: string
 *           enum: ["0", "1"]
 *         description: "1 이면 마감된 공고도 포함. 기본은 마감되지 않은 공고만"
 *       - in: query
 *         name: deadlineSoon
 *         schema:
 *           type: string
 *           enum: ["0", "1"]
 *         description: "1 이면 오늘(한국 시간)부터 7일 안에 마감되는 공고만"
 *       - in: query
 *         name: cursor
 *         schema:
 *           type: string
 *         description: 이전 응답의 nextCursor (URL 검색 조건과 별개로 넘긴다)
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 50
 *           default: 20
 *     responses:
 *       200:
 *         description: 공고 목록과 다음 페이지 cursor (마지막이면 null). 목록에는 본문(content)이 없다
 *       400:
 *         description: 쿼리 형식 오류 (cursor·limit·enum 값)
 */
router.get("/", publicJobController.listPublicJobPostings);

/**
 * @swagger
 * /public-job-postings/{id}:
 *   get:
 *     summary: 공개 채용 공고 상세 (인증 불필요, 게시된 공고만)
 *     tags: [PublicJobPostings]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: 공고 상세 (본문·출처·출처 갱신일 포함)
 *       404:
 *         description: 공고가 없거나 게시되지 않음
 */
router.get("/:id", publicJobController.getPublicJobPosting);

export default router;
