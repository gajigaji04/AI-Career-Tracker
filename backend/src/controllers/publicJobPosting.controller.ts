import { Request, Response } from "express";
import { publicJobQuerySchema } from "../validations/publicJob.validation";
import { getPublicJob, searchPublicJobs } from "../services/publicJobPosting.service";

/** 공개 목록: 인증 없이 조회한다. 쿼리 오류는 400 (CLAUDE.md 쿼리 검증 규칙) */
export const listPublicJobPostings = async (req: Request, res: Response) => {
  const parsed = publicJobQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ success: false, errors: parsed.error.flatten() });
    return;
  }

  const page = await searchPublicJobs(parsed.data);
  res.json({ success: true, data: page.items, nextCursor: page.nextCursor });
};

export const getPublicJobPosting = async (req: Request, res: Response) => {
  const posting = await getPublicJob(req.params.id as string);
  res.json({ success: true, data: posting });
};
