import { z } from "zod";
import { dateString } from "./common";
import { listQueryShape } from "./listQuery";

const statusSchema = z.enum(["APPLIED", "DOCUMENT_PASS", "INTERVIEW", "FINAL_PASS", "REJECTED"]);

export const createApplicationSchema = z.object({
  companyName: z.string().min(1),
  position: z.string().min(1),
  status: statusSchema,
  appliedAt: dateString.optional(),
  // 공고 마감일 (선택). 면접 일정은 /applications/:id/interviews 로 따로 등록
  deadlineAt: dateString.optional(),
  memo: z.string().optional(),
});

export const updateApplicationSchema = z
  .object({
    companyName: z.string().min(1).optional(),
    position: z.string().min(1).optional(),
    status: statusSchema.optional(),
    // 단계가 실제로 바뀔 때 변경 기록에 남길 메모 (단계가 그대로면 무시)
    statusMemo: z.string().trim().max(500, "단계 변경 메모는 500자 이하로 입력해주세요.").optional(),
    // null 이면 입력했던 날짜를 지운다
    deadlineAt: dateString.nullable().optional(),
    memo: z.string().optional(),
  })
  .strict();

export type UpdateApplicationDto = z.infer<typeof updateApplicationSchema>;

/** GET /applications?cursor=&limit=&q=&status= */
export const applicationListQuerySchema = z.object({
  ...listQueryShape,
  status: statusSchema.optional(),
});

export type ApplicationListQuery = z.infer<typeof applicationListQuerySchema>;

// ── 면접 일정 ──────────────────────────────────────────────────────────────

export const INTERVIEW_TYPES = ["ONLINE", "OFFLINE", "PHONE", "OTHER"] as const;

const roundSchema = z
  .number()
  .int("면접 차수는 정수로 입력해주세요.")
  .min(1, "면접 차수는 1 이상이어야 합니다.")
  .max(20, "면접 차수는 20 이하로 입력해주세요.");
// 빈 문자열은 입력을 지운 것으로 보고 null 로 저장
const locationSchema = z
  .string()
  .trim()
  .max(200, "장소는 200자 이하로 입력해주세요.")
  .transform((value) => value || null);
const interviewMemoSchema = z
  .string()
  .trim()
  .max(1000, "메모는 1000자 이하로 입력해주세요.")
  .transform((value) => value || null);

export const createInterviewSchema = z.object({
  round: roundSchema,
  type: z.enum(INTERVIEW_TYPES),
  // 시각이 있는 값이라 시간대를 포함한 ISO 문자열로 받는다 (예: 2026-12-10T14:00:00+09:00)
  scheduledAt: dateString,
  location: locationSchema.optional(),
  memo: interviewMemoSchema.optional(),
});

export const updateInterviewSchema = z
  .object({
    round: roundSchema,
    type: z.enum(INTERVIEW_TYPES),
    scheduledAt: dateString,
    location: locationSchema.nullable(),
    memo: interviewMemoSchema.nullable(),
  })
  .partial()
  .strict()
  .refine((body) => Object.keys(body).length > 0, "수정할 항목이 없습니다.");

export type CreateInterviewDto = z.infer<typeof createInterviewSchema>;
export type UpdateInterviewDto = z.infer<typeof updateInterviewSchema>;
