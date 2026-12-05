import { NextFunction, Request, Response, Router } from "express";
import multer from "multer";
import { authenticate } from "../middlewares/auth.middleware";
import { validate } from "../middlewares/validate.middleware";
import { aiLimiter } from "../middlewares/rateLimit.middleware";
import { AppError } from "../errors/AppError";
import {
  RESUME_FORMAT_ERROR,
  RESUME_SIZE_ERROR,
  RESUME_UPLOAD_REQUEST_ERROR,
} from "../services/resume.service";
import { analyzeResumeSchema } from "../validations/resume.validation";
import {
  uploadResumeController,
  getResumesController,
  deleteResumeController,
  analyzeResumeController,
  getResumeAnalysesController,
} from "../controllers/resume.controller";

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (_req, file, cb) => {
    const allowed = ["application/pdf", "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"];
    // 거부할 때 오류를 넘기지 않으면 req.file 이 비어 "파일이 없습니다." 로 잘못 응답하므로 형식 오류(400)를 넘긴다
    if (!allowed.includes(file.mimetype)) {
      cb(new AppError(RESUME_FORMAT_ERROR, 400));
      return;
    }
    cb(null, true);
  },
});

// multer 의 업로드 오류(용량 초과 등)는 AppError 가 아니라 500 으로 떨어지므로 400 으로 바꾼다
const uploadSingleFile = (req: Request, res: Response, next: NextFunction) => {
  upload.single("file")(req, res, (error?: unknown) => {
    if (error instanceof multer.MulterError) {
      const message =
        error.code === "LIMIT_FILE_SIZE" ? RESUME_SIZE_ERROR : RESUME_UPLOAD_REQUEST_ERROR;
      return next(new AppError(message, 400));
    }
    next(error);
  });
};

router.use(authenticate);

/**
 * @swagger
 * /resumes:
 *   get:
 *     summary: 이력서 목록 (version 내림차순, cursor 페이지네이션)
 *     description: 다운로드 URL 은 5분짜리 서명 URL 입니다. 서명 URL 은 응답에 담긴 항목에만 만듭니다.
 *     tags: [Resumes]
 *     security:
 *       - bearerAuth: []
 *     parameters:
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
 *         description: 이력서 목록 (data) 과 다음 페이지 cursor (nextCursor)
 *       401:
 *         description: 인증 필요
 */
router.get("/", getResumesController);
/**
 * @swagger
 * /resumes:
 *   post:
 *     summary: 이력서 업로드
 *     description: |
 *       PDF·DOC·DOCX 파일만 받습니다 (파일 시그니처 검증). 10MB 이하.
 *     tags: [Resumes]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required: [file]
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *     responses:
 *       201:
 *         description: 업로드된 이력서
 *       400:
 *         description: 형식 오류 / 10MB 초과 / 요청 형식 오류 (메시지로 구분)
 *       401:
 *         description: 인증 필요
 */
router.post("/", uploadSingleFile, uploadResumeController);
/**
 * @swagger
 * /resumes/{id}:
 *   delete:
 *     summary: 이력서 삭제
 *     description: S3 객체와 AI 분석 기록을 함께 삭제합니다.
 *     tags: [Resumes]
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
 *       404:
 *         description: 이력서가 없거나 본인 것이 아님
 */
router.delete("/:id", deleteResumeController);

/**
 * @swagger
 * /resumes/{id}/analyses:
 *   post:
 *     summary: 이력서 AI 분석 실행
 *     description: |
 *       저장된 이력서 파일(PDF·DOCX)에서 텍스트를 뽑아 강점·보완점·수정 제안을 분석합니다 (DOC 는 분석 불가).
 *       jobPostingId 를 보내면 그 공고의 요구사항 기준으로 분석합니다.
 *       요청 안에서 분석을 끝내고 결과를 저장합니다. 실패해도 FAILED 기록(사유)이 남습니다.
 *       AI 요청 제한(시간당 20회)이 적용됩니다.
 *     tags: [Resumes]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             additionalProperties: false
 *             properties:
 *               jobPostingId:
 *                 type: string
 *                 description: 기준 공고 ID (선택, 본인 공고만)
 *     responses:
 *       201:
 *         description: 완료된 분석 (status COMPLETED, summary, strengths, improvements, suggestions, jobPosting)
 *       400:
 *         description: 검증 실패 (스키마에 없는 필드 포함)
 *       404:
 *         description: 이력서 또는 기준 공고가 없거나 본인 것이 아님
 *       409:
 *         description: 같은 이력서의 분석이 이미 진행 중
 *       422:
 *         description: 텍스트를 뽑을 수 없는 파일 (DOC, 스캔 이미지 PDF, 암호·손상 파일). FAILED 기록에 사유 저장
 *       429:
 *         description: AI 요청 제한 초과
 *       502:
 *         description: 이력서 파일을 읽지 못했거나 AI 응답 실패. FAILED 기록에 사유 저장
 *   get:
 *     summary: 이력서 AI 분석 기록 (최신순 → id 순, cursor 페이지네이션)
 *     description: 2분 넘게 진행 중(PENDING)인 기록은 실패로 정리한 뒤 반환합니다.
 *     tags: [Resumes]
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
 *         description: 분석 기록 목록 (data) 과 다음 페이지 cursor (nextCursor)
 *       404:
 *         description: 이력서가 없거나 본인 것이 아님
 */
router.post("/:id/analyses", aiLimiter, validate(analyzeResumeSchema), analyzeResumeController);
router.get("/:id/analyses", getResumeAnalysesController);

export default router;
