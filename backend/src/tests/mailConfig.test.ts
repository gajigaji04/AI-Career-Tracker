import { describe, it, expect, afterEach } from "vitest";
import { DEFAULT_MAIL_FROM, getMailFrom, isSandboxSender } from "../config/mail";

describe("메일 발신 설정", () => {
  const original = process.env.RESEND_FROM_EMAIL;
  afterEach(() => {
    if (original === undefined) delete process.env.RESEND_FROM_EMAIL;
    else process.env.RESEND_FROM_EMAIL = original;
  });

  it("RESEND_FROM_EMAIL 이 없거나 빈 값이면 샌드박스 기본 주소를 쓴다", () => {
    delete process.env.RESEND_FROM_EMAIL;
    expect(getMailFrom()).toBe(DEFAULT_MAIL_FROM);
    process.env.RESEND_FROM_EMAIL = "";
    expect(getMailFrom()).toBe(DEFAULT_MAIL_FROM);
  });

  it("도메인 발신 주소를 설정하면 그대로 쓰고 샌드박스가 아니다", () => {
    process.env.RESEND_FROM_EMAIL = "CareerHub <noreply@example.com>";
    expect(getMailFrom()).toBe("CareerHub <noreply@example.com>");
    expect(isSandboxSender(getMailFrom())).toBe(false);
    expect(isSandboxSender(DEFAULT_MAIL_FROM)).toBe(true);
  });
});
