import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.middleware";
import { answerMockInterview, getMockInterview, startMockInterview } from "../services/mockInterview.service";

export const startMockInterviewController = async (req: AuthRequest, res: Response) => {
  const result = await startMockInterview(req.userId!, req.body.applicationId as string);
  res.status(201).json({ success: true, data: result });
};

export const getMockInterviewController = async (req: AuthRequest, res: Response) => {
  const result = await getMockInterview(req.userId!, req.params.id as string);
  res.json({ success: true, data: result });
};

export const answerMockInterviewController = async (req: AuthRequest, res: Response) => {
  const result = await answerMockInterview(req.userId!, req.params.id as string, req.body.answer as string);
  res.json({ success: true, data: result });
};
