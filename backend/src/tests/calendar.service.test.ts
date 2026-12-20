import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../prisma/prisma", () => ({
  prisma: {
    study: { findMany: vi.fn() },
    application: { findMany: vi.fn() },
    interview: { findMany: vi.fn() },
    jobPosting: { findMany: vi.fn() },
  },
}));

import { prisma } from "../prisma/prisma";
import { getCalendarEvents } from "../services/calendar.service";
import { calendarQuerySchema } from "../validations/calendar.validation";

const mockStudy = vi.mocked(prisma.study);
const mockApplication = vi.mocked(prisma.application);
const mockInterview = vi.mocked(prisma.interview);
const mockJobPosting = vi.mocked(prisma.jobPosting);

const USER_ID = "user-1";
// 2026년 11월 (한국 시간) = [10-31T15:00Z, 11-30T15:00Z)
const FROM = new Date("2026-10-31T15:00:00.000Z");
const TO = new Date("2026-11-30T15:00:00.000Z");

const application = (overrides: Record<string, unknown>) => ({
  id: "app-1",
  companyName: "카카오",
  position: "프론트엔드 개발자",
  status: "INTERVIEW",
  appliedAt: new Date("2026-11-03T00:00:00.000Z"),
  deadlineAt: null,
  ...overrides,
});

const interview = (overrides: Record<string, unknown>) => ({
  id: "interview-1",
  round: 1,
  type: "ONLINE",
  scheduledAt: new Date("2026-11-21T05:00:00.000Z"),
  location: null,
  application: { id: "app-1", companyName: "카카오", position: "프론트엔드 개발자", status: "INTERVIEW" },
  ...overrides,
});

