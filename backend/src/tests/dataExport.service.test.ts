import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../prisma/prisma", () => ({
  prisma: { user: { findUnique: vi.fn() } },
}));

import { prisma } from "../prisma/prisma";
import { exportUserData, EXPORT_FORMAT_VERSION } from "../services/dataExport.service";
import { AppError } from "../errors/AppError";

const mockUser = vi.mocked(prisma.user);

const RELATIONS = [
  "consents",
  "studies",
  "projects",
  "applications",
  "jobPostings",
  "jobFitAnalyses",
  "resumes",
  "resumeAnalyses",
  "aiAnalyses",
  "mockInterviewSessions",
  "aiUsages",
] as const;

describe("exportUserData() (D1)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("본인 id 로만 조회하고, 인증용 내부 값·이력서 저장 경로는 select 하지 않는다", async () => {
    mockUser.findUnique.mockResolvedValue({
      id: "user-1",
      email: "me@example.com",
      ...Object.fromEntries(RELATIONS.map((key) => [key, []])),
    } as never);

    await exportUserData("user-1");

    const args = mockUser.findUnique.mock.calls[0]![0] as { where: unknown; select: Record<string, unknown> };
    expect(args.where).toEqual({ id: "user-1" });
    for (const secret of [
      "password",
      "tokenVersion",
      "phoneVerificationCode",
      "phoneVerificationCodeExpiresAt",
      "phoneVerificationAttempts",
      "passwordResetToken",
      "passwordResetTokenExpiresAt",
      "reminderDispatches",
    ]) {
      expect(args.select).not.toHaveProperty(secret);
    }
    expect(args.select.resumes).toEqual(
      expect.objectContaining({ select: { id: true, fileName: true, version: true, createdAt: true } }),
    );
    for (const relation of RELATIONS) expect(args.select).toHaveProperty(relation);
    // AI 결과는 편집 이력(내용·시각)도 함께 내보낸다
    expect(args.select.aiAnalyses).toEqual(
      expect.objectContaining({ include: { revisions: { orderBy: { createdAt: "asc" }, select: { content: true, createdAt: true } } } }),
    );
  });

  it("프로필과 관계 데이터를 나눠 형식 정보와 함께 돌려준다", async () => {
    mockUser.findUnique.mockResolvedValue({
      id: "user-1",
      email: "me@example.com",
      name: "나",
      ...Object.fromEntries(RELATIONS.map((key) => [key, []])),
      studies: [{ id: "st-1", title: "React" }],
    } as never);

    const data = await exportUserData("user-1", new Date("2026-12-10T03:00:00Z"));

    expect(data.format).toBe("careerhub-export");
    expect(data.formatVersion).toBe(EXPORT_FORMAT_VERSION);
    expect(data.exportedAt).toBe("2026-12-10T03:00:00.000Z");
    expect(data.profile).toEqual({ id: "user-1", email: "me@example.com", name: "나" });
    expect(data.studies).toEqual([{ id: "st-1", title: "React" }]);
    expect(data.profile).not.toHaveProperty("studies");
  });

  it("사용자가 없으면 404", async () => {
    mockUser.findUnique.mockResolvedValue(null);

    const error = await exportUserData("gone").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).statusCode).toBe(404);
  });
});
