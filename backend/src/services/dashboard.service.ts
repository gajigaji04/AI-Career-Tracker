import { prisma } from "../prisma/prisma";

const DAY_MS = 24 * 60 * 60 * 1000;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
/** 주간 학습 집계 기간 (오늘 포함 7일) */
const WEEK_DAYS = 7;

/** 한국 시간 기준 날짜 문자열 (YYYY-MM-DD) */
const kstDateString = (now: Date): string =>
  new Date(now.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);

/** 날짜만 있는 값은 UTC 자정으로 저장된다 (`new Date("YYYY-MM-DD")`), 그래서 버킷도 UTC 날짜로 맞춘다 */
const utcDateString = (date: Date): string => date.toISOString().slice(0, 10);

export const getDashboardStats = async (userId: string, now: Date = new Date()) => {
  const today = kstDateString(now);
  const todayStart = Date.parse(today);
  const weekStart = new Date(todayStart - (WEEK_DAYS - 1) * DAY_MS);
  const weekEndExclusive = new Date(todayStart + DAY_MS);

  // 서로 독립적인 집계 쿼리라 순차 대기 없이 병렬로 실행
  const [studies, projects, statusGroups, studyGroups] = await Promise.all([
    prisma.study.count({ where: { userId } }),
    prisma.project.count({ where: { userId } }),
    prisma.application.groupBy({
      by: ["status"],
      where: { userId },
      _count: { _all: true },
    }),
    prisma.study.groupBy({
      by: ["studyDate"],
      where: { userId, studyDate: { gte: weekStart, lt: weekEndExclusive } },
      _sum: { studyTime: true },
    }),
  ]);

  // 주간 학습 시간: 최근 7일을 날짜 순으로 채우고, 기록이 없는 날은 0
  const minutesByDate = new Map<string, number>();
  for (const group of studyGroups) {
    const key = utcDateString(group.studyDate);
    minutesByDate.set(key, (minutesByDate.get(key) ?? 0) + (group._sum.studyTime ?? 0));
  }
  const days = Array.from({ length: WEEK_DAYS }, (_, i) => {
    const date = utcDateString(new Date(weekStart.getTime() + i * DAY_MS));
    return { date, minutes: minutesByDate.get(date) ?? 0 };
  });

  // 지원 퍼널: 현재 단계 기준 누적 집계 (지원 → 서류 통과 이상 → 면접 이상 → 최종 합격).
  // 단계 기록(history)은 쓰지 않는다. 기록이 없는 예전 지원 내역이 있어서 현재 단계로만 센다.
  const byStatus: Record<string, number> = {};
  for (const group of statusGroups) {
    byStatus[group.status] = group._count._all;
  }
  const count = (status: string) => byStatus[status] ?? 0;
  const applications = Object.values(byStatus).reduce((sum, n) => sum + n, 0);

  return {
    studies,
    projects,
    applications,
    weeklyStudy: {
      from: days[0]!.date,
      to: today,
      totalMinutes: days.reduce((sum, d) => sum + d.minutes, 0),
      days,
    },
    funnel: {
      applied: applications,
      documentPass: count("DOCUMENT_PASS") + count("INTERVIEW") + count("FINAL_PASS"),
      interview: count("INTERVIEW") + count("FINAL_PASS"),
      finalPass: count("FINAL_PASS"),
      rejected: count("REJECTED"),
    },
  };
};
