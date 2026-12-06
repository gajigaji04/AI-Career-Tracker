import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../prisma/prisma", () => ({
  prisma: {
    study: { count: vi.fn(), groupBy: vi.fn() },
    project: { count: vi.fn() },
    application: { groupBy: vi.fn() },
  },
}));

import { prisma } from "../prisma/prisma";
import { getDashboardStats } from "../services/dashboard.service";

const USER_ID = "user-id-123";

describe("getDashboardStats()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.study.count).mockResolvedValue(0);
    vi.mocked(prisma.project.count).mockResolvedValue(0);
    vi.mocked(prisma.study.groupBy).mockResolvedValue([] as never);
    vi.mocked(prisma.application.groupBy).mockResolvedValue([] as never);
  });

  it("기존 개수 필드를 유지하고 본인 데이터로만 조회한다", async () => {
    vi.mocked(prisma.study.count).mockResolvedValue(4);
    vi.mocked(prisma.project.count).mockResolvedValue(2);
    vi.mocked(prisma.application.groupBy).mockResolvedValue([
      { status: "APPLIED", _count: { _all: 3 } },
    ] as never);

    const result = await getDashboardStats(USER_ID, new Date("2026-12-06T03:00:00Z"));

    expect(result).toMatchObject({ studies: 4, projects: 2, applications: 3 });
    expect(prisma.study.count).toHaveBeenCalledWith({ where: { userId: USER_ID } });
    expect(prisma.application.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({ by: ["status"], where: { userId: USER_ID } }),
    );
  });

  it("주간 학습은 한국 시간 기준 최근 7일을 날짜 순으로 채우고 빈 날은 0", async () => {
    // 2026-12-06 12:00 KST
    vi.mocked(prisma.study.groupBy).mockResolvedValue([
      { studyDate: new Date("2026-12-01"), _sum: { studyTime: 30 } },
      { studyDate: new Date("2026-12-06"), _sum: { studyTime: 45 } },
    ] as never);

    const result = await getDashboardStats(USER_ID, new Date("2026-12-06T03:00:00Z"));

    // 오늘(12-06) 포함 7일: 11-30 ~ 12-06
    expect(result.weeklyStudy.from).toBe("2026-11-30");
    expect(result.weeklyStudy.to).toBe("2026-12-06");
    expect(result.weeklyStudy.days).toHaveLength(7);
    expect(result.weeklyStudy.days[0]).toEqual({ date: "2026-11-30", minutes: 0 });
    expect(result.weeklyStudy.days[1]).toEqual({ date: "2026-12-01", minutes: 30 });
    expect(result.weeklyStudy.days[2]).toEqual({ date: "2026-12-02", minutes: 0 });
    expect(result.weeklyStudy.days[6]).toEqual({ date: "2026-12-06", minutes: 45 });
    expect(result.weeklyStudy.totalMinutes).toBe(75);

    const call = vi.mocked(prisma.study.groupBy).mock.calls[0]![0] as {
      where: { studyDate: { gte: Date; lt: Date } };
    };
    expect(call.where.studyDate.gte).toEqual(new Date("2026-11-30"));
    expect(call.where.studyDate.lt).toEqual(new Date("2026-12-07"));
  });

  it("KST 자정 직전(UTC 전날 15시대)에도 한국 날짜 기준으로 오늘을 잡는다", async () => {
    // 2026-12-06 23:59 KST = 2026-12-06 14:59 UTC → 오늘은 12-06
    // 2026-12-07 00:01 KST = 2026-12-06 15:01 UTC → 오늘은 12-07
    const before = await getDashboardStats(USER_ID, new Date("2026-12-06T14:59:00Z"));
    const after = await getDashboardStats(USER_ID, new Date("2026-12-06T15:01:00Z"));

    expect(before.weeklyStudy.to).toBe("2026-12-06");
    expect(after.weeklyStudy.to).toBe("2026-12-07");
    expect(after.weeklyStudy.from).toBe("2026-12-01");
  });

  it("같은 날짜 기록이 여러 건이면 합산한다", async () => {
    vi.mocked(prisma.study.groupBy).mockResolvedValue([
      { studyDate: new Date("2026-12-06"), _sum: { studyTime: 20 } },
      { studyDate: new Date("2026-12-06T00:00:00.000Z"), _sum: { studyTime: 10 } },
    ] as never);

    const result = await getDashboardStats(USER_ID, new Date("2026-12-06T03:00:00Z"));

    expect(result.weeklyStudy.days[6]!.minutes).toBe(30);
  });

  it("퍼널은 현재 단계 기준 누적으로 계산한다", async () => {
    vi.mocked(prisma.application.groupBy).mockResolvedValue([
      { status: "APPLIED", _count: { _all: 5 } },
      { status: "DOCUMENT_PASS", _count: { _all: 3 } },
      { status: "INTERVIEW", _count: { _all: 2 } },
      { status: "FINAL_PASS", _count: { _all: 1 } },
      { status: "REJECTED", _count: { _all: 4 } },
    ] as never);

    const result = await getDashboardStats(USER_ID, new Date("2026-12-06T03:00:00Z"));

    expect(result.applications).toBe(15);
    expect(result.funnel).toEqual({
      applied: 15,
      documentPass: 3 + 2 + 1,
      interview: 2 + 1,
      finalPass: 1,
      rejected: 4,
    });
  });

  it("지원 내역이 없으면 퍼널과 주간 학습이 모두 0", async () => {
    const result = await getDashboardStats(USER_ID, new Date("2026-12-06T03:00:00Z"));

    expect(result.funnel).toEqual({ applied: 0, documentPass: 0, interview: 0, finalPass: 0, rejected: 0 });
    expect(result.weeklyStudy.totalMinutes).toBe(0);
    expect(result.weeklyStudy.days.every((d) => d.minutes === 0)).toBe(true);
  });
});
