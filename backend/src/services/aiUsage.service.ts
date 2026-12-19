import type { AiFeature, Prisma } from "@prisma/client";
import { prisma } from "../prisma/prisma";
import { AppError } from "../errors/AppError";
import { logger } from "../config/logger";

/** 기능별 하루 사용 한도 (기능마다 따로 센다) */
export const AI_DAILY_LIMIT = 10;

/** 이 시간이 지난 PENDING 사용량 행은 중단된 호출로 보고 한도 집계에서 뺀다 (Groq 호출은 최대 약 50초) */
export const STALE_USAGE_PENDING_MS = 10 * 60 * 1000;

export const AI_FEATURES: readonly AiFeature[] = [
  "COVER_LETTER",
  "INTERVIEW_QUESTIONS",
  "JOB_FIT",
  "RESUME_ANALYSIS",
  "MOCK_INTERVIEW",
];

export const FEATURE_LABELS: Record<AiFeature, string> = {
  COVER_LETTER: "자기소개서 생성",
  INTERVIEW_QUESTIONS: "면접 질문 생성",
  JOB_FIT: "공고 적합도 분석",
  RESUME_ANALYSIS: "이력서 분석",
  MOCK_INTERVIEW: "모의 면접",
};

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Groq 응답의 토큰 사용량. 응답에 값이 없으면 항목별로 null */
export interface CompletionUsage {
  promptTokens: number | null;
  completionTokens: number | null;
}

/** 한국 시간(UTC+9, 서머타임 없음) 기준 오늘 0시. 한도는 이 시각부터 센다 */
export const kstDayStart = (now: Date = new Date()): Date => {
  const shifted = new Date(now.getTime() + KST_OFFSET_MS);
  return new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - KST_OFFSET_MS,
  );
};

/**
 * 한도 집계 조건. 제한 시간이 지난 PENDING 행(서버 중단으로 끝나지 않은 호출)은 횟수에서 뺀다.
 * 정상적으로 끝난 호출(SUCCEEDED)과 실패한 호출(FAILED)은 상태와 상관없이 그대로 센다.
 */
export const countedUsageWhere = (userId: string, dayStart: Date, now: Date) => ({
  userId,
  createdAt: { gte: dayStart },
  NOT: { status: "PENDING" as const, createdAt: { lt: new Date(now.getTime() - STALE_USAGE_PENDING_MS) } },
});

export const limitExceededMessage = (feature: AiFeature) =>
  `오늘 ${FEATURE_LABELS[feature]} 한도(${AI_DAILY_LIMIT}회)를 모두 사용했습니다. 내일 0시(한국 시간) 이후 다시 시도해주세요.`;

/**
 * 외부 AI 호출 직전에 한도를 잡고 사용량 행(PENDING)을 만든다.
 * 사용자 행을 잠가서 같은 사용자의 동시 요청이 한도를 함께 넘지 않도록 직렬화한다.
 * 한도를 넘으면 429 를 던지고 행을 만들지 않는다 (차단된 요청은 횟수에 포함하지 않음).
 */
export const reserveAiUsageInTx = async (
  tx: Prisma.TransactionClient,
  userId: string,
  feature: AiFeature,
  now: Date = new Date(),
): Promise<string> => {
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;

  // 서버가 호출 도중 죽은 PENDING 행은 집계에서 빠진다 (상태 값은 PENDING 으로 남는다)
  const used = await tx.aiUsage.count({
    where: { ...countedUsageWhere(userId, kstDayStart(now), now), feature },
  });
  if (used >= AI_DAILY_LIMIT) throw new AppError(limitExceededMessage(feature), 429);

  const row = await tx.aiUsage.create({ data: { userId, feature }, select: { id: true } });
  return row.id;
};

export const reserveAiUsage = (userId: string, feature: AiFeature) =>
  prisma.$transaction((tx) => reserveAiUsageInTx(tx, userId, feature));

/**
 * 호출 결과를 사용량 행에 기록한다. PENDING 인 행만 바꾸므로 두 번 불러도 한 번만 반영된다.
 * 기록 실패는 로그만 남기고 삼킨다 (행이 PENDING 으로 남아도 한도 집계에는 그대로 포함된다).
 */
export const finishAiUsage = async (
  usageId: string,
  status: "SUCCEEDED" | "FAILED",
  usage: CompletionUsage | null = null,
) => {
  try {
    await prisma.aiUsage.updateMany({
      where: { id: usageId, status: "PENDING" },
      data: {
        status,
        promptTokens: usage?.promptTokens ?? null,
        completionTokens: usage?.completionTokens ?? null,
        completedAt: new Date(),
      },
    });
  } catch (err) {
    logger.error({ err, usageId }, "Failed to record AI usage result");
  }
};

/** 오늘(한국 시간) 기능별 사용 횟수와 남은 횟수 */
export const getAiUsage = async (userId: string, now: Date = new Date()) => {
  const dayStart = kstDayStart(now);
  const grouped = await prisma.aiUsage.groupBy({
    by: ["feature"],
    where: countedUsageWhere(userId, dayStart, now),
    _count: { _all: true },
  });
  const usedByFeature = new Map(grouped.map((row) => [row.feature, row._count._all]));

  return {
    limit: AI_DAILY_LIMIT,
    resetsAt: new Date(dayStart.getTime() + DAY_MS).toISOString(),
    features: AI_FEATURES.map((feature) => {
      const used = usedByFeature.get(feature) ?? 0;
      return { feature, used, remaining: Math.max(0, AI_DAILY_LIMIT - used) };
    }),
  };
};
