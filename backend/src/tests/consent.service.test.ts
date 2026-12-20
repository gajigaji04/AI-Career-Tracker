import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../prisma/prisma", () => ({
  prisma: { userConsent: { findMany: vi.fn(), createMany: vi.fn() } },
}));

import { prisma } from "../prisma/prisma";
import { agreeToCurrentConsents, currentConsentRows, getConsentStatus } from "../services/consent.service";
import { PRIVACY_VERSION, TERMS_VERSION } from "../config/legal";

const mockConsent = vi.mocked(prisma.userConsent);

describe("consent.service (D1)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("currentConsentRows() 는 약관·방침의 현재 버전 두 행을 만든다", () => {
    expect(currentConsentRows()).toEqual([
      { type: "TERMS", version: TERMS_VERSION },
      { type: "PRIVACY", version: PRIVACY_VERSION },
    ]);
  });

  it("현재 버전 동의만 조회하고, 둘 다 있으면 재동의가 필요 없다", async () => {
    const at = new Date("2026-12-10T00:00:00Z");
    mockConsent.findMany.mockResolvedValue([
      { type: "TERMS", agreedAt: at },
      { type: "PRIVACY", agreedAt: at },
    ] as never);

    const status = await getConsentStatus("user-1");

    expect(mockConsent.findMany).toHaveBeenCalledWith({
      where: { userId: "user-1", OR: currentConsentRows() },
      select: { type: true, agreedAt: true },
    });
    expect(status).toEqual({
      required: false,
      terms: { currentVersion: TERMS_VERSION, agreedAt: at },
      privacy: { currentVersion: PRIVACY_VERSION, agreedAt: at },
    });
  });

  it("한쪽만 동의했거나(이전 버전만 있는 경우 포함) 기록이 없으면 재동의가 필요하다", async () => {
    mockConsent.findMany.mockResolvedValueOnce([{ type: "TERMS", agreedAt: new Date() }] as never);
    expect((await getConsentStatus("user-1")).required).toBe(true);

    mockConsent.findMany.mockResolvedValueOnce([] as never);
    const none = await getConsentStatus("user-1");
    expect(none.required).toBe(true);
    expect(none.terms.agreedAt).toBeNull();
    expect(none.privacy.agreedAt).toBeNull();
  });

  it("재동의는 현재 버전을 중복 없이 추가하고(이전 기록은 지우지 않음) 갱신된 상태를 돌려준다", async () => {
    mockConsent.createMany.mockResolvedValue({ count: 2 } as never);
    mockConsent.findMany.mockResolvedValue([
      { type: "TERMS", agreedAt: new Date() },
      { type: "PRIVACY", agreedAt: new Date() },
    ] as never);

    const status = await agreeToCurrentConsents("user-1");

    expect(mockConsent.createMany).toHaveBeenCalledWith({
      data: currentConsentRows().map((row) => ({ ...row, userId: "user-1" })),
      skipDuplicates: true,
    });
    expect(status.required).toBe(false);
  });
});
