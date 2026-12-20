import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../prisma/prisma", () => ({
  prisma: {
    user: { count: vi.fn() },
    aiUsage: { groupBy: vi.fn() },
    $queryRaw: vi.fn(),
  },
}));

import { prisma } from "../prisma/prisma";
import { getAdminStats } from "../services/admin.service";

// 한국 시간 2026-12-19 12:00
const NOW = new Date("2026-12-19T03:00:00Z");

/** tagged template 로 호출된 $queryRaw 의 SQL 문자열 */
const sqlOf = (call: unknown[]) => (call[0] as TemplateStringsArray).join("?");

describe("getAdminStats()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.user.count).mockResolvedValue(0);
    vi.mocked(prisma.aiUsage.groupBy).mockResolvedValue([] as never);
    vi.mocked(prisma.$queryRaw).mockResolvedValue([] as never);
  });

  it("기간은 한국 시간 오늘을 포함한 최근 N일이고, 그 시작 시각으로 조회한다", async () => {
    const result = await getAdminStats(7, NOW);

    // 한국 시간 2026-12-13 0시 = UTC 2026-12-12 15:00
    const periodStart = new Date("2026-12-12T15:00:00Z");
    expect(result.period).toEqual({ days: 7, from: "2026-12-13", to: "2026-12-19" });
    // 전체 사용자는 탈퇴 유예 중인 계정을 빼고, 유예 중인 계정 수는 따로 센다
    expect(prisma.user.count).toHaveBeenCalledWith({ where: { deletedAt: null } });
    expect(prisma.user.count).toHaveBeenCalledWith({ where: { deletedAt: { not: null } } });
    expect(prisma.user.count).toHaveBeenCalledWith({ where: { createdAt: { gte: periodStart } } });
    expect(prisma.aiUsage.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({ by: ["feature", "status"], where: { createdAt: { gte: periodStart } } }),
    );
    // raw SQL 에는 시간대 없는 UTC 문자열로 넘긴다 (DB 세션 시간대와 무관하게 비교)
    for (const call of vi.mocked(prisma.$queryRaw).mock.calls) {
      expect(call[1]).toBe("2026-12-12 15:00:00.000");
    }
  });

  it("일별 표는 기간의 모든 날짜를 채우고 기록이 없는 날은 0 이다", async () => {
    vi.mocked(prisma.$queryRaw).mockImplementation(((strings: TemplateStringsArray) =>
      Promise.resolve(
        strings.join("?").includes('"AiUsage"')
          ? [{ day: "2026-12-19", total: 5, failed: 2 }]
          : [
              { day: "2026-12-13", count: 1 },
              { day: "2026-12-19", count: 3 },
            ],
      )) as never);

    const { daily } = await getAdminStats(7, NOW);

    expect(daily).toHaveLength(7);
    expect(daily[0]).toEqual({ date: "2026-12-13", signups: 1, aiCalls: 0, aiFailures: 0 });
    expect(daily[1]).toEqual({ date: "2026-12-14", signups: 0, aiCalls: 0, aiFailures: 0 });
    expect(daily[6]).toEqual({ date: "2026-12-19", signups: 3, aiCalls: 5, aiFailures: 2 });
  });

  it("30일 기간도 날짜 30개를 돌려준다", async () => {
    const result = await getAdminStats(30, NOW);

    expect(result.period).toEqual({ days: 30, from: "2026-11-20", to: "2026-12-19" });
    expect(result.daily).toHaveLength(30);
    expect(result.daily[29]?.date).toBe("2026-12-19");
  });

  it("AI 사용량을 기능별·상태별로 합치고, 기록 없는 기능도 0 으로 보여 준다", async () => {
    // 호출 순서: 전체(유예 제외) → 유예 중 → 기간 내 가입
    vi.mocked(prisma.user.count).mockResolvedValueOnce(12).mockResolvedValueOnce(1).mockResolvedValueOnce(3);
    vi.mocked(prisma.aiUsage.groupBy).mockResolvedValue([
      { feature: "COVER_LETTER", status: "SUCCEEDED", _count: { _all: 4 }, _sum: { promptTokens: 400, completionTokens: 800 } },
      { feature: "COVER_LETTER", status: "FAILED", _count: { _all: 1 }, _sum: { promptTokens: null, completionTokens: null } },
      { feature: "MOCK_INTERVIEW", status: "PENDING", _count: { _all: 2 }, _sum: { promptTokens: null, completionTokens: null } },
    ] as never);

    const result = await getAdminStats(7, NOW);

    expect(result.users).toEqual({ total: 12, newInPeriod: 3, pendingDeletion: 1 });
    expect(result.aiUsage).toMatchObject({
      total: 7,
      succeeded: 4,
      failed: 1,
      pending: 2,
      promptTokens: 400,
      completionTokens: 800,
    });
    expect(result.aiUsage.byFeature).toHaveLength(5);
    expect(result.aiUsage.byFeature.find((f) => f.feature === "COVER_LETTER")).toEqual({
      feature: "COVER_LETTER",
      label: "자기소개서 생성",
      total: 5,
      succeeded: 4,
      failed: 1,
      pending: 0,
    });
    expect(result.aiUsage.byFeature.find((f) => f.feature === "JOB_FIT")).toMatchObject({ total: 0 });
  });

  it("개인 정보 컬럼을 조회하지 않는다 (집계 쿼리만 사용)", async () => {
    await getAdminStats(7, NOW);

    const sql = vi.mocked(prisma.$queryRaw).mock.calls.map(sqlOf).join("\n");
    expect(sql).not.toMatch(/email|name|phone|password/i);
  });
});
