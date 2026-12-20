import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("../prisma/prisma", () => ({
  prisma: {
    user: { findMany: vi.fn(), delete: vi.fn() },
    aiAnalysis: { deleteMany: vi.fn() },
    application: { deleteMany: vi.fn() },
    study: { deleteMany: vi.fn() },
    project: { deleteMany: vi.fn() },
    resume: { findMany: vi.fn(), deleteMany: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}));

// S3 정리는 resume.service 테스트에서 따로 검증한다
vi.mock("../services/resume.service", () => ({ removeResumeFiles: vi.fn() }));
vi.mock("../config/logger", () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

import { prisma } from "../prisma/prisma";
import { removeResumeFiles } from "../services/resume.service";
import {
  deletionScheduledAt,
  isWithinGrace,
  purgeExpiredAccounts,
  readRestoreToken,
  runAccountPurge,
  signRestoreToken,
  startAccountPurgeScheduler,
} from "../services/accountDeletion.service";
import jwt from "jsonwebtoken";

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-20T03:00:00.000Z");
const EXPIRED = new Date(NOW.getTime() - 31 * DAY_MS);
const FILE_URLS = ["https://bucket.s3.ap-northeast-2.amazonaws.com/resumes/u1/1-a.pdf"];

const mockRemoveResumeFiles = vi.mocked(removeResumeFiles);

beforeEach(() => {
  vi.clearAllMocks();
  process.env.JWT_SECRET = "test-jwt-secret";
  vi.mocked(prisma.$transaction).mockImplementation(((fn: (tx: typeof prisma) => unknown) => fn(prisma)) as never);
  vi.mocked(prisma.resume.findMany).mockResolvedValue(FILE_URLS.map((fileUrl) => ({ fileUrl })) as never);
});

describe("유예 기간 계산", () => {
  it("삭제 예정 시각은 탈퇴 신청 30일 뒤이고, 그 시각부터는 유예 기간이 아니다", () => {
    const deletedAt = new Date("2026-12-01T00:00:00.000Z");
    const scheduled = new Date("2026-12-31T00:00:00.000Z");

    expect(deletionScheduledAt(deletedAt)).toEqual(scheduled);
    expect(isWithinGrace(deletedAt, new Date(scheduled.getTime() - 1))).toBe(true);
    expect(isWithinGrace(deletedAt, scheduled)).toBe(false);
  });
});

describe("복구 확인 토큰", () => {
  it("서명한 토큰을 읽고, 없음·위조·다른 키·다른 audience 는 null", () => {
    const token = signRestoreToken({ id: "u1", tokenVersion: 2 });

    expect(readRestoreToken(token)).toEqual({ userId: "u1", tokenVersion: 2 });
    expect(readRestoreToken(undefined)).toBeNull();
    expect(readRestoreToken("garbage")).toBeNull();
    // 액세스 토큰 키로 직접 서명하면 받지 않는다 (별도 파생 키)
    const forged = jwt.sign({ userId: "u1", tokenVersion: 2 }, process.env.JWT_SECRET!, {
      audience: "careerhub-account-restore",
    });
    expect(readRestoreToken(forged)).toBeNull();
  });

  it("10분이 지나면 만료된다", () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    try {
      const token = signRestoreToken({ id: "u1", tokenVersion: 0 });
      vi.setSystemTime(new Date(NOW.getTime() + 11 * 60 * 1000));
      expect(readRestoreToken(token)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("purgeExpiredAccounts()", () => {
  it("유예가 지난 계정을 행 잠금 → 재확인 → 자식 → 부모 순서로 지우고, 커밋 뒤 이력서 파일을 정리한다", async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([{ id: "u1" }] as never);
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ deletedAt: EXPIRED }] as never);

    const result = await purgeExpiredAccounts(NOW);

    expect(result).toEqual({ purged: 1, skipped: 0, failed: 0 });
    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: { deletedAt: { lte: new Date(NOW.getTime() - 30 * DAY_MS) } },
      select: { id: true },
      orderBy: { deletedAt: "asc" },
      take: 200,
    });
    const where = { where: { userId: "u1" } };
    expect(prisma.aiAnalysis.deleteMany).toHaveBeenCalledWith(where);
    expect(prisma.application.deleteMany).toHaveBeenCalledWith(where);
    expect(prisma.study.deleteMany).toHaveBeenCalledWith(where);
    expect(prisma.project.deleteMany).toHaveBeenCalledWith(where);
    expect(prisma.resume.deleteMany).toHaveBeenCalledWith(where);
    expect(prisma.user.delete).toHaveBeenCalledWith({ where: { id: "u1" } });

    const order = (fn: unknown) => vi.mocked(fn as () => void).mock.invocationCallOrder[0]!;
    const sequence = [
      prisma.$queryRaw,
      prisma.resume.findMany,
      prisma.aiAnalysis.deleteMany,
      prisma.application.deleteMany,
      prisma.resume.deleteMany,
      prisma.user.delete,
      mockRemoveResumeFiles,
    ].map(order);
    expect(sequence).toEqual([...sequence].sort((a, b) => a - b));
    expect(mockRemoveResumeFiles).toHaveBeenCalledWith(FILE_URLS);
  });

  it.each([
    ["그 사이 복구됨", [{ deletedAt: null }]],
    ["그 사이 다른 실행이 지움", []],
    ["아직 유예 기간 안", [{ deletedAt: new Date(NOW.getTime() - 29 * DAY_MS) }]],
  ])("잠근 뒤 다시 보니 %s 이면 건너뛰고 지우지 않는다", async (_name, rows) => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([{ id: "u1" }] as never);
    vi.mocked(prisma.$queryRaw).mockResolvedValue(rows as never);

    const result = await purgeExpiredAccounts(NOW);

    expect(result).toEqual({ purged: 0, skipped: 1, failed: 0 });
    expect(prisma.aiAnalysis.deleteMany).not.toHaveBeenCalled();
    expect(prisma.user.delete).not.toHaveBeenCalled();
    expect(mockRemoveResumeFiles).not.toHaveBeenCalled();
  });

  it("한 계정이 실패해도 다음 계정을 계속 지우고, 실패한 계정의 파일은 지우지 않는다 (다음 실행에서 재시도)", async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([{ id: "u1" }, { id: "u2" }] as never);
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ deletedAt: EXPIRED }] as never);
    vi.mocked(prisma.user.delete).mockRejectedValueOnce(new Error("db down")).mockResolvedValueOnce({} as never);

    const result = await purgeExpiredAccounts(NOW);

    expect(result).toEqual({ purged: 1, skipped: 0, failed: 1 });
    expect(mockRemoveResumeFiles).toHaveBeenCalledTimes(1);
  });

  it("대상이 없으면 아무것도 하지 않는다", async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([] as never);

    await expect(purgeExpiredAccounts(NOW)).resolves.toEqual({ purged: 0, skipped: 0, failed: 0 });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

describe("runAccountPurge()·startAccountPurgeScheduler()", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("실행 중이면 겹쳐 실행하지 않는다", async () => {
    let release!: (value: unknown) => void;
    vi.mocked(prisma.user.findMany).mockReturnValueOnce(new Promise((resolve) => (release = resolve)) as never);

    const first = runAccountPurge(NOW);
    await expect(runAccountPurge(NOW)).resolves.toBeNull();
    release([]);

    await expect(first).resolves.toEqual({ purged: 0, skipped: 0, failed: 0 });
    expect(prisma.user.findMany).toHaveBeenCalledTimes(1);
  });

  it("대상 조회가 실패해도 예외를 밖으로 던지지 않는다 (타이머가 프로세스를 죽이지 않게)", async () => {
    vi.mocked(prisma.user.findMany).mockRejectedValueOnce(new Error("db down"));

    await expect(runAccountPurge(NOW)).resolves.toBeNull();
  });

  it("시작 1분 뒤 한 번, 이후 하루마다 실행하고, 정지하면 더 실행하지 않는다", async () => {
    vi.useFakeTimers();
    vi.mocked(prisma.user.findMany).mockResolvedValue([] as never);

    const stop = startAccountPurgeScheduler();
    await vi.advanceTimersByTimeAsync(59 * 1000);
    expect(prisma.user.findMany).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(prisma.user.findMany).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(DAY_MS);
    expect(prisma.user.findMany).toHaveBeenCalledTimes(2);

    stop();
    await vi.advanceTimersByTimeAsync(2 * DAY_MS);
    expect(prisma.user.findMany).toHaveBeenCalledTimes(2);
  });
});
