import { z } from "zod";
import { pageQueryShape, listQueryShape } from "./listQuery";

/** 한 페이지 기본·최대 개수 (공개 공고 목록) */
export const PUBLIC_JOB_LIMIT_DEFAULT = 20;
export const PUBLIC_JOB_LIMIT_MAX = 50;

export const EMPLOYMENT_TYPES = ["FULL_TIME", "CONTRACT", "INTERN", "PART_TIME", "OTHER"] as const;
export const CAREER_LEVELS = ["entry", "1-3", "4-7", "8+"] as const;
export type CareerLevel = (typeof CAREER_LEVELS)[number];

/** 쿼리 플래그: "1" 이면 true, "0" 이면 false, 없으면 undefined */
const flagField = z
  .enum(["0", "1"], { error: "플래그는 0 또는 1 로 입력해주세요." })
  .transform((value) => value === "1")
  .optional();

/** 기술 스택: 반복 파라미터(?stack=A&stack=B) 또는 단일 값 */
const stackField = z
  .union([z.string(), z.array(z.string())])
  .transform((value) =>
    (Array.isArray(value) ? value : [value])
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
  )
  .pipe(
    z
      .array(z.string().max(30, "기술 스택은 30자 이하로 입력해주세요."))
      .max(10, "기술 스택은 10개까지 선택할 수 있습니다."),
  )
  .optional();

/** GET /public-job-postings 쿼리 */
export const publicJobQuerySchema = z.object({
  ...pageQueryShape,
  limit: z.coerce
    .number()
    .int("limit 은 정수로 입력해주세요.")
    .min(1, "limit 은 1 이상이어야 합니다.")
    .max(PUBLIC_JOB_LIMIT_MAX, `limit 은 ${PUBLIC_JOB_LIMIT_MAX} 이하로 입력해주세요.`)
    .optional(),
  q: listQueryShape.q,
  region: z
    .string()
    .trim()
    .max(50, "지역은 50자 이하로 입력해주세요.")
    .transform((value) => value || undefined)
    .optional(),
  employmentType: z.enum(EMPLOYMENT_TYPES, { error: "고용 형태 값이 올바르지 않습니다." }).optional(),
  career: z.enum(CAREER_LEVELS, { error: "경력 값이 올바르지 않습니다." }).optional(),
  stack: stackField,
  closed: flagField,
  deadlineSoon: flagField,
});

export type PublicJobQuery = z.infer<typeof publicJobQuerySchema>;
