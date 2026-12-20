import type { AiFeature, AiUsageStatus } from "@prisma/client";
import { prisma } from "../prisma/prisma";
import { AI_FEATURES, FEATURE_LABELS, kstDayStart } from "./aiUsage.service";

const DAY_MS = 24 * 60 * 60 * 1000;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export const ADMIN_STATS_PERIODS = [7, 30] as const;
export type AdminStatsPeriod = (typeof ADMIN_STATS_PERIODS)[number];

/** 한국 시간 기준 날짜 문자열 (YYYY-MM-DD) */
const kstDateString = (date: Date): string => new Date(date.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);

/**
 * raw SQL 비교용 시각. createdAt 은 시간대 없는 timestamp(UTC 값)라서, Date 를 그대로 넘기면
 * DB 세션 시간대에 따라 비교가 어긋날 수 있다 → UTC 값을 문자열로 넘기고 ::timestamp 로 바꾼다.
 */
const toUtcTimestamp = (date: Date): string => date.toISOString().replace("T", " ").replace("Z", "");

interface DailyRow {
  day: string;
  count: number;
}

interface DailyAiRow {
  day: string;
  total: number;
  failed: number;
}

type StatusCounts = Record<AiUsageStatus, number>;

const emptyStatusCounts = (): StatusCounts => ({ PENDING: 0, SUCCEEDED: 0, FAILED: 0 });

/**
 * 관리자 화면 집계. 전체 사용자 기준 숫자만 돌려주고 개인 정보(이메일·이름 등)는 넣지 않는다.
 * 기간은 한국 시간 오늘을 포함한 최근 N일 (오늘 0시 - (N-1)일 ~ 지금).
 */
export const getAdminStats = async (days: AdminStatsPeriod, now: Date = new Date()) => {
  const periodStart = new Date(kstDayStart(now).getTime() - (days - 1) * DAY_MS);
  const since = toUtcTimestamp(periodStart);

  const [totalUsers, pendingDeletionUsers, newUsers, signupRows, usageGroups, aiRows] = await Promise.all([
    // 전체 사용자는 탈퇴 유예 중인 계정을 빼고 센다 (유예 중인 계정 수는 따로)
    prisma.user.count({ where: { deletedAt: null } }),
    prisma.user.count({ where: { deletedAt: { not: null } } }),
    prisma.user.count({ where: { createdAt: { gte: periodStart } } }),
    prisma.$queryRaw<DailyRow[]>`
      SELECT to_char("createdAt" + interval '9 hours', 'YYYY-MM-DD') AS day, count(*)::int AS count
      FROM "User"
      WHERE "createdAt" >= ${since}::timestamp
      GROUP BY 1`,
    prisma.aiUsage.groupBy({
      by: ["feature", "status"],
      where: { createdAt: { gte: periodStart } },
      _count: { _all: true },
      _sum: { promptTokens: true, completionTokens: true },
    }),
    prisma.$queryRaw<DailyAiRow[]>`
      SELECT to_char("createdAt" + interval '9 hours', 'YYYY-MM-DD') AS day,
             count(*)::int AS total,
             (count(*) FILTER (WHERE "status" = 'FAILED'))::int AS failed
      FROM "AiUsage"
      WHERE "createdAt" >= ${since}::timestamp
      GROUP BY 1`,
  ]);

  // 일별 표: 기간 안의 날짜를 모두 채우고 기록이 없는 날은 0
  const signupsByDay = new Map(signupRows.map((row) => [row.day, Number(row.count)]));
  const aiByDay = new Map(aiRows.map((row) => [row.day, { total: Number(row.total), failed: Number(row.failed) }]));
  const daily = Array.from({ length: days }, (_, i) => {
    const date = kstDateString(new Date(periodStart.getTime() + i * DAY_MS));
    const ai = aiByDay.get(date);
    return { date, signups: signupsByDay.get(date) ?? 0, aiCalls: ai?.total ?? 0, aiFailures: ai?.failed ?? 0 };
  });

  // AI 사용량: 기능별·상태별 건수와 토큰 합계 (상태 값 그대로 센다. 중단된 PENDING 도 PENDING 으로 보인다)
  const byFeatureMap = new Map<AiFeature, StatusCounts>(AI_FEATURES.map((feature) => [feature, emptyStatusCounts()]));
  const totals = emptyStatusCounts();
  let promptTokens = 0;
  let completionTokens = 0;
  for (const group of usageGroups) {
    const count = group._count._all;
    const counts = byFeatureMap.get(group.feature) ?? emptyStatusCounts();
    counts[group.status] += count;
    byFeatureMap.set(group.feature, counts);
    totals[group.status] += count;
    promptTokens += group._sum.promptTokens ?? 0;
    completionTokens += group._sum.completionTokens ?? 0;
  }
  const sum = (counts: StatusCounts) => counts.PENDING + counts.SUCCEEDED + counts.FAILED;

  return {
    period: { days, from: kstDateString(periodStart), to: kstDateString(now) },
    users: { total: totalUsers, newInPeriod: newUsers, pendingDeletion: pendingDeletionUsers },
    aiUsage: {
      total: sum(totals),
      succeeded: totals.SUCCEEDED,
      failed: totals.FAILED,
      pending: totals.PENDING,
      promptTokens,
      completionTokens,
      byFeature: [...byFeatureMap.entries()].map(([feature, counts]) => ({
        feature,
        label: FEATURE_LABELS[feature],
        total: sum(counts),
        succeeded: counts.SUCCEEDED,
        failed: counts.FAILED,
        pending: counts.PENDING,
      })),
    },
    daily,
  };
};
