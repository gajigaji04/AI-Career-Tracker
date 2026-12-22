import { z } from "zod";

/** POST /github/repos/:repoId/import — GitHub 저장소 ID 는 양의 정수 (문자열로 받는다) */
export const githubRepoIdSchema = z
  .string()
  .regex(/^[1-9]\d{0,19}$/, "올바른 GitHub 저장소 ID 가 아닙니다.");
