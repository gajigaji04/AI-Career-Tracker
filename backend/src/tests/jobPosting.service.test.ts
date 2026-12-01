import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { tx } = vi.hoisted(() => ({
  // $transaction 콜백에 넘겨줄 트랜잭션 클라이언트
  tx: {
    $queryRaw: vi.fn(),
    application: { findFirst: vi.fn(), create: vi.fn() },
    jobPosting: { findUniqueOrThrow: vi.fn() },
  },
}));

vi.mock("../prisma/prisma", () => ({
  prisma: {
    jobPosting: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    $transaction: vi.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
  },
}));

import { prisma } from "../prisma/prisma";
import {
  createJobPosting,
  getJobPostings,
  getJobPostingById,
  updateJobPosting,
  deleteJobPosting,
  createApplicationFromJobPosting,
} from "../services/jobPosting.service";
import {
  createJobPostingSchema,
  updateJobPostingSchema,
  jobPostingQuerySchema,
  JOB_POSTING_CONTENT_MAX,
} from "../validations/jobPosting.validation";

const mockJobPosting = vi.mocked(prisma.jobPosting);

const USER_ID = "user-1";
const POSTING_ID = "posting-1";
// 2026-11-29 15:00 (한국 시간)
const NOW = new Date("2026-11-29T06:00:00.000Z");

const fakePosting = {
  id: POSTING_ID,
  userId: USER_ID,
  companyName: "카카오",
  position: "프론트엔드 개발자",
  url: "https://careers.example.com/1",
  content: "React, TypeScript 경험",
  deadlineAt: new Date("2026-12-15T00:00:00.000Z"),
  createdAt: new Date("2026-11-20T00:00:00.000Z"),
  updatedAt: new Date("2026-11-20T00:00:00.000Z"),
};

const listRow = (id: string, deadlineAt: string | null, createdAt: string, extra: Record<string, unknown> = {}) => ({
  id,
  companyName: `회사-${id}`,
  position: "개발자",
  url: null,
  deadlineAt: deadlineAt ? new Date(deadlineAt) : null,
  createdAt: new Date(createdAt),
  updatedAt: new Date(createdAt),
  applications: [],
  fitAnalyses: [],
  ...extra,
});

