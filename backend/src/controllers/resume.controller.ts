import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.middleware";
import { uploadResume, getResumes, deleteResume } from "../services/resume.service";
import { analyzeResume, getResumeAnalyses } from "../services/resumeAnalysis.service";
import type { AnalyzeResumeDto } from "../validations/resume.validation";
import { pageListQuerySchema, resumeListQuerySchema } from "../validations/listQuery";

export const uploadResumeController = async (req: AuthRequest, res: Response) => {
  if (!req.file) {
    res.status(400).json({ success: false, message: "파일이 없습니다." });
    return;
  }
  const resume = await uploadResume(req.userId!, req.file);
  res.status(201).json({ success: true, data: resume });
};

export const getResumesController = async (req: AuthRequest, res: Response) => {
  // validate 미들웨어는 body 만 검사하므로 쿼리는 여기서 같은 형식(400 + errors)으로 검증한다
  const result = resumeListQuerySchema.safeParse(req.query);
  if (!result.success) {
    res.status(400).json({ success: false, errors: result.error.flatten() });
    return;
  }

  const page = await getResumes(req.userId!, result.data);
  res.json({ success: true, data: page.items, nextCursor: page.nextCursor });
};

export const deleteResumeController = async (req: AuthRequest, res: Response) => {
  await deleteResume(req.params.id as string, req.userId!);
  res.json({ success: true, message: "삭제 완료" });
};

export const analyzeResumeController = async (req: AuthRequest, res: Response) => {
  const body = req.body as AnalyzeResumeDto;
  const analysis = await analyzeResume(req.userId!, req.params.id as string, body?.jobPostingId);
  res.status(201).json({ success: true, data: analysis });
};

export const getResumeAnalysesController = async (req: AuthRequest, res: Response) => {
  const result = pageListQuerySchema.safeParse(req.query);
  if (!result.success) {
    res.status(400).json({ success: false, errors: result.error.flatten() });
    return;
  }

  const page = await getResumeAnalyses(req.userId!, req.params.id as string, result.data);
  res.json({ success: true, data: page.items, nextCursor: page.nextCursor });
};
