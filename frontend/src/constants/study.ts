import { addDays, addMonths, daysInMonth, makeDateKey, parseDateKey, todayKey } from "../utils/date";
import type { DateKey } from "../utils/date";

/** 학습 기록 목록의 기간 필터 */
export type StudyPeriod = "all" | "week" | "month" | "quarter";

export const STUDY_PERIOD_OPTIONS: { value: StudyPeriod; label: string }[] = [
  { value: "all", label: "전체" },
  { value: "week", label: "최근 7일" },
  { value: "month", label: "이번 달" },
  { value: "quarter", label: "최근 3개월" },
];

/** 기간 필터 → 서버로 보낼 학습 날짜 범위 (한국 날짜, 양 끝 포함) */
export const studyPeriodRange = (
  period: StudyPeriod,
  now: Date = new Date(),
): { from?: DateKey; to?: DateKey } => {
  const today = todayKey(now);

  switch (period) {
    case "week":
      return { from: addDays(today, -6), to: today };
    case "month": {
      const { year, month } = parseDateKey(today);
      return { from: makeDateKey(year, month, 1), to: makeDateKey(year, month, daysInMonth(year, month)) };
    }
    case "quarter":
      return { from: addDays(addMonths(today, -3), 1), to: today };
    default:
      return {};
  }
};
