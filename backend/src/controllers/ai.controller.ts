import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.middleware";
import {
  deleteAiAnalysis,
  generateCoverLetter,
  generateInterviewQuestions,
  getAiAnalyses,
  getAiAnalysisRevisions,
  updateAiAnalysis,
} from "../services/ai.service";
import { getAiUsage } from "../services/aiUsage.service";
import { pageListQuerySchema } from "../validations/listQuery";

export const coverLetterController = async (req: AuthRequest, res: Response) => {
  const result = await generateCoverLetter(req.userId!, req.body.applicationId as string);
  res.status(201).json({ success: true, data: result });
};

export const interviewQuestionsController = async (req: AuthRequest, res: Response) => {
  const result = await generateInterviewQuestions(req.userId!, req.body.applicationId as string);
  res.status(201).json({ success: true, data: result });
};

export const getAiUsageController = async (req: AuthRequest, res: Response) => {
  const result = await getAiUsage(req.userId!);
  res.json({ success: true, data: result });
};

export const updateAiAnalysisController = async (req: AuthRequest, res: Response) => {
  const result = await updateAiAnalysis(req.userId!, req.params.id as string, req.body.editedContent as string | null);
  res.json({ success: true, data: result });
};

export const deleteAiAnalysisController = async (req: AuthRequest, res: Response) => {
  await deleteAiAnalysis(req.userId!, req.params.id as string);
  res.status(200).json({ success: true, message: "삭제 완료" });
};

export const getAiAnalysisRevisionsController = async (req: AuthRequest, res: Response) => {
  const result = pageListQuerySchema.safeParse(req.query);
  if (!result.success) {
    res.status(400).json({ success: false, errors: result.error.flatten() });
    return;
  }

  const page = await getAiAnalysisRevisions(req.userId!, req.params.id as string, result.data);
  res.json({ success: true, data: page.items, nextCursor: page.nextCursor });
};

export const getAiAnalysesController = async (req: AuthRequest, res: Response) => {
  const result = pageListQuerySchema.safeParse(req.query);
  if (!result.success) {
    res.status(400).json({ success: false, errors: result.error.flatten() });
    return;
  }

  const page = await getAiAnalyses(req.userId!, req.params.applicationId as string, result.data);
  res.json({ success: true, data: page.items, nextCursor: page.nextCursor });
};
