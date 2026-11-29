import { z } from "zod";
import { dateString } from "./common";

const statusSchema = z.enum(["APPLIED", "DOCUMENT_PASS", "INTERVIEW", "FINAL_PASS", "REJECTED"]);

export const createApplicationSchema = z.object({
  companyName: z.string().min(1),
  position: z.string().min(1),
  status: statusSchema,
  appliedAt: dateString.optional(),
  // 공고 마감일·면접 일시 (선택)
  deadlineAt: dateString.optional(),
  interviewAt: dateString.optional(),
  memo: z.string().optional(),
});

export const updateApplicationSchema = z
  .object({
    companyName: z.string().min(1).optional(),
    position: z.string().min(1).optional(),
    status: statusSchema.optional(),
    // null 이면 입력했던 날짜를 지운다
    deadlineAt: dateString.nullable().optional(),
    interviewAt: dateString.nullable().optional(),
    memo: z.string().optional(),
  })
  .strict();
