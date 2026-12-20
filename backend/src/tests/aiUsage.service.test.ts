import { describe, it, expect, vi, beforeEach } from "vitest";

const { usage, tx, mockLoggerError } = vi.hoisted(() => {
  const usage = { count: vi.fn(), create: vi.fn(), updateMany: vi.fn(), groupBy: vi.fn() };
  return {
    usage,
    tx: { $queryRaw: vi.fn(), aiUsage: usage },
    mockLoggerError: vi.fn(),
  };
});

vi.mock("../prisma/prisma", () => ({
  prisma: {
    aiUsage: usage,
    $transaction: vi.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
  },
}));

vi.mock("../config/logger", () => ({ logger: { error: mockLoggerError } }));

import {
  AI_DAILY_LIMIT,
  getAiUsage,
  finishAiUsage,
  kstDayStart,
  reserveAiUsage,
  reserveAiUsageInTx,
  STALE_USAGE_PENDING_MS,
} from "../services/aiUsage.service";

// 2026-12-02 00:00 KST = 2026-12-01T15:00:00Z
const KST_MIDNIGHT_DEC_2 = new Date("2026-12-01T15:00:00.000Z");

describe("aiUsage.service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usage.count.mockResolvedValue(0);
    usage.create.mockResolvedValue({ id: "usage-1" });
    usage.updateMany.mockResolvedValue({ count: 1 });
  });

  describe("kstDayStart()", () => {
    it("한국 시간 2026-12-02 23:59:59 는 같은 날 0시(전날 15:00Z)를 시작으로 봐야 한다", () => {
      expect(kstDayStart(new Date("2026-12-02T14:59:59.999Z")).toISOString()).toBe(KST_MIDNIGHT_DEC_2.toISOString());
    });

    it("한국 시간 자정(15:00Z)이 되면 새 날로 넘어가야 한다", () => {
      expect(kstDayStart(new Date("2026-12-02T15:00:00.000Z")).toISOString()).toBe("2026-12-02T15:00:00.000Z");
    });
  });

  describe("reserveAiUsage()", () => {
    it("사용자 행을 잠근 뒤 기능별 오늘 횟수를 세고, 한도 안이면 사용량 행을 PENDING 으로 만든다", async () => {
      usage.count.mockResolvedValue(9);

      const id = await reserveAiUsage("user-1", "JOB_FIT");

      expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
      expect(usage.count).toHaveBeenCalledWith({
        where: {
          userId: "user-1",
          feature: "JOB_FIT",
          createdAt: { gte: expect.any(Date) },
          NOT: { status: "PENDING", createdAt: { lt: expect.any(Date) } },
        },
      });
      expect(usage.create).toHaveBeenCalledWith({ data: { userId: "user-1", feature: "JOB_FIT" }, select: { id: true } });
      expect(id).toBe("usage-1");
    });

    it("제한 시간이 지난 PENDING 행은 횟수에서 빼고, 상태 값은 건드리지 않는다", async () => {
      const now = new Date("2026-12-02T03:00:00.000Z");

      await reserveAiUsageInTx(tx as never, "user-1", "JOB_FIT", now);

      const cutoff = new Date(now.getTime() - STALE_USAGE_PENDING_MS);
      expect(usage.count).toHaveBeenCalledWith({
        where: {
          userId: "user-1",
          feature: "JOB_FIT",
          createdAt: { gte: kstDayStart(now) },
          NOT: { status: "PENDING", createdAt: { lt: cutoff } },
        },
      });
      expect(usage.updateMany).not.toHaveBeenCalled();
    });

    it("한도(10회)에 도달하면 429 를 던지고 사용량 행을 만들지 않아야 한다", async () => {
      usage.count.mockResolvedValue(AI_DAILY_LIMIT);

      await expect(reserveAiUsage("user-1", "RESUME_ANALYSIS")).rejects.toMatchObject({
        statusCode: 429,
        message: expect.stringContaining("이력서 분석"),
      });
      expect(usage.create).not.toHaveBeenCalled();
    });
  });

  describe("finishAiUsage()", () => {
    it("PENDING 인 행만 결과와 토큰 수로 바꾼다", async () => {
      await finishAiUsage("usage-1", "SUCCEEDED", { promptTokens: 10, completionTokens: 5 });

      expect(usage.updateMany).toHaveBeenCalledWith({
        where: { id: "usage-1", status: "PENDING" },
        data: expect.objectContaining({ status: "SUCCEEDED", promptTokens: 10, completionTokens: 5 }),
      });
    });

    it("기록 저장이 실패해도 예외를 던지지 않고 로그만 남겨야 한다", async () => {
      usage.updateMany.mockRejectedValue(new Error("db down"));

      await expect(finishAiUsage("usage-1", "FAILED")).resolves.toBeUndefined();
      expect(mockLoggerError).toHaveBeenCalledWith(expect.objectContaining({ usageId: "usage-1" }), expect.any(String));
    });
  });

  describe("getAiUsage()", () => {
    it("기능별 사용 횟수·남은 횟수와 다음 초기화 시각(한국 시간 자정)을 돌려줘야 한다", async () => {
      usage.groupBy.mockResolvedValue([{ feature: "JOB_FIT", _count: { _all: 3 } }]);

      const result = await getAiUsage("user-1", new Date("2026-12-02T03:00:00.000Z"));

      const now = new Date("2026-12-02T03:00:00.000Z");
      expect(usage.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: "user-1", createdAt: { gte: kstDayStart(now) }, NOT: { status: "PENDING", createdAt: { lt: new Date(now.getTime() - STALE_USAGE_PENDING_MS) } } },
        }),
      );

      expect(result.limit).toBe(10);
      expect(result.resetsAt).toBe("2026-12-02T15:00:00.000Z");
      expect(result.features).toEqual([
        { feature: "COVER_LETTER", used: 0, remaining: 10 },
        { feature: "INTERVIEW_QUESTIONS", used: 0, remaining: 10 },
        { feature: "JOB_FIT", used: 3, remaining: 7 },
        { feature: "RESUME_ANALYSIS", used: 0, remaining: 10 },
        { feature: "MOCK_INTERVIEW", used: 0, remaining: 10 },
      ]);
    });
  });
});
