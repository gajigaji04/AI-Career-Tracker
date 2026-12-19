import { describe, it, expect, vi, afterEach } from "vitest";
import { Writable } from "node:stream";
import pino from "pino";
import { resolveRequestId } from "../config/requestId";
import { reportError, setErrorReporter } from "../config/errorReporter";
import { baseLoggerOptions, logger } from "../config/logger";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe("resolveRequestId", () => {
  it("앞단이 넘긴 안전한 값은 그대로 쓴다", () => {
    expect(resolveRequestId("abc-123_x.y")).toBe("abc-123_x.y");
  });

  it("값이 없거나 문자열이 아니면 UUID 를 새로 만든다", () => {
    expect(resolveRequestId(undefined)).toMatch(UUID);
    expect(resolveRequestId(["a", "b"])).toMatch(UUID);
  });

  it("허용하지 않는 문자(줄바꿈·공백 등)나 64자를 넘는 값은 버리고 새로 만든다", () => {
    expect(resolveRequestId("bad\nid")).toMatch(UUID);
    expect(resolveRequestId("has space")).toMatch(UUID);
    expect(resolveRequestId("a".repeat(65))).toMatch(UUID);
    expect(resolveRequestId("")).toMatch(UUID);
  });
});

describe("reportError", () => {
  afterEach(() => {
    setErrorReporter(null);
    vi.restoreAllMocks();
  });

  it("등록된 reporter 가 없으면 아무것도 하지 않는다", () => {
    expect(() => reportError(new Error("x"), { source: "request" })).not.toThrow();
  });

  it("등록된 reporter 에 오류와 문맥을 넘긴다", () => {
    const reporter = vi.fn();
    setErrorReporter(reporter);
    const error = new Error("boom");

    reportError(error, { source: "request", requestId: "r-1", method: "GET", path: "/studies" });

    expect(reporter).toHaveBeenCalledWith(error, { source: "request", requestId: "r-1", method: "GET", path: "/studies" });
  });

  it("reporter 가 실패해도 예외를 밖으로 던지지 않고 경고 로그만 남긴다", () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    setErrorReporter(() => {
      throw new Error("reporter down");
    });

    expect(() => reportError(new Error("boom"), { source: "uncaughtException" })).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("logger 가림 설정", () => {
  it("요청·응답 로그의 인증 헤더·쿠키를 가린다", () => {
    const lines: string[] = [];
    const stream = new Writable({
      write(chunk, _enc, cb) {
        lines.push(String(chunk));
        cb();
      },
    });
    const testLogger = pino(baseLoggerOptions, stream);

    testLogger.info(
      {
        req: { method: "GET", url: "/auth/me", headers: { cookie: "accessToken=secret", authorization: "Bearer secret", host: "x" } },
        res: { statusCode: 200, headers: { "set-cookie": "refreshToken=secret" } },
      },
      "request completed",
    );

    const entry = JSON.parse(lines[0]!);
    expect(lines[0]!).not.toContain("secret");
    expect(entry.req.headers.cookie).toBe("[REDACTED]");
    expect(entry.req.headers.authorization).toBe("[REDACTED]");
    expect(entry.res.headers["set-cookie"]).toBe("[REDACTED]");
    expect(entry.req.headers.host).toBe("x");
    expect(entry.service).toBe("careerhub-backend");
  });
});
