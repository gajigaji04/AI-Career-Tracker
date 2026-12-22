import { describe, it, expect } from "vitest";
import {
  addDays,
  addMonths,
  addYears,
  daysInMonth,
  formatDateLabel,
  formatShortDate,
  formatDateTimeLabel,
  fromDateTimeInputValue,
  isDateKey,
  monthGridKeys,
  startOfDayIso,
  toDateKey,
  toDateTimeInputValue,
  toTimeLabel,
  todayKey,
  weekdayOf,
} from "../utils/date";

describe("한국 시간 변환", () => {
  it("서버 시각(UTC)을 한국 날짜로 바꾼다 — 자정 경계", () => {
    expect(toDateKey("2026-11-20T14:59:00.000Z")).toBe("2026-11-20"); // 23:59 KST
    expect(toDateKey("2026-11-20T15:00:00.000Z")).toBe("2026-11-21"); // 00:00 KST
    expect(toDateKey("2026-12-31T15:00:00.000Z")).toBe("2027-01-01"); // 연도 경계
  });

  it("날짜만 저장한 값(UTC 자정)은 같은 한국 날짜로 보인다", () => {
    expect(toDateKey("2026-11-20T00:00:00.000Z")).toBe("2026-11-20");
  });

  it("시각은 24시간제 한국 시각", () => {
    expect(toTimeLabel("2026-11-21T05:00:00.000Z")).toBe("14:00");
    expect(toTimeLabel("2026-11-20T15:00:00.000Z")).toBe("00:00");
  });

  it("datetime-local 입력값 ↔ 서버 값 (한국 시각, 시간대 명시)", () => {
    expect(toDateTimeInputValue("2026-11-21T05:30:00.000Z")).toBe("2026-11-21T14:30");
    expect(fromDateTimeInputValue("2026-11-21T14:30")).toBe("2026-11-21T14:30:00+09:00");
    expect(new Date(fromDateTimeInputValue("2026-11-21T14:30")).toISOString()).toBe(
      "2026-11-21T05:30:00.000Z",
    );
  });

  it("한국 날짜의 0시를 조회 경계(ISO)로", () => {
    expect(startOfDayIso("2026-11-01")).toBe("2026-10-31T15:00:00.000Z");
  });

  it("오늘 = 한국 날짜", () => {
    expect(todayKey(new Date("2026-11-29T16:00:00.000Z"))).toBe("2026-11-30");
  });
});

describe("날짜 계산", () => {
  it("날짜 형식 검사 (없는 날짜는 거부)", () => {
    expect(isDateKey("2026-11-29")).toBe(true);
    expect(isDateKey("2028-02-29")).toBe(true);
    expect(isDateKey("2026-02-29")).toBe(false);
    expect(isDateKey("2026-13-01")).toBe(false);
    expect(isDateKey("2026-1-1")).toBe(false);
    expect(isDateKey(null)).toBe(false);
  });

  it("일·월·연 이동 (월말은 그 달 마지막 날로)", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-15");
    expect(addMonths("2026-11-30", 14)).toBe("2028-01-30");
    expect(addYears("2028-02-29", 1)).toBe("2029-02-28");
  });

  it("요일·월 길이", () => {
    expect(weekdayOf("2026-11-29")).toBe(0); // 일요일
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2028, 2)).toBe(29);
  });

  it("월간 달력은 일요일부터 시작하고 앞뒤 달 날짜로 주를 채운다", () => {
    const weeks = monthGridKeys(2026, 11);
    expect(weeks).toHaveLength(5);
    expect(weeks[0]![0]).toBe("2026-11-01"); // 11월 1일이 일요일
    expect(weeks.at(-1)).toEqual([
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
    ]);
    // 2026년 8월: 토요일 시작 → 6주
    expect(monthGridKeys(2026, 8)).toHaveLength(6);
    expect(monthGridKeys(2026, 8)[0]![0]).toBe("2026-07-26");
  });

  it("표시용 날짜", () => {
    expect(formatDateLabel("2026-11-29")).toBe("2026년 11월 29일 (일)");
    expect(formatShortDate("2026-03-05")).toBe("2026. 03. 05.");
    // 한국 시각 기준: UTC 15:05 는 다음 날 00:05
    expect(formatDateTimeLabel("2026-11-28T15:05:00.000Z")).toBe("2026. 11. 29. 00:05");
  });
});
