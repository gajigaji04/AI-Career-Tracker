import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.middleware";
import * as githubService from "../services/github.service";
import { githubRepoIdSchema } from "../validations/github.validation";

/** 연결된 GitHub 계정의 공개 저장소 목록 (가져온 저장소 표시 포함) */
export const listRepos = async (req: AuthRequest, res: Response) => {
  const data = await githubService.listGithubRepos(req.userId!);
  res.status(200).json({ success: true, data });
};

/** 저장소를 프로젝트로 가져오기 */
export const importRepo = async (req: AuthRequest, res: Response) => {
  const result = githubRepoIdSchema.safeParse(req.params.repoId);
  if (!result.success) {
    res.status(400).json({ success: false, errors: result.error.flatten() });
    return;
  }

  const project = await githubService.importGithubRepo(req.userId!, result.data);
  res.status(201).json({ success: true, data: project });
};
