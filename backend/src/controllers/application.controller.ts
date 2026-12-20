import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.middleware";
import * as applicationService from "../services/application.service";
import * as interviewService from "../services/interview.service";
import { applicationListQuerySchema } from "../validations/application.validation";

export const createApplication = async (req: AuthRequest, res: Response) => {
  const application = await applicationService.createApplication(
    req.userId!,
    req.body,
  );

  res.status(201).json({
    success: true,
    data: application,
  });
};

export const getApplications = async (req: AuthRequest, res: Response) => {
  // validate 미들웨어는 body 만 검사하므로 쿼리는 여기서 같은 형식(400 + errors)으로 검증한다
  const result = applicationListQuerySchema.safeParse(req.query);
  if (!result.success) {
    res.status(400).json({ success: false, errors: result.error.flatten() });
    return;
  }

  const page = await applicationService.getApplications(req.userId!, result.data);

  res.status(200).json({
    success: true,
    data: page.items,
    nextCursor: page.nextCursor,
  });
};

export const getStatusCounts = async (req: AuthRequest, res: Response) => {
  const counts = await applicationService.getStatusCounts(req.userId!);

  res.status(200).json({
    success: true,
    data: counts,
  });
};

export const getApplicationById = async (req: AuthRequest, res: Response) => {
  const id = req.params.id as string;
  const application = await applicationService.getApplicationById(
    id,
    req.userId!,
  );

  res.status(200).json({
    success: true,
    data: application,
  });
};

export const updateApplication = async (req: AuthRequest, res: Response) => {
  const id = req.params.id as string;
  const application = await applicationService.updateApplication(
    id,
    req.userId!,
    req.body,
  );

  res.status(200).json({
    success: true,
    data: application,
  });
};

export const deleteApplication = async (req: AuthRequest, res: Response) => {
  const id = req.params.id as string;
  await applicationService.deleteApplication(id, req.userId!);

  res.status(200).json({
    success: true,
    message: "삭제 완료",
  });
};

export const getStatusHistory = async (req: AuthRequest, res: Response) => {
  const history = await applicationService.getStatusHistory(req.params.id as string, req.userId!);

  res.status(200).json({ success: true, data: history });
};

export const getInterviews = async (req: AuthRequest, res: Response) => {
  const interviews = await interviewService.getInterviews(req.params.id as string, req.userId!);

  res.status(200).json({ success: true, data: interviews });
};

export const createInterview = async (req: AuthRequest, res: Response) => {
  const interview = await interviewService.createInterview(req.params.id as string, req.userId!, req.body);

  res.status(201).json({ success: true, data: interview });
};

export const updateInterview = async (req: AuthRequest, res: Response) => {
  const interview = await interviewService.updateInterview(
    req.params.id as string,
    req.params.interviewId as string,
    req.userId!,
    req.body,
  );

  res.status(200).json({ success: true, data: interview });
};

export const deleteInterview = async (req: AuthRequest, res: Response) => {
  await interviewService.deleteInterview(req.params.id as string, req.params.interviewId as string, req.userId!);

  res.status(200).json({ success: true, message: "삭제 완료" });
};
