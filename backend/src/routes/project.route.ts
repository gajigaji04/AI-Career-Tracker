import { Router } from "express";
import * as projectController from "../controllers/project.controller";
import { authenticate } from "../middlewares/auth.middleware";
import { validate } from "../middlewares/validate.middleware";
import { createProjectSchema, updateProjectSchema } from "../validations/project.validation";

const router = Router();

/**
 * @swagger
 * tags:
 *   name: Projects
 *   description: 프로젝트 관리 API
 */

/**
 * @swagger
 * /projects:
 *   post:
 *     summary: 프로젝트 생성
 *     tags: [Projects]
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
 *               - description
 *               - techStack
 *             properties:
 *               title:
 *                 type: string
 *                 example: AI CareerHub
 *               description:
 *                 type: string
 *                 example: AI 기반 취업 관리 플랫폼
 *               githubUrl:
 *                 type: string
 *                 example: https://github.com/user/repo
 *               deployUrl:
 *                 type: string
 *                 example: https://myapp.vercel.app
 *               techStack:
 *                 type: string
 *                 example: TypeScript, Node.js, Prisma
 *     responses:
 *       201:
 *         description: 생성 성공
 *       401:
 *         description: 인증 필요
 */
router.post(
  "/",
  authenticate,
  validate(createProjectSchema),
  projectController.createProject,
);

/**
 * @swagger
 * /projects:
 *   get:
 *     summary: 프로젝트 목록 조회 (검색·기술 스택 필터·cursor 페이지네이션)
 *     description: 등록일 최신순, 같은 시각은 id 역순
 *     tags: [Projects]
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
 *         description: 제목·설명 부분 일치 검색, 대소문자 무시
 *       - in: query
 *         name: techStack
 *         schema:
 *           type: string
 *           example: React
 *         description: 이 기술 스택을 포함한 프로젝트만 (정확히 일치)
 *     responses:
 *       200:
 *         description: 목록과 다음 페이지 cursor
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data:
 *                 - id: "project-1"
 *                   title: "CareerHub"
 *                   description: "취업 준비 관리 서비스"
 *                   techStack: ["React", "Express"]
 *               nextCursor: "WyIyMDI2LTEyLTAxVDAwOjAwOjAwLjAwMFoiLCJpZC0xIl0"
 *       400:
 *         description: 쿼리 검증 실패 (limit 범위, cursor 형식 등)
 *       401:
 *         description: 인증 필요
 */
router.get("/", authenticate, projectController.getProjects);

/**
 * @swagger
 * /projects/tech-stacks:
 *   get:
 *     summary: 내 프로젝트에 쓰인 기술 스택 목록 (목록 필터 선택지)
 *     description: 중복·빈 값을 빼고 가나다·알파벳순으로 반환
 *     tags: [Projects]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: 기술 스택 목록
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data: ["Express", "React", "TypeScript"]
 *       401:
 *         description: 인증 필요
 */
router.get("/tech-stacks", authenticate, projectController.getProjectTechStacks);

/**
 * @swagger
 * /projects/{id}:
 *   get:
 *     summary: 프로젝트 단건 조회
 *     tags: [Projects]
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
 *         description: 프로젝트 반환
 *       404:
 *         description: 존재하지 않음
 */
router.get("/:id", authenticate, projectController.getProjectById);

/**
 * @swagger
 * /projects/{id}:
 *   patch:
 *     summary: 프로젝트 수정
 *     tags: [Projects]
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
 *               description:
 *                 type: string
 *               githubUrl:
 *                 type: string
 *                 nullable: true
 *                 description: 빈 문자열이나 null 이면 지움
 *               deployUrl:
 *                 type: string
 *                 nullable: true
 *                 description: 빈 문자열이나 null 이면 지움
 *               techStack:
 *                 type: string
 *     responses:
 *       200:
 *         description: 수정 성공
 *       404:
 *         description: 존재하지 않음
 */
router.patch("/:id", authenticate, validate(updateProjectSchema), projectController.updateProject);

/**
 * @swagger
 * /projects/{id}:
 *   delete:
 *     summary: 프로젝트 삭제
 *     tags: [Projects]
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
router.delete("/:id", authenticate, projectController.deleteProject);

export default router;
