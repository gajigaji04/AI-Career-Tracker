import { z } from "zod";

/**
 * POST /resumes/:id/analyses — 기준 공고(선택). body 없이 보내면 일반 기준으로 분석한다.
 * Express 5 는 body 가 없으면 req.body 가 undefined 라 optional 로 받는다.
 */
export const analyzeResumeSchema = z
  .object({
    jobPostingId: z.string().trim().min(1, "공고 ID 가 올바르지 않습니다.").optional(),
  })
  .strict()
  .optional();

export type AnalyzeResumeDto = z.infer<typeof analyzeResumeSchema>;
