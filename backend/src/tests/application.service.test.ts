import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { tx } = vi.hoisted(() => ({
  tx: {
    $queryRaw: vi.fn(),
    application: { update: vi.fn() },
    applicationStatusHistory: { create: vi.fn() },
  },
}));

vi.mock("../prisma/prisma", () => ({
  prisma: {
    application: {
      create: vi.fn(),
      findMany: vi.fn(),
      groupBy: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    applicationStatusHistory: { findMany: vi.fn() },
    $transaction: vi.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
  },
}));

// ─── 2. mock 모듈 및 테스트 대상 import ──────────────────────────────────────
import { prisma } from "../prisma/prisma";
import {
  createApplication,
  getApplications,
  getStatusCounts,
  getApplicationById,
  updateApplication,
  deleteApplication,
  getStatusHistory,
} from "../services/application.service";

const mockApplication = vi.mocked(prisma.application);
const mockHistory = vi.mocked(prisma.applicationStatusHistory);

// ─── 공통 더미 데이터 ─────────────────────────────────────────────────────────
const USER_ID = "user-id-123";
const APPLICATION_ID = "application-id-456";
const NOW = new Date("2026-07-01T00:00:00.000Z");

const fakeApplication = {
  id: APPLICATION_ID,
  userId: USER_ID,
  companyName: "네이버",
  position: "백엔드 개발자",
  status: "APPLIED",
  appliedAt: new Date("2026-06-30"),
  memo: "1차 서류 제출",
  createdAt: new Date(),
  updatedAt: new Date(),
};

const createDto = {
  companyName: "네이버",
  position: "백엔드 개발자",
  status: "APPLIED" as const,
  appliedAt: "2026-06-30",
  memo: "1차 서류 제출",
};

/** 행 잠금 결과: 내 지원 내역이고 현재 단계가 status */
const lockReturns = (status: string | null) =>
  tx.$queryRaw.mockResolvedValue(status ? [{ id: APPLICATION_ID, status }] : []);

// ─── 테스트 ───────────────────────────────────────────────────────────────────
describe("ApplicationService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ── createApplication() ────────────────────────────────────────────────────
  describe("createApplication()", () => {
    it("지원 내역을 만들면서 최초 단계를 변경 기록의 첫 행으로 함께 저장해야 한다", async () => {
      mockApplication.create.mockResolvedValue(fakeApplication as never);

      const result = await createApplication(USER_ID, createDto);

      expect(result).toEqual(fakeApplication);
      expect(mockApplication.create).toHaveBeenCalledWith({
        data: {
          companyName: createDto.companyName,
          position: createDto.position,
          status: createDto.status,
          appliedAt: new Date(createDto.appliedAt),
          deadlineAt: null,
          memo: createDto.memo,
          userId: USER_ID,
          statusHistories: { create: { fromStatus: null, toStatus: "APPLIED" } },
        },
      });
    });

    it("공고 마감일이 있으면 Date 로 저장해야 한다", async () => {
      mockApplication.create.mockResolvedValue(fakeApplication as never);

      await createApplication(USER_ID, { ...createDto, deadlineAt: "2026-07-10" });

      expect(mockApplication.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ deadlineAt: new Date("2026-07-10") }),
      });
    });

    it("appliedAt이 없으면 현재 시각, memo가 없으면 null로 저장해야 한다", async () => {
      mockApplication.create.mockResolvedValue(fakeApplication as never);

      await createApplication(USER_ID, {
        companyName: createDto.companyName,
        position: createDto.position,
        status: "DOCUMENT_PASS",
      });

      expect(mockApplication.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          appliedAt: NOW,
          memo: null,
          statusHistories: { create: { fromStatus: null, toStatus: "DOCUMENT_PASS" } },
        }),
      });
    });
  });

  // ── getApplications() ──────────────────────────────────────────────────────
  describe("getStatusCounts()", () => {
    it("내 지원 내역을 단계별로 세고, 없는 단계는 0 으로 채운다", async () => {
      vi.mocked(prisma.application.groupBy).mockResolvedValue([
        { status: "APPLIED", _count: { _all: 3 } },
        { status: "INTERVIEW", _count: { _all: 1 } },
      ] as never);

      const result = await getStatusCounts(USER_ID);

      expect(result).toEqual({ APPLIED: 3, DOCUMENT_PASS: 0, INTERVIEW: 1, FINAL_PASS: 0, REJECTED: 0 });
      expect(prisma.application.groupBy).toHaveBeenCalledWith({
        by: ["status"],
        where: { userId: USER_ID },
        _count: { _all: true },
      });
    });
  });

  describe("getApplications()", () => {
    it("limit 이 없으면 전체를 지원일 최신순 → id 순으로 반환하고 nextCursor 는 null 이다", async () => {
      const fakeList = [fakeApplication];
      mockApplication.findMany.mockResolvedValue(fakeList as never);

      const result = await getApplications(USER_ID);

      expect(result).toEqual({ items: fakeList, nextCursor: null });
      expect(mockApplication.findMany).toHaveBeenCalledWith({
        where: { userId: USER_ID, AND: [] },
        orderBy: [{ appliedAt: "desc" }, { id: "desc" }],
      });
    });

    it("지원 내역이 없으면 빈 배열을 반환해야 한다", async () => {
      mockApplication.findMany.mockResolvedValue([] as never);

      const result = await getApplications(USER_ID);

      expect(result).toEqual({ items: [], nextCursor: null });
    });

    it("검색어(회사명·직무)·단계·cursor 조건과 limit + 1 개 조회", async () => {
      mockApplication.findMany.mockResolvedValue([fakeApplication] as never);
      const cursor = { value: new Date("2026-07-01"), id: "app-9" };

      const result = await getApplications(USER_ID, { q: "네이버", status: "INTERVIEW", cursor, limit: 20 });

      const contains = { contains: "네이버", mode: "insensitive" };
      expect(mockApplication.findMany).toHaveBeenCalledWith({
        where: {
          userId: USER_ID,
          AND: [
            { OR: [{ companyName: contains }, { position: contains }, { memo: contains }] },
            { status: "INTERVIEW" },
            {
              OR: [
                { appliedAt: { lt: new Date("2026-07-01") } },
                { appliedAt: new Date("2026-07-01"), id: { lt: "app-9" } },
              ],
            },
          ],
        },
        orderBy: [{ appliedAt: "desc" }, { id: "desc" }],
        take: 21,
      });
      expect(result).toEqual({ items: [fakeApplication], nextCursor: null });
    });
  });

  // ── getApplicationById() ───────────────────────────────────────────────────
  describe("getApplicationById()", () => {
    it("존재하는 지원 내역을 반환해야 한다", async () => {
      mockApplication.findFirst.mockResolvedValue(fakeApplication as never);

      const result = await getApplicationById(APPLICATION_ID, USER_ID);

      expect(result).toEqual(fakeApplication);
      expect(mockApplication.findFirst).toHaveBeenCalledWith({
        where: { id: APPLICATION_ID, userId: USER_ID },
      });
    });

    it("존재하지 않는 id면 404 에러를 던져야 한다", async () => {
      mockApplication.findFirst.mockResolvedValue(null);

      await expect(
        getApplicationById("not-exist-id", USER_ID),
      ).rejects.toThrow("지원 내역을 찾을 수 없습니다.");
    });
  });

  // ── updateApplication() ────────────────────────────────────────────────────
  describe("updateApplication()", () => {
    const updatedApplication = { ...fakeApplication, status: "INTERVIEW" };

    beforeEach(() => {
      tx.application.update.mockResolvedValue(updatedApplication);
    });

    it("단계가 바뀌면 이전·새 단계와 메모를 같은 트랜잭션에서 기록하고 수정해야 한다", async () => {
      lockReturns("DOCUMENT_PASS");

      const result = await updateApplication(APPLICATION_ID, USER_ID, {
        status: "INTERVIEW",
        statusMemo: "1차 면접 안내 받음",
        memo: "면접 일정 확정",
      });

      expect(result).toEqual(updatedApplication);
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(tx.applicationStatusHistory.create).toHaveBeenCalledWith({
        data: {
          applicationId: APPLICATION_ID,
          fromStatus: "DOCUMENT_PASS",
          toStatus: "INTERVIEW",
          memo: "1차 면접 안내 받음",
        },
      });
      // 단계 메모는 지원 내역 컬럼이 아니므로 update 에는 넘기지 않는다
      expect(tx.application.update).toHaveBeenCalledWith({
        where: { id: APPLICATION_ID },
        data: { status: "INTERVIEW", memo: "면접 일정 확정" },
      });
    });

    it("행 잠금은 id 와 userId 로 FOR UPDATE 조회한다", async () => {
      lockReturns("APPLIED");

      await updateApplication(APPLICATION_ID, USER_ID, { status: "INTERVIEW" });

      const [strings, ...values] = tx.$queryRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
      expect(strings.join("?")).toContain("FOR UPDATE");
      expect(values).toEqual([APPLICATION_ID, USER_ID]);
    });

    it("단계 메모 없이 단계만 바뀌면 메모를 null 로 기록한다", async () => {
      lockReturns("APPLIED");

      await updateApplication(APPLICATION_ID, USER_ID, { status: "REJECTED" });

      expect(tx.applicationStatusHistory.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ fromStatus: "APPLIED", toStatus: "REJECTED", memo: null }),
      });
    });

    it("같은 단계로 바꾸면 변경 기록을 만들지 않는다", async () => {
      lockReturns("INTERVIEW");

      await updateApplication(APPLICATION_ID, USER_ID, { status: "INTERVIEW", statusMemo: "중복" });

      expect(tx.applicationStatusHistory.create).not.toHaveBeenCalled();
      expect(tx.application.update).toHaveBeenCalledTimes(1);
    });

    it("단계를 보내지 않으면 변경 기록을 만들지 않는다", async () => {
      lockReturns("APPLIED");

      await updateApplication(APPLICATION_ID, USER_ID, { memo: "메모만 수정" });

      expect(tx.applicationStatusHistory.create).not.toHaveBeenCalled();
      expect(tx.application.update).toHaveBeenCalledWith({
        where: { id: APPLICATION_ID },
        data: { memo: "메모만 수정" },
      });
    });

    it("허용되지 않은 필드(userId 등)가 섞여 와도 Prisma에는 허용 필드만 전달해야 한다", async () => {
      lockReturns("APPLIED");

      const tampered = { memo: "수정", userId: "other-user", interviewAt: "2026-07-01" };
      await updateApplication(APPLICATION_ID, USER_ID, tampered as never);

      expect(tx.application.update).toHaveBeenCalledWith({
        where: { id: APPLICATION_ID },
        data: { memo: "수정" },
      });
    });

    it("마감일은 값이면 Date 로 바꾸고, null 이면 지운다", async () => {
      lockReturns("APPLIED");

      await updateApplication(APPLICATION_ID, USER_ID, { deadlineAt: "2026-07-20" });
      await updateApplication(APPLICATION_ID, USER_ID, { deadlineAt: null });

      expect(tx.application.update).toHaveBeenNthCalledWith(1, {
        where: { id: APPLICATION_ID },
        data: { deadlineAt: new Date("2026-07-20") },
      });
      expect(tx.application.update).toHaveBeenNthCalledWith(2, {
        where: { id: APPLICATION_ID },
        data: { deadlineAt: null },
      });
    });

    it("없거나 남의 지원 내역이면(잠글 행이 없으면) 404 이고 기록·수정하지 않는다", async () => {
      lockReturns(null);

      await expect(
        updateApplication("not-exist-id", USER_ID, { status: "INTERVIEW" }),
      ).rejects.toMatchObject({ statusCode: 404, message: "지원 내역을 찾을 수 없습니다." });

      expect(tx.applicationStatusHistory.create).not.toHaveBeenCalled();
      expect(tx.application.update).not.toHaveBeenCalled();
    });
  });

  // ── deleteApplication() ────────────────────────────────────────────────────
  describe("deleteApplication()", () => {
    it("지원 내역을 삭제해야 한다", async () => {
      // deleteApplication 내부에서 getApplicationById → findFirst 먼저 호출됨
      mockApplication.findFirst.mockResolvedValue(fakeApplication as never);
      mockApplication.delete.mockResolvedValue(fakeApplication as never);

      await deleteApplication(APPLICATION_ID, USER_ID);

      expect(mockApplication.delete).toHaveBeenCalledWith({
        where: { id: APPLICATION_ID },
      });
    });

    it("존재하지 않는 지원 내역이면 404 에러를 던지고 delete는 호출하지 않아야 한다", async () => {
      mockApplication.findFirst.mockResolvedValue(null);

      await expect(
        deleteApplication("not-exist-id", USER_ID),
      ).rejects.toThrow("지원 내역을 찾을 수 없습니다.");

      expect(mockApplication.delete).not.toHaveBeenCalled();
    });
  });

  // ── getStatusHistory() ─────────────────────────────────────────────────────
  describe("getStatusHistory()", () => {
    it("내 지원 내역의 단계 변경 기록을 오래된 순으로 반환해야 한다", async () => {
      const history = [{ id: "h1", fromStatus: null, toStatus: "APPLIED" }];
      mockApplication.findFirst.mockResolvedValue(fakeApplication as never);
      mockHistory.findMany.mockResolvedValue(history as never);

      await expect(getStatusHistory(APPLICATION_ID, USER_ID)).resolves.toEqual(history);
      expect(mockApplication.findFirst).toHaveBeenCalledWith({
        where: { id: APPLICATION_ID, userId: USER_ID },
      });
      expect(mockHistory.findMany).toHaveBeenCalledWith({
        where: { applicationId: APPLICATION_ID },
        orderBy: [{ changedAt: "asc" }, { id: "asc" }],
      });
    });

    it("남의 지원 내역이면 404 이고 기록을 조회하지 않는다", async () => {
      mockApplication.findFirst.mockResolvedValue(null);

      await expect(getStatusHistory(APPLICATION_ID, "other-user")).rejects.toMatchObject({ statusCode: 404 });
      expect(mockHistory.findMany).not.toHaveBeenCalled();
    });
  });
});
