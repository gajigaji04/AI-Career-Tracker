import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.middleware";
import { uploadResume, getResumes, deleteResume } from "../services/resume.service";
import { analyzeResume, getResumeAnalyses } from "../services/resumeAnalysis.service";
import type { AnalyzeResumeDto } from "../validations/resume.validation";

export const uploadResumeController = async (req: AuthRequest, res: Response) => {
  if (!req.file) {
    res.status(400).json({ success: false, message: "파일이 없습니다." });
    return;
  }
  const resume = await uploadResume(req.userId!, req.file);
  res.status(201).json({ success: true, data: resume });
};

export const getResumesController = async (req: AuthRequest, res: Response) => {
  const resumes = await getResumes(req.userId!);
  res.json({ success: true, data: resumes });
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
  const analyses = await getResumeAnalyses(req.userId!, req.params.id as string);
  res.json({ success: true, data: analyses });
};
