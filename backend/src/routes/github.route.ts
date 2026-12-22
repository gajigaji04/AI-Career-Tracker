import { Router } from "express";
import * as githubController from "../controllers/github.controller";
import { authenticate } from "../middlewares/auth.middleware";
import { githubLimiter } from "../middlewares/rateLimit.middleware";

const router = Router();

/**
 * @swagger
 * tags:
 *   name: GitHub
 *   description: GitHub 공개 저장소를 프로젝트로 가져오기 (프로필에 연결된 GitHub 계정 기준, 토큰 저장 없음)
 */

/**
 * @swagger
 * /github/repos:
 *   get:
 *     summary: 연결된 GitHub 계정의 공개 저장소 목록
 *     description: |
 *       프로필에 연결된 GitHub 계정(소셜 로그인 연결)의 공개 저장소를 최근 업데이트순으로 최대 100개 돌려줍니다.
 *       연결된 GitHub 계정이 없으면 connected 가 false 이고 repos 는 빈 배열입니다.
 *       이미 가져온 저장소는 importedProjectId 에 프로젝트 id 가 있습니다.
 *     tags: [GitHub]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: 조회 성공
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data:
 *                 connected: true
 *                 login: octocat
 *                 repos:
 *                   - id: "1296269"
 *                     name: Hello-World
 *                     fullName: octocat/Hello-World
 *                     description: My first repository on GitHub!
 *                     htmlUrl: https://github.com/octocat/Hello-World
 *                     language: null
 *                     topics: []
 *                     stars: 3000
 *                     fork: false
 *                     archived: false
 *                     updatedAt: "2026-12-01T00:00:00Z"
 *                     importedProjectId: null
 *       401:
 *         description: 인증 필요
 *       404:
 *         description: 연결된 GitHub 계정을 GitHub 에서 찾을 수 없음
 *       429:
 *         description: 요청이 너무 많음 (15분 20회)
 *       502:
 *         description: GitHub 연결 실패
 *       503:
 *         description: GitHub 요청 한도 초과
 */
router.get("/repos", authenticate, githubLimiter, githubController.listRepos);

/**
 * @swagger
 * /github/repos/{repoId}/import:
 *   post:
 *     summary: GitHub 저장소를 프로젝트로 가져오기
 *     description: |
 *       서버가 저장소를 GitHub 에서 다시 조회해 연결된 GitHub 계정의 공개 저장소인지 확인한 뒤 프로젝트를 만듭니다.
 *       제목은 저장소 이름, 설명은 저장소 설명(없으면 안내 문구), GitHub 주소, 배포 주소(homepage 가 http·https 일 때),
 *       기술 스택은 언어(코드 양 순)와 토픽으로 채웁니다 (최대 10개). 같은 저장소는 한 번만 가져올 수 있습니다.
 *     tags: [GitHub]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: repoId
 *         required: true
 *         schema:
 *           type: string
 *           example: "1296269"
 *         description: GitHub 저장소 숫자 ID
 *     responses:
 *       201:
 *         description: 가져오기 성공 (만든 프로젝트)
 *       400:
 *         description: 저장소 ID 형식 오류
 *       401:
 *         description: 인증 필요
 *       403:
 *         description: GitHub 계정 미연결 또는 연결된 계정의 공개 저장소가 아님
 *       404:
 *         description: 저장소 없음
 *       409:
 *         description: 이미 가져온 저장소
 *       429:
 *         description: 요청이 너무 많음 (15분 20회)
 *       502:
 *         description: GitHub 연결 실패
 *       503:
 *         description: GitHub 요청 한도 초과
 */
router.post("/repos/:repoId/import", authenticate, githubLimiter, githubController.importRepo);

export default router;
