import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.middleware";
import {
  answerMockInterview,
  getMockInterview,
  listMockInterviews,
  startMockInterview,
} from "../services/mockInterview.service";
import { pageListQuerySchema } from "../validations/listQuery";

export const startMockInterviewController = async (req: AuthRequest, res: Response) => {
  const result = await startMockInterview(req.userId!, req.body.applicationId as string);
  res.status(201).json({ success: true, data: result });
};

export const listMockInterviewsController = async (req: AuthRequest, res: Response) => {
  const result = pageListQuerySchema.safeParse(req.query);
  if (!result.success) {
    res.status(400).json({ success: false, errors: result.error.flatten() });
    return;
  }

  const page = await listMockInterviews(req.userId!, result.data);
  res.json({ success: true, data: page.items, nextCursor: page.nextCursor });
};

export const getMockInterviewController = async (req: AuthRequest, res: Response) => {
  const result = await getMockInterview(req.userId!, req.params.id as string);
  res.json({ success: true, data: result });
};

export const answerMockInterviewController = async (req: AuthRequest, res: Response) => {
  const result = await answerMockInterview(req.userId!, req.params.id as string, req.body.answer as string);
  res.json({ success: true, data: result });
};