describe("JobPostingService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("createJobPosting()", () => {
    it("허용 필드만 저장하고 선택값이 없으면 null 로 저장한다", async () => {
      mockJobPosting.create.mockResolvedValue(fakePosting as never);

      await createJobPosting(USER_ID, { companyName: "카카오", position: "FE", content: "본문" });

      expect(mockJobPosting.create).toHaveBeenCalledWith({
        data: {
          companyName: "카카오",
          position: "FE",
          url: null,
          content: "본문",
          deadlineAt: null,
          userId: USER_ID,
        },
      });
    });

    it("마감일은 Date 로 변환해서 저장한다", async () => {
      mockJobPosting.create.mockResolvedValue(fakePosting as never);

      await createJobPosting(USER_ID, {
        companyName: "카카오",
        position: "FE",
        content: "본문",
        url: "https://a.com",
        deadlineAt: "2026-12-15",
      });

      const data = mockJobPosting.create.mock.calls[0]?.[0].data;
      expect(data?.deadlineAt).toEqual(new Date("2026-12-15"));
      expect(data?.url).toBe("https://a.com");
    });
  });

  describe("getJobPostings()", () => {
    it("본인 공고만 등록순으로 조회하고, 검색어가 없으면 검색 조건을 넣지 않는다", async () => {
      mockJobPosting.findMany.mockResolvedValue([] as never);

      await getJobPostings(USER_ID, { sort: "recent" });

      const args = mockJobPosting.findMany.mock.calls[0]?.[0];
      expect(args?.where).toEqual({ userId: USER_ID });
      expect(args?.orderBy).toEqual({ createdAt: "desc" });
      // 목록에는 본문을 내려주지 않는다
      expect(args?.select).not.toHaveProperty("content");
    });

    it("검색어로 회사명·직무명·본문을 대소문자 무시 부분 일치로 찾는다", async () => {
      mockJobPosting.findMany.mockResolvedValue([] as never);

      await getJobPostings(USER_ID, { q: "react", sort: "recent" });

      const contains = { contains: "react", mode: "insensitive" };
      expect(mockJobPosting.findMany.mock.calls[0]?.[0]?.where).toEqual({
        userId: USER_ID,
        OR: [{ companyName: contains }, { position: contains }, { content: contains }],
      });
    });

    it("연결된 지원 내역 ID 와 최신 분석 요약을 평평하게 바꿔서 반환한다", async () => {
      const analysis = { id: "a-1", status: "COMPLETED", score: 80, createdAt: NOW };
      mockJobPosting.findMany.mockResolvedValue([
        listRow("p1", null, "2026-11-20", { applications: [{ id: "app-1" }], fitAnalyses: [analysis] }),
        listRow("p2", null, "2026-11-19"),
      ] as never);

      const result = await getJobPostings(USER_ID, { sort: "recent" });

      expect(result[0]).toMatchObject({ id: "p1", applicationId: "app-1", latestAnalysis: analysis });
      expect(result[0]).not.toHaveProperty("applications");
      expect(result[0]).not.toHaveProperty("fitAnalyses");
      expect(result[1]).toMatchObject({ id: "p2", applicationId: null, latestAnalysis: null });
    });

    it("마감 임박순: 마감 전(빠른 순, 오늘 마감 포함) → 마감일 없음(최신 등록 순) → 마감 지남(최근 마감 순)", async () => {
      mockJobPosting.findMany.mockResolvedValue([
        listRow("past-old", "2026-11-01T00:00:00.000Z", "2026-10-01"),
        listRow("none-old", null, "2026-11-01"),
        listRow("later", "2026-12-20T00:00:00.000Z", "2026-11-02"),
        listRow("today", "2026-11-29T00:00:00.000Z", "2026-11-03"),
        listRow("past-recent", "2026-11-28T00:00:00.000Z", "2026-11-04"),
        listRow("none-new", null, "2026-11-05"),
        listRow("soon", "2026-12-01T00:00:00.000Z", "2026-11-06"),
      ] as never);

      const result = await getJobPostings(USER_ID, { sort: "deadline" });

      expect(result.map((p) => p.id)).toEqual([
        "today",
        "soon",
        "later",
        "none-new",
        "none-old",
        "past-recent",
        "past-old",
      ]);
    });

    it("마감일이 같으면 최근 등록한 공고가 먼저", async () => {
      mockJobPosting.findMany.mockResolvedValue([
        listRow("old", "2026-12-01T00:00:00.000Z", "2026-11-01"),
        listRow("new", "2026-12-01T00:00:00.000Z", "2026-11-10"),
      ] as never);

      const result = await getJobPostings(USER_ID, { sort: "deadline" });

      expect(result.map((p) => p.id)).toEqual(["new", "old"]);
    });
  });

  describe("getJobPostingById()", () => {
    it("본인 공고를 연결된 지원 내역 ID 와 함께 반환한다", async () => {
      mockJobPosting.findFirst.mockResolvedValue({ ...fakePosting, applications: [{ id: "app-1" }] } as never);

      const result = await getJobPostingById(POSTING_ID, USER_ID);

      expect(mockJobPosting.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: POSTING_ID, userId: USER_ID } }),
      );
      expect(result).toEqual({ ...fakePosting, applicationId: "app-1" });
    });

    it("없거나 남의 공고면 404", async () => {
      mockJobPosting.findFirst.mockResolvedValue(null);

      await expect(getJobPostingById(POSTING_ID, "other-user")).rejects.toMatchObject({ statusCode: 404 });
    });
  });

  describe("updateJobPosting()", () => {
    it("남의 공고면 404 이고 수정하지 않는다", async () => {
      mockJobPosting.findFirst.mockResolvedValue(null);

      await expect(updateJobPosting(POSTING_ID, "other-user", { companyName: "x" })).rejects.toMatchObject({
        statusCode: 404,
      });
      expect(mockJobPosting.update).not.toHaveBeenCalled();
    });

    it("넘어온 허용 필드만 반영하고, null 이면 URL·마감일을 지운다", async () => {
      mockJobPosting.findFirst.mockResolvedValue(fakePosting as never);
      mockJobPosting.update.mockResolvedValue(fakePosting as never);

      await updateJobPosting(POSTING_ID, USER_ID, { position: "백엔드", url: null, deadlineAt: null });

      expect(mockJobPosting.update).toHaveBeenCalledWith({
        where: { id: POSTING_ID },
        data: { position: "백엔드", url: null, deadlineAt: null },
      });
    });

    it("모든 필드를 수정할 수 있다", async () => {
      mockJobPosting.findFirst.mockResolvedValue(fakePosting as never);
      mockJobPosting.update.mockResolvedValue(fakePosting as never);

      await updateJobPosting(POSTING_ID, USER_ID, {
        companyName: "네이버",
        position: "BE",
        url: "https://b.com",
        content: "새 본문",
        deadlineAt: "2026-12-31",
      });

      expect(mockJobPosting.update.mock.calls[0]?.[0].data).toEqual({
        companyName: "네이버",
        position: "BE",
        url: "https://b.com",
        content: "새 본문",
        deadlineAt: new Date("2026-12-31"),
      });
    });
  });

  describe("deleteJobPosting()", () => {
    it("본인 공고면 삭제한다", async () => {
      mockJobPosting.findFirst.mockResolvedValue(fakePosting as never);

      await deleteJobPosting(POSTING_ID, USER_ID);

      expect(mockJobPosting.delete).toHaveBeenCalledWith({ where: { id: POSTING_ID } });
    });

    it("남의 공고면 404 이고 삭제하지 않는다", async () => {
      mockJobPosting.findFirst.mockResolvedValue(null);

      await expect(deleteJobPosting(POSTING_ID, "other-user")).rejects.toMatchObject({ statusCode: 404 });
      expect(mockJobPosting.delete).not.toHaveBeenCalled();
    });
  });

  describe("createApplicationFromJobPosting()", () => {
    it("공고의 회사명·직무명·마감일을 복사하고 공고와 연결한 지원 내역을 만든다", async () => {
      tx.$queryRaw.mockResolvedValue([{ id: POSTING_ID }]);
      tx.application.findFirst.mockResolvedValue(null);
      tx.jobPosting.findUniqueOrThrow.mockResolvedValue(fakePosting);
      tx.application.create.mockResolvedValue({ id: "app-1" });

      const result = await createApplicationFromJobPosting(POSTING_ID, USER_ID);

      expect(result).toEqual({ id: "app-1" });
      expect(tx.application.create).toHaveBeenCalledWith({
        data: {
          companyName: "카카오",
          position: "프론트엔드 개발자",
          status: "APPLIED",
          appliedAt: NOW,
          deadlineAt: fakePosting.deadlineAt,
          memo: null,
          jobPostingId: POSTING_ID,
          userId: USER_ID,
          // 공고로 만든 지원 내역도 최초 단계를 변경 기록에 남긴다
          statusHistories: { create: { fromStatus: null, toStatus: "APPLIED" } },
        },
      });
    });

    it("없거나 남의 공고면(잠글 행이 없으면) 404 이고 만들지 않는다", async () => {
      tx.$queryRaw.mockResolvedValue([]);

      await expect(createApplicationFromJobPosting(POSTING_ID, "other-user")).rejects.toMatchObject({
        statusCode: 404,
      });
      expect(tx.application.create).not.toHaveBeenCalled();
    });

    it("이미 연결된 지원 내역이 있으면 409 이고 새로 만들지 않는다", async () => {
      tx.$queryRaw.mockResolvedValue([{ id: POSTING_ID }]);
      tx.application.findFirst.mockResolvedValue({ id: "app-1" });

      await expect(createApplicationFromJobPosting(POSTING_ID, USER_ID)).rejects.toMatchObject({
        statusCode: 409,
      });
      expect(tx.application.create).not.toHaveBeenCalled();
    });
  });
});

