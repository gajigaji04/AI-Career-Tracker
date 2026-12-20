import { z } from "zod";
import { decodeCursor, type DateCursor, type NumberCursor } from "../services/pagination";

/** 한 번에 받을 수 있는 최대 개수 */
export const LIST_LIMIT_MAX = 50;

const dateCursorField = z
  .string()
  .max(500, "잘못된 cursor 입니다.")
  .transform((value, ctx) => {
    const cursor: DateCursor | null = decodeCursor(value, "date");
    if (!cursor) {
      ctx.addIssue({ code: "custom", message: "잘못된 cursor 입니다." });
      return z.NEVER;
    }
    return cursor;
  })
  .optional();

const numberCursorField = z
  .string()
  .max(500, "잘못된 cursor 입니다.")
  .transform((value, ctx) => {
    const cursor: NumberCursor | null = decodeCursor(value, "number");
    if (!cursor) {
      ctx.addIssue({ code: "custom", message: "잘못된 cursor 입니다." });
      return z.NEVER;
    }
    return cursor;
  })
  .optional();

const limitField = z.coerce
  .number()
  .int("limit 은 정수로 입력해주세요.")
  .min(1, "limit 은 1 이상이어야 합니다.")
  .max(LIST_LIMIT_MAX, `limit 은 ${LIST_LIMIT_MAX} 이하로 입력해주세요.`)
  .optional();

/**
 * 페이지 공통 쿼리: cursor(정렬 값 = 시각)·limit.
 * limit 이 없으면 전체를 돌려준다 (대시보드·AI 화면처럼 전체 목록을 쓰는 화면과의 호환).
 */
export const pageQueryShape = {
  cursor: dateCursorField,
  limit: limitField,
};

/** 목록 공통 쿼리: cursor·limit·q */
export const listQueryShape = {
  ...pageQueryShape,
  // 빈 검색어는 검색하지 않는 것으로 본다
  q: z
    .string()
    .trim()
    .max(100, "검색어는 100자 이하로 입력해주세요.")
    .transform((value) => value || undefined)
    .optional(),
};

/** GET /resumes/:id/analyses, GET /ai/analyses/:applicationId 의 cursor·limit */
export const pageListQuerySchema = z.object(pageQueryShape);
export type PageListQuery = z.infer<typeof pageListQuerySchema>;

/** GET /resumes 의 cursor·limit (정렬 값은 version 정수) */
export const resumeListQuerySchema = z.object({
  cursor: numberCursorField,
  limit: limitField,
});
export type ResumeListQuery = z.infer<typeof resumeListQuerySchema>;

/** 날짜만 있는 값 (YYYY-MM-DD) */
export const dateOnlyString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "날짜는 YYYY-MM-DD 형식으로 입력해주세요.")
  .refine((value) => !Number.isNaN(Date.parse(value)), "올바른 날짜가 아닙니다.");

/** 대소문자 무시 부분 일치 */
export const containsInsensitive = (q: string) => ({ contains: q, mode: "insensitive" as const });
