import { z } from "zod";
import { listQueryShape } from "./listQuery";

// URL 은 선택 항목. 빈 문자열·null 은 "값 없음"(null)으로 저장해서, 수정 때 비우면 기존 값이 지워지게 한다
const optionalUrl = z
  .union([z.string().url(), z.literal(""), z.null()])
  .transform((value) => (value === "" ? null : value))
  .optional();

export const createProjectSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),

  githubUrl: optionalUrl,

  deployUrl: optionalUrl,

  techStack: z.string().min(1),
});

// 수정은 부분 업데이트. 스키마에 없는 필드(userId 등)가 오면 400
export const updateProjectSchema = createProjectSchema.partial().strict();

/** GET /projects?cursor=&limit=&q=&techStack= — techStack 은 정확히 일치하는 스택 하나 */
export const projectListQuerySchema = z.object({
  ...listQueryShape,
  techStack: z.string().trim().min(1).max(50, "기술 스택은 50자 이하로 입력해주세요.").optional(),
});

export type ProjectListQuery = z.infer<typeof projectListQuerySchema>;
