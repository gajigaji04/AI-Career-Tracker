import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../prisma/prisma", () => ({
  prisma: {
    application: { findFirst: vi.fn() },
    interview: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  },
}));

import { prisma } from "../prisma/prisma";
import {
  getInterviews,
  createInterview,
  updateInterview,
  deleteInterview,
} from "../services/interview.service";
import { createInterviewSchema, updateInterviewSchema } from "../validations/application.validation";

const mockApplication = vi.mocked(prisma.application);
const mockInterview = vi.mocked(prisma.interview);

const USER_ID = "user-1";
const APPLICATION_ID = "app-1";
const INTERVIEW_ID = "interview-1";

const fakeApplication = { id: APPLICATION_ID, userId: USER_ID };
const fakeInterview = {
  id: INTERVIEW_ID,
  applicationId: APPLICATION_ID,
  round: 1,
  type: "ONLINE",
  scheduledAt: new Date("2026-12-10T05:00:00.000Z"),
  location: null,
  memo: null,
};

describe("InterviewService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getInterviews()", () => {
    it("내 지원 내역의 면접을 일시·차수 순으로 반환한다", async () => {
      mockApplication.findFirst.mockResolvedValue(fakeApplication as never);
      mockInterview.findMany.mockResolvedValue([fakeInterview] as never);

      await expect(getInterviews(APPLICATION_ID, USER_ID)).resolves.toEqual([fakeInterview]);
      expect(mockApplication.findFirst).toHaveBeenCalledWith({ where: { id: APPLICATION_ID, userId: USER_ID } });
      expect(mockInterview.findMany).toHaveBeenCalledWith({
        where: { applicationId: APPLICATION_ID },
        orderBy: [{ scheduledAt: "asc" }, { round: "asc" }],
      });
    });

    it("남의 지원 내역이면 404 이고 면접을 조회하지 않는다", async () => {
      mockApplication.findFirst.mockResolvedValue(null);

      await expect(getInterviews(APPLICATION_ID, "other-user")).rejects.toMatchObject({ statusCode: 404 });
      expect(mockInterview.findMany).not.toHaveBeenCalled();
    });
  });

  describe("createInterview()", () => {
    it("일시는 Date 로, 비운 장소·메모는 null 로 저장한다", async () => {
      mockApplication.findFirst.mockResolvedValue(fakeApplication as never);
      mockInterview.create.mockResolvedValue(fakeInterview as never);

      await createInterview(APPLICATION_ID, USER_ID, {
        round: 2,
        type: "OFFLINE",
        scheduledAt: "2026-12-10T14:00:00+09:00",
      });

      expect(mockInterview.create).toHaveBeenCalledWith({
        data: {
          applicationId: APPLICATION_ID,
          round: 2,
          type: "OFFLINE",
          scheduledAt: new Date("2026-12-10T05:00:00.000Z"),
          location: null,
          memo: null,
        },
      });
    });

    it("남의 지원 내역이면 404 이고 만들지 않는다", async () => {
      mockApplication.findFirst.mockResolvedValue(null);

      await expect(
        createInterview(APPLICATION_ID, "other-user", {
          round: 1,
          type: "ONLINE",
          scheduledAt: "2026-12-10T14:00:00+09:00",
        }),
      ).rejects.toMatchObject({ statusCode: 404 });
      expect(mockInterview.create).not.toHaveBeenCalled();
    });
  });

  describe("updateInterview()", () => {
    it("지원 내역 소유자 조건으로 면접을 찾고, 보낸 허용 필드만 수정한다", async () => {
      mockInterview.findFirst.mockResolvedValue(fakeInterview as never);
      mockInterview.update.mockResolvedValue(fakeInterview as never);

      await updateInterview(APPLICATION_ID, INTERVIEW_ID, USER_ID, {
        scheduledAt: "2026-12-11T10:00:00+09:00",
        location: null,
        applicationId: "other-app",
      } as never);

      expect(mockInterview.findFirst).toHaveBeenCalledWith({
        where: { id: INTERVIEW_ID, applicationId: APPLICATION_ID, application: { userId: USER_ID } },
      });
      expect(mockInterview.update).toHaveBeenCalledWith({
        where: { id: INTERVIEW_ID },
        data: { scheduledAt: new Date("2026-12-11T01:00:00.000Z"), location: null },
      });
    });

    it("면접이 없거나 남의 것이면 404 이고 수정하지 않는다", async () => {
      mockInterview.findFirst.mockResolvedValue(null);

      await expect(
        updateInterview(APPLICATION_ID, INTERVIEW_ID, "other-user", { round: 3 }),
      ).rejects.toMatchObject({ statusCode: 404, message: "면접 일정을 찾을 수 없습니다." });
      expect(mockInterview.update).not.toHaveBeenCalled();
    });
  });

  describe("deleteInterview()", () => {
    it("내 면접이면 삭제한다", async () => {
      mockInterview.findFirst.mockResolvedValue(fakeInterview as never);

      await deleteInterview(APPLICATION_ID, INTERVIEW_ID, USER_ID);

      expect(mockInterview.delete).toHaveBeenCalledWith({ where: { id: INTERVIEW_ID } });
    });

    it("남의 면접이면 404 이고 삭제하지 않는다", async () => {
      mockInterview.findFirst.mockResolvedValue(null);

      await expect(deleteInterview(APPLICATION_ID, INTERVIEW_ID, "other-user")).rejects.toMatchObject({
        statusCode: 404,
      });
      expect(mockInterview.delete).not.toHaveBeenCalled();
    });
  });
});

describe("면접 일정 검증 스키마", () => {
  const valid = { round: 1, type: "ONLINE", scheduledAt: "2026-12-10T14:00:00+09:00" };

  it("필수 항목만 있으면 통과하고, 빈 장소·메모는 null 로 바꾼다", () => {
    expect(createInterviewSchema.parse({ ...valid, location: "  ", memo: "" })).toEqual({
      ...valid,
      location: null,
      memo: null,
    });
  });

  it.each([
    ["차수 0", { ...valid, round: 0 }],
    ["차수 21", { ...valid, round: 21 }],
    ["소수 차수", { ...valid, round: 1.5 }],
    ["알 수 없는 유형", { ...valid, type: "VIDEO" }],
    ["일시가 날짜가 아님", { ...valid, scheduledAt: "내일" }],
    ["일시 누락", { round: 1, type: "ONLINE" }],
    ["201자 장소", { ...valid, location: "a".repeat(201) }],
  ])("생성: %s 이면 실패한다", (_name, body) => {
    expect(createInterviewSchema.safeParse(body).success).toBe(false);
  });

  it("수정: 빈 body·모르는 필드는 실패하고, 장소·메모는 null 로 지울 수 있다", () => {
    expect(updateInterviewSchema.safeParse({}).success).toBe(false);
    expect(updateInterviewSchema.safeParse({ applicationId: "x" }).success).toBe(false);
    expect(updateInterviewSchema.parse({ location: null, memo: null })).toEqual({ location: null, memo: null });
  });
});