describe("getCalendarEvents()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStudy.findMany.mockResolvedValue([] as never);
    mockApplication.findMany.mockResolvedValue([] as never);
    mockInterview.findMany.mockResolvedValue([] as never);
    mockJobPosting.findMany.mockResolvedValue([] as never);
  });

  it("본인 데이터만, 기간 [from, to) 안의 학습일·지원일·마감일·면접 일정으로 조회한다", async () => {
    await getCalendarEvents(USER_ID, FROM, TO);

    const range = { gte: FROM, lt: TO };
    expect(mockStudy.findMany).toHaveBeenCalledWith({
      where: { userId: USER_ID, studyDate: range },
      select: { id: true, title: true, category: true, studyTime: true, studyDate: true },
    });
    expect(mockApplication.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: USER_ID,
          OR: [{ appliedAt: range }, { deadlineAt: range }],
        },
      }),
    );
    // 면접은 지원 내역 소유자 조건으로 조회한다
    expect(mockInterview.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { scheduledAt: range, application: { userId: USER_ID } },
      }),
    );
  });

  it("학습 기록과 지원 내역 일정을 날짜순으로 합친다", async () => {
    mockStudy.findMany.mockResolvedValue([
      {
        id: "study-1",
        title: "React Query 정리",
        category: "Frontend",
        studyTime: 90,
        studyDate: new Date("2026-11-10T00:00:00.000Z"),
      },
    ] as never);
    mockApplication.findMany.mockResolvedValue([
      application({ deadlineAt: new Date("2026-11-07T00:00:00.000Z") }),
    ] as never);
    mockInterview.findMany.mockResolvedValue([interview({ location: "판교 오피스" })] as never);

    const events = await getCalendarEvents(USER_ID, FROM, TO);

    expect(events.map((e) => [e.type, e.date.toISOString()])).toEqual([
      ["APPLIED", "2026-11-03T00:00:00.000Z"],
      ["DEADLINE", "2026-11-07T00:00:00.000Z"],
      ["STUDY", "2026-11-10T00:00:00.000Z"],
      ["INTERVIEW", "2026-11-21T05:00:00.000Z"],
    ]);
    expect(events[2]).toEqual({
      type: "STUDY",
      date: new Date("2026-11-10T00:00:00.000Z"),
      studyId: "study-1",
      title: "React Query 정리",
      category: "Frontend",
      studyTime: 90,
    });
    expect(events[3]).toEqual({
      type: "INTERVIEW",
      date: new Date("2026-11-21T05:00:00.000Z"),
      applicationId: "app-1",
      companyName: "카카오",
      position: "프론트엔드 개발자",
      status: "INTERVIEW",
      interviewId: "interview-1",
      round: 1,
      interviewType: "ONLINE",
      location: "판교 오피스",
    });
  });

  it("지원 내역의 날짜 중 기간 밖이거나 비어 있는 것은 일정으로 만들지 않는다", async () => {
    mockApplication.findMany.mockResolvedValue([
      application({
        // 지원일은 10월 (기간 밖), 마감일만 기간 안
        appliedAt: new Date("2026-10-20T00:00:00.000Z"),
        deadlineAt: new Date("2026-11-05T01:00:00.000Z"),
      }),
    ] as never);

    const events = await getCalendarEvents(USER_ID, FROM, TO);

    expect(events.map((e) => e.type)).toEqual(["DEADLINE"]);
  });

  it("한 지원 내역의 면접 일정이 여러 건이면 차수별로 각각 일정이 된다", async () => {
    mockInterview.findMany.mockResolvedValue([
      interview({ id: "i1", round: 1, scheduledAt: new Date("2026-11-05T01:00:00.000Z") }),
      interview({ id: "i2", round: 2, type: "OFFLINE", scheduledAt: new Date("2026-11-12T06:00:00.000Z") }),
    ] as never);

    const events = await getCalendarEvents(USER_ID, FROM, TO);

    expect(events.map((e) => (e.type === "INTERVIEW" ? [e.round, e.interviewType] : null))).toEqual([
      [1, "ONLINE"],
      [2, "OFFLINE"],
    ]);
  });

  it("기간 경계: from 은 포함하고 to 는 제외한다", async () => {
    mockApplication.findMany.mockResolvedValue([
      application({ appliedAt: FROM, deadlineAt: TO }),
    ] as never);

    const events = await getCalendarEvents(USER_ID, FROM, TO);

    expect(events.map((e) => e.type)).toEqual(["APPLIED"]);
  });

  it("채용 공고 마감일은 지원 내역이 연결되지 않은 본인 공고만, 기간 안의 마감일로 조회한다", async () => {
    await getCalendarEvents(USER_ID, FROM, TO);

    expect(mockJobPosting.findMany).toHaveBeenCalledWith({
      where: { userId: USER_ID, deadlineAt: { gte: FROM, lt: TO }, applications: { none: {} } },
      select: { id: true, companyName: true, position: true, deadlineAt: true },
    });
  });

  it("채용 공고 마감일을 JOB_POSTING_DEADLINE 일정으로 다른 일정과 날짜순으로 합친다", async () => {
    mockApplication.findMany.mockResolvedValue([application({})] as never);
    mockJobPosting.findMany.mockResolvedValue([
      {
        id: "posting-1",
        companyName: "네이버",
        position: "백엔드 개발자",
        deadlineAt: new Date("2026-11-02T00:00:00.000Z"),
      },
    ] as never);

    const events = await getCalendarEvents(USER_ID, FROM, TO);

    expect(events.map((e) => e.type)).toEqual(["JOB_POSTING_DEADLINE", "APPLIED"]);
    expect(events[0]).toEqual({
      type: "JOB_POSTING_DEADLINE",
      date: new Date("2026-11-02T00:00:00.000Z"),
      jobPostingId: "posting-1",
      companyName: "네이버",
      position: "백엔드 개발자",
    });
  });

  it("일정이 없으면 빈 배열", async () => {
    await expect(getCalendarEvents(USER_ID, FROM, TO)).resolves.toEqual([]);
  });
});

describe("calendarQuerySchema", () => {
  it("올바른 기간이면 통과한다", () => {
    expect(
      calendarQuerySchema.safeParse({ from: FROM.toISOString(), to: TO.toISOString() }).success,
    ).toBe(true);
    // 연간 보기 (윤년 366일)
    expect(calendarQuerySchema.safeParse({ from: "2028-01-01", to: "2029-01-01" }).success).toBe(true);
  });

  it.each([
    ["from 누락", { to: "2026-11-30" }],
    ["날짜가 아님", { from: "어제", to: "2026-11-30" }],
    ["to 가 from 보다 앞섬", { from: "2026-11-30", to: "2026-11-01" }],
    ["from 과 to 가 같음", { from: "2026-11-30", to: "2026-11-30" }],
    ["400일 초과", { from: "2025-01-01", to: "2026-03-01" }],
  ])("%s 이면 실패한다", (_name, query) => {
    expect(calendarQuerySchema.safeParse(query).success).toBe(false);
  });
});
