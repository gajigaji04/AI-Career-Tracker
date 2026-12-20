import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.middleware";
import * as studyService from "../services/study.service";
import { studyListQuerySchema } from "../validations/study.validation";

export const createStudy = async (req: AuthRequest, res: Response) => {
  const study = await studyService.createStudy(req.userId!, req.body);

  res.status(201).json({
    success: true,
    data: study,
  });
};

export const getStudies = async (req: AuthRequest, res: Response) => {
  // validate 미들웨어는 body 만 검사하므로 쿼리는 여기서 같은 형식(400 + errors)으로 검증한다
  const result = studyListQuerySchema.safeParse(req.query);
  if (!result.success) {
    res.status(400).json({ success: false, errors: result.error.flatten() });
    return;
  }

  const page = await studyService.getStudies(req.userId!, result.data);

  res.status(200).json({
    success: true,
    data: page.items,
    nextCursor: page.nextCursor,
  });
};

export const getStudyById = async (req: AuthRequest, res: Response) => {
  const id = req.params.id as string;
  const study = await studyService.getStudyById(id, req.userId!);

  res.status(200).json({
    success: true,
    data: study,
  });
};

export const updateStudy = async (req: AuthRequest, res: Response) => {
  const id = req.params.id as string;
  const study = await studyService.updateStudy(
    id,
    req.userId!,
    req.body,
  );

  res.status(200).json({
    success: true,
    data: study,
  });
};

export const deleteStudy = async (req: AuthRequest, res: Response) => {
  const id = req.params.id as string;
  await studyService.deleteStudy(id, req.userId!);

  res.status(200).json({
    success: true,
    message: "삭제 완료",
  });
};