describe("jobPosting validation", () => {
  const valid = { companyName: "카카오", position: "FE", content: "본문" };

  it("필수값만 있으면 통과하고 앞뒤 공백을 지운다", () => {
    const result = createJobPostingSchema.safeParse({ ...valid, companyName: "  카카오  " });
    expect(result.success).toBe(true);
    expect(result.data?.companyName).toBe("카카오");
  });

  it(`본문은 ${JOB_POSTING_CONTENT_MAX}자까지 허용하고 넘으면 실패한다`, () => {
    expect(createJobPostingSchema.safeParse({ ...valid, content: "가".repeat(JOB_POSTING_CONTENT_MAX) }).success).toBe(
      true,
    );
    expect(
      createJobPostingSchema.safeParse({ ...valid, content: "가".repeat(JOB_POSTING_CONTENT_MAX + 1) }).success,
    ).toBe(false);
  });

  it.each([
    ["회사명 공백만", { companyName: "   " }],
    ["본문 누락", { content: undefined }],
    ["http(s) 가 아닌 URL", { url: "javascript:alert(1)" }],
    ["URL 형식 아님", { url: "카카오 채용" }],
    ["날짜 아님", { deadlineAt: "내일" }],
  ])("%s 이면 실패한다", (_name, override) => {
    expect(createJobPostingSchema.safeParse({ ...valid, ...override }).success).toBe(false);
  });

  it("수정 스키마는 null 로 URL·마감일 삭제를 허용하고 스키마 밖 필드는 거부한다", () => {
    expect(updateJobPostingSchema.safeParse({ url: null, deadlineAt: null }).success).toBe(true);
    expect(updateJobPostingSchema.safeParse({ userId: "other" }).success).toBe(false);
  });

  it("목록 쿼리: 정렬 기본값은 등록순, 허용 외 정렬값·너무 긴 검색어는 실패", () => {
    expect(jobPostingQuerySchema.parse({})).toEqual({ sort: "recent" });
    expect(jobPostingQuerySchema.safeParse({ sort: "name" }).success).toBe(false);
    expect(jobPostingQuerySchema.safeParse({ q: "a".repeat(101) }).success).toBe(false);
  });
});
