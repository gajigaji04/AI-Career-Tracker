import { z } from "zod";

/**
 * 날짜 문자열 ("2026-11-29" 또는 ISO 8601 "2026-11-29T10:00:00+09:00").
 * 형식만 보고 통과시키면 new Date() 가 Invalid Date 가 되어 DB 단계에서 500 이 나므로 실제로 해석되는지 확인한다.
 */
export const dateString = z
  .string()
  .min(1)
  .refine((value) => !Number.isNaN(Date.parse(value)), "올바른 날짜가 아닙니다.");
