import { describe, it, expect, vi } from "vitest";
import express from "express";
import request from "supertest";

// 라우트에 authLimiter 가 실제로 붙어 있는지 확인한다.
// 컨트롤러는 바로 200 을 주는 가짜, 인증은 통과로 바꾸고 limiter·검증 미들웨어는 실제 것을 쓴다.
vi.mock("../controllers/auth.controller", () => {
  const ok = (_req: unknown, res: express.Response) => {
    res.status(200).json({ success: true });
  };
  return {
    register: ok,
    login: ok,
    refresh: ok,
    logout: ok,
    getMe: ok,
    updateMe: ok,
    changePassword: ok,
    deleteMe: ok,
    forgotPassword: ok,
    resetPassword: ok,
    requestFindEmail: ok,
    verifyFindEmail: ok,
    agreeConsents: ok,
    exportMe: ok,
    listOAuthAccounts: ok,
    unlinkOAuthAccount: ok,
    getRestore: ok,
    restore: ok,
    cancelRestore: ok,
  };
});

vi.mock("../controllers/oauth.controller", () => {
  const ok = (_req: unknown, res: express.Response) => {
    res.status(200).json({ success: true });
  };
  return {
    listProviders: ok,
    start: ok,
    callback: ok,
    getPending: ok,
    complete: ok,
    mockAuthorize: ok,
    mockApprove: ok,
  };
});

vi.mock("../middlewares/auth.middleware", () => ({
  authenticate: (req: { userId?: string }, _res: unknown, next: () => void) => {
    req.userId = "user-1";
    next();
  },
}));

// limiter 카운터는 모듈 안에 있으므로, 엔드포인트마다 라우터를 새로 불러와 카운터를 분리한다
const buildApp = async () => {
  vi.resetModules();
  const authRouter = (await import("../routes/auth.route.js")).default as unknown as express.Router;
  const app = express();
  app.use(express.json());
  app.use("/auth", authRouter);
  return app;
};

describe("인증 API 요청 제한 (15분 10회)", () => {
  it.each([
    ["post", "/auth/reset-password", { token: "reset-token", password: "newpassword1234" }],
    ["patch", "/auth/me/password", { currentPassword: "oldpassword1234", newPassword: "newpassword1234" }],
    ["delete", "/auth/me", { password: "password1234" }],
    ["get", "/auth/me/export", {}],
    ["post", "/auth/restore", {}],
  ] as const)("%s %s: 같은 IP에서 10회까지 처리하고 11번째 요청은 429", async (method, path, body) => {
    const app = await buildApp();

    for (let i = 0; i < 10; i++) {
      const res = await request(app)[method](path).send(body);
      expect(res.status).toBe(200);
    }

    const blocked = await request(app)[method](path).send(body);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({
      success: false,
      message: "요청이 너무 많습니다. 잠시 후 다시 시도해주세요.",
    });
  });
});

describe("소셜 로그인 요청 제한 (15분 30회)", () => {
  it.each([
    ["get", "/auth/oauth/github", {}],
    ["get", "/auth/oauth/github/callback", {}],
    ["post", "/auth/oauth/complete", { name: "이름", nickname: "닉", agreeTerms: true, agreePrivacy: true }],
  ] as const)("%s %s: 30회까지 처리하고 31번째 요청은 429", async (method, path, body) => {
    vi.resetModules();
    const oauthRouter = (await import("../routes/oauth.route.js")).default as unknown as express.Router;
    const app = express();
    app.use(express.json());
    app.use("/auth/oauth", oauthRouter);

    for (let i = 0; i < 30; i++) {
      const res = await request(app)[method](path).send(body);
      expect(res.status).toBe(200);
    }
    const blocked = await request(app)[method](path).send(body);
    expect(blocked.status).toBe(429);
  });
});
