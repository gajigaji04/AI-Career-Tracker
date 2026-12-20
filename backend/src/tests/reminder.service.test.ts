import { describe, it, expect, vi, beforeEach } from "vitest";
import { Prisma } from "@prisma/client";

vi.mock("../prisma/prisma", () => ({
  prisma: {
    application: { findMany: vi.fn() },
    interview: { findMany: vi.fn() },
    reminderDispatch: { create: vi.fn(), delete: vi.fn() },
  },
}));

import { prisma } from "../prisma/prisma";
import { dispatchReminders, type ReminderSender } from "../services/reminder.service";

const mockApplication = vi.mocked(prisma.application);
const mockInterview = vi.mocked(prisma.interview);
const mockDispatch = vi.mocked(prisma.reminderDispatch);

// 2026-12-06 12:00 KST → 내일(12-07) 00:00 ~ 12-08 00:00 KST = 12-06T15:00Z ~ 12-07T15:00Z
const NOW = new Date("2026-12-06T03:00:00Z");

const uniqueViolation = () =>
  new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "test" });

const deadlineRow = {
  id: "app-1",
  userId: "user-1",
  companyName: "회사A",
  position: "백엔드",
  deadlineAt: new Date("2026-12-07T14:59:00Z"),
};
const interviewRow = {
  id: "int-1",
  scheduledAt: new Date("2026-12-07T01:00:00Z"),
  application: { userId: "user-2", companyName: "회사B", position: "프론트" },
};

describe("dispatchReminders()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApplication.findMany.mockResolvedValue([] as never);
    mockInterview.findMany.mockResolvedValue([] as never);
    mockDispatch.create.mockResolvedValue({} as never);
    mockDispatch.delete.mockResolvedValue({} as never);
  });

  it("알림을 켠 사용자(탈퇴 유예 제외)만 조회하고 한국 시간 내일 범위로 거른다", async () => {
    await dispatchReminders(NOW);

    const appWhere = mockApplication.findMany.mock.calls[0]![0]!.where as Record<string, unknown>;
    expect(appWhere).toEqual({
      deadlineAt: { gte: new Date("2026-12-06T15:00:00Z"), lt: new Date("2026-12-07T15:00:00Z") },
      user: { reminderEnabled: true, deletedAt: null },
    });

    const intWhere = mockInterview.findMany.mock.calls[0]![0]!.where as Record<string, unknown>;
    expect(intWhere).toEqual({
      scheduledAt: { gte: new Date("2026-12-06T15:00:00Z"), lt: new Date("2026-12-07T15:00:00Z") },
      application: { user: { reminderEnabled: true, deletedAt: null } },
    });
  });

  it("마감일과 면접 일정을 각각 1회 발송하고 발송 기록을 남긴다", async () => {
    mockApplication.findMany.mockResolvedValue([deadlineRow] as never);
    mockInterview.findMany.mockResolvedValue([interviewRow] as never);
    const sender: ReminderSender = { send: vi.fn().mockResolvedValue(undefined) };

    const result = await dispatchReminders(NOW, sender);

    expect(result).toEqual({ sent: 2, skipped: 0, failed: 0 });
    expect(mockDispatch.create).toHaveBeenCalledWith({
      data: { userId: "user-1", kind: "DEADLINE", targetId: "app-1", targetAt: deadlineRow.deadlineAt },
    });
    expect(mockDispatch.create).toHaveBeenCalledWith({
      data: { userId: "user-2", kind: "INTERVIEW", targetId: "int-1", targetAt: interviewRow.scheduledAt },
    });
    expect(sender.send).toHaveBeenCalledTimes(2);
    expect(vi.mocked(sender.send).mock.calls[0]![0].title).toBe("회사A 백엔드 지원 마감 D-1");
  });

  it("이미 보낸 일정은 중복 발송하지 않는다 (유일 제약 위반 → 건너뜀)", async () => {
    mockApplication.findMany.mockResolvedValue([deadlineRow] as never);
    mockDispatch.create.mockRejectedValue(uniqueViolation());
    const sender: ReminderSender = { send: vi.fn().mockResolvedValue(undefined) };

    const result = await dispatchReminders(NOW, sender);

    expect(result).toEqual({ sent: 0, skipped: 1, failed: 0 });
    expect(sender.send).not.toHaveBeenCalled();
    expect(mockDispatch.delete).not.toHaveBeenCalled();
  });

  it("두 번 실행해도 두 번째는 추가 발송이 없다 (기록이 있으면 건너뜀)", async () => {
    mockApplication.findMany.mockResolvedValue([deadlineRow] as never);
    const sender: ReminderSender = { send: vi.fn().mockResolvedValue(undefined) };

    await dispatchReminders(NOW, sender);
    mockDispatch.create.mockRejectedValueOnce(uniqueViolation());
    const second = await dispatchReminders(NOW, sender);

    expect(second).toEqual({ sent: 0, skipped: 1, failed: 0 });
    expect(sender.send).toHaveBeenCalledTimes(1);
  });

  it("발송이 실패하면 기록을 지워서 다음 실행에서 다시 보낼 수 있게 한다", async () => {
    mockApplication.findMany.mockResolvedValue([deadlineRow] as never);
    const sender: ReminderSender = { send: vi.fn().mockRejectedValue(new Error("mail down")) };

    const result = await dispatchReminders(NOW, sender);

    expect(result).toEqual({ sent: 0, skipped: 0, failed: 1 });
    expect(mockDispatch.delete).toHaveBeenCalledWith({
      where: {
        userId_kind_targetId_targetAt: {
          userId: "user-1",
          kind: "DEADLINE",
          targetId: "app-1",
          targetAt: deadlineRow.deadlineAt,
        },
      },
    });
  });

  it("기록 저장 중 유일 제약이 아닌 오류는 그대로 던진다", async () => {
    mockApplication.findMany.mockResolvedValue([deadlineRow] as never);
    mockDispatch.create.mockRejectedValue(new Error("db down"));

    await expect(dispatchReminders(NOW)).rejects.toThrow("db down");
  });

  it("대상이 없으면 아무것도 보내지 않는다", async () => {
    const sender: ReminderSender = { send: vi.fn() };

    const result = await dispatchReminders(NOW, sender);

    expect(result).toEqual({ sent: 0, skipped: 0, failed: 0 });
    expect(sender.send).not.toHaveBeenCalled();
    expect(mockDispatch.create).not.toHaveBeenCalled();
  });
});
