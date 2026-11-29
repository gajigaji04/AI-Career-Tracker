import { z } from "zod";
import { dateString } from "./common";

/** 연간 보기(윤년 366일)에 앞뒤 여유를 둔 최대 조회 기간 */
export const MAX_CALENDAR_RANGE_DAYS = 400;
const DAY_MS = 24 * 60 * 60 * 1000;

/** GET /calendar?from=&to= — from 이상, to 미만 */
export const calendarQuerySchema = z
  .object({
    from: dateString,
    to: dateString,
  })
  .refine(({ from, to }) => Date.parse(from) < Date.parse(to), {
    message: "to 는 from 보다 뒤여야 합니다.",
    path: ["to"],
  })
  .refine(({ from, to }) => Date.parse(to) - Date.parse(from) <= MAX_CALENDAR_RANGE_DAYS * DAY_MS, {
    message: `조회 기간은 최대 ${MAX_CALENDAR_RANGE_DAYS}일입니다.`,
    path: ["to"],
  });
