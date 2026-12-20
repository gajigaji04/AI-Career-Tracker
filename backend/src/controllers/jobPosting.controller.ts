import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.middleware";
import * as jobPostingService from "../services/jobPosting.service";
import * as jobFitService from "../services/jobFit.service";
import { jobPostingQuerySchema } from "../validations/jobPosting.validation";

export const createJobPosting = async (req: AuthRequest, res: Response) => {
  const posting = await jobPostingService.createJobPosting(req.userId!, req.body);
  res.status(201).json({ success: true, data: posting });
};

export const getJobPostings = async (req: AuthRequest, res: Response) => {
  // validate 미들웨어는 body 만 검사하므로 쿼리는 여기서 같은 형식(400 + errors)으로 검증한다
  const result = jobPostingQuerySchema.safeParse(req.query);
  if (!result.success) {
    res.status(400).json({ success: false, errors: result.error.flatten() });
    return;
  }

  const postings = await jobPostingService.getJobPostings(req.userId!, result.data);
  res.status(200).json({ success: true, data: postings });
};

export const getJobPostingById = async (req: AuthRequest, res: Response) => {
  const posting = await jobPostingService.getJobPostingById(req.params.id as string, req.userId!);
  res.status(200).json({ success: true, data: posting });
};

export const updateJobPosting = async (req: AuthRequest, res: Response) => {
  const posting = await jobPostingService.updateJobPosting(req.params.id as string, req.userId!, req.body);
  res.status(200).json({ success: true, data: posting });
};

export const deleteJobPosting = async (req: AuthRequest, res: Response) => {
  await jobPostingService.deleteJobPosting(req.params.id as string, req.userId!);
  res.status(200).json({ success: true, message: "삭제 완료" });
};

export const createApplicationFromJobPosting = async (req: AuthRequest, res: Response) => {
  const application = await jobPostingService.createApplicationFromJobPosting(
    req.params.id as string,
    req.userId!,
  );
  res.status(201).json({ success: true, data: application });
};

export const analyzeJobFit = async (req: AuthRequest, res: Response) => {
  const analysis = await jobFitService.analyzeJobFit(req.userId!, req.params.id as string);
  res.status(201).json({ success: true, data: analysis });
};

export const getFitAnalyses = async (req: AuthRequest, res: Response) => {
  const analyses = await jobFitService.getFitAnalyses(req.userId!, req.params.id as string);
  res.status(200).json({ success: true, data: analyses });
};
