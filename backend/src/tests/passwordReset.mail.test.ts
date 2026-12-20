import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  info: vi.fn(),
  error: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
}));

vi.mock("resend", () => ({
  Resend: vi.fn().mockImplementation(function MockResend() {
    return { emails: { send: mocks.send } };
  }),
}));
vi.mock("../config/logger", () => ({ logger: { info: mocks.info, error: mocks.error } }));
vi.mock("../prisma/prisma", () => ({
  prisma: { user: { findUnique: mocks.findUnique, update: mocks.update } },
}));

import { requestPasswordReset } from "../services/auth.service";

const USER = { id: "user-1", email: "user@example.com" };

describe("requestPasswordReset() 메일 발송 분기", () => {
  const originalEnv = process.env.NODE_ENV;
  const originalFrontend = process.env.FRONTEND_URL;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FRONTEND_URL = "http://localhost:5173";
    mocks.findUnique.mockResolvedValue(USER);
    mocks.update.mockResolvedValue({});
    mocks.send.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
    process.env.FRONTEND_URL = originalFrontend;
  });

  it("개발 모드에서는 메일을 보내지 않고 재설정 링크를 로그로 남긴다", async () => {
    process.env.NODE_ENV = "development";

    await requestPasswordReset(USER.email);

    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.update).toHaveBeenCalledTimes(1);
    expect(mocks.info).toHaveBeenCalledWith(
      expect.objectContaining({
        email: USER.email,
        resetUrl: expect.stringMatching(/^http:\/\/localhost:5173\/reset-password\?token=[0-9a-f]{64}$/),
      }),
      expect.any(String),
    );
  });

  it("탈퇴 유예 중인 계정에는 재설정 링크를 만들지도 보내지도 않는다", async () => {
    process.env.NODE_ENV = "production";
    mocks.findUnique.mockResolvedValue({ ...USER, deletedAt: new Date() });

    await requestPasswordReset(USER.email);

    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("운영 모드에서는 Resend 로 메일을 보낸다", async () => {
    process.env.NODE_ENV = "production";

    await requestPasswordReset(USER.email);

    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ to: USER.email }));
    expect(mocks.info).not.toHaveBeenCalled();
  });

  it("샌드박스 발신 주소로 발송이 실패하면 원인 안내를 로그에 남긴다", async () => {
    process.env.NODE_ENV = "production";
    delete process.env.RESEND_FROM_EMAIL;
    mocks.send.mockResolvedValue({ error: { message: "forbidden" } });

    await requestPasswordReset(USER.email);

    expect(mocks.error).toHaveBeenCalledWith(
      expect.objectContaining({ sandbox: true }),
      expect.stringContaining("onboarding@resend.dev"),
    );
  });

  it("가입하지 않은 이메일이면 개발 모드에서도 아무것도 하지 않는다", async () => {
    process.env.NODE_ENV = "development";
    mocks.findUnique.mockResolvedValue(null);

    await requestPasswordReset("nobody@example.com");

    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.info).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  });
});
