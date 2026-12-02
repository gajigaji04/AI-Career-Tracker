import { z } from "zod";
import { decodeCursor } from "../services/pagination";

/** 한 번에 받을 수 있는 최대 개수 */
export const LIST_LIMIT_MAX = 50;

/**
 * 목록 공통 쿼리: cursor·limit·q.
 * limit 이 없으면 전체를 돌려준다 (대시보드·AI 화면처럼 전체 목록을 쓰는 화면과의 호환).
 */
export const listQueryShape = {
  cursor: z
    .string()
    .max(500, "잘못된 cursor 입니다.")
    .transform((value, ctx) => {
      const cursor = decodeCursor(value);
      if (!cursor) {
        ctx.addIssue({ code: "custom", message: "잘못된 cursor 입니다." });
        return z.NEVER;
      }
      return cursor;
    })
    .optional(),
  limit: z.coerce
    .number()
    .int("limit 은 정수로 입력해주세요.")
    .min(1, "limit 은 1 이상이어야 합니다.")
    .max(LIST_LIMIT_MAX, `limit 은 ${LIST_LIMIT_MAX} 이하로 입력해주세요.`)
    .optional(),
  // 빈 검색어는 검색하지 않는 것으로 본다
  q: z
    .string()
    .trim()
    .max(100, "검색어는 100자 이하로 입력해주세요.")
    .transform((value) => value || undefined)
    .optional(),
};

/** 날짜만 있는 값 (YYYY-MM-DD) */
export const dateOnlyString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "날짜는 YYYY-MM-DD 형식으로 입력해주세요.")
  .refine((value) => !Number.isNaN(Date.parse(value)), "올바른 날짜가 아닙니다.");

/** 대소문자 무시 부분 일치 */
export const containsInsensitive = (q: string) => ({ contains: q, mode: "insensitive" as const });
