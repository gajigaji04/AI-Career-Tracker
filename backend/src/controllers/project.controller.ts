import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.middleware";
import * as projectService from "../services/project.service";
import { projectListQuerySchema } from "../validations/project.validation";

export const createProject = async (req: AuthRequest, res: Response) => {
  const project = await projectService.createProject(req.userId!, req.body);

  res.status(201).json({
    success: true,
    data: project,
  });
};

export const getProjects = async (req: AuthRequest, res: Response) => {
  // validate 미들웨어는 body 만 검사하므로 쿼리는 여기서 같은 형식(400 + errors)으로 검증한다
  const result = projectListQuerySchema.safeParse(req.query);
  if (!result.success) {
    res.status(400).json({ success: false, errors: result.error.flatten() });
    return;
  }

  const page = await projectService.getProjects(req.userId!, result.data);

  res.status(200).json({
    success: true,
    data: page.items,
    nextCursor: page.nextCursor,
  });
};

export const getProjectTechStacks = async (req: AuthRequest, res: Response) => {
  const stacks = await projectService.getProjectTechStacks(req.userId!);

  res.status(200).json({
    success: true,
    data: stacks,
  });
};

export const getProjectById = async (req: AuthRequest, res: Response) => {
  const id = req.params.id as string;
  const project = await projectService.getProjectById(id, req.userId!);

  res.status(200).json({
    success: true,
    data: project,
  });
};

export const updateProject = async (req: AuthRequest, res: Response) => {
  const id = req.params.id as string;
  const project = await projectService.updateProject(
    id,
    req.userId!,
    req.body,
  );

  res.status(200).json({
    success: true,
    data: project,
  });
};

export const deleteProject = async (req: AuthRequest, res: Response) => {
  const id = req.params.id as string;
  await projectService.deleteProject(id, req.userId!);

  res.status(200).json({
    success: true,
    message: "삭제 완료",
  });
};
