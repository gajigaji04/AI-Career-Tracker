import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.middleware";
import { generateCoverLetter, generateInterviewQuestions, getAiAnalyses } from "../services/ai.service";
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

export const getAiAnalysesController = async (req: AuthRequest, res: Response) => {
  const result = pageListQuerySchema.safeParse(req.query);
  if (!result.success) {
    res.status(400).json({ success: false, errors: result.error.flatten() });
    return;
  }

  const page = await getAiAnalyses(req.userId!, req.params.applicationId as string, result.data);
  res.json({ success: true, data: page.items, nextCursor: page.nextCursor });
};
