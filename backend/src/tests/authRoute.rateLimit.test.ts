import { describe, it, expect, vi } from "vitest";
import express from "express";
import request from "supertest";

// 라우트에 authLimiter 가 실제로 붙어 있는지 확인한다.
// 컨트롤러는 바로 200 을 주는 가짜로 바꾸고, limiter·검증 미들웨어는 실제 것을 쓴다.
// (limiter 카운터는 모듈 단위라 파일을 나눠 다른 limiter 테스트와 섞이지 않게 함)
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
    forgotPassword: ok,
    resetPassword: ok,
    requestFindEmail: ok,
    verifyFindEmail: ok,
  };
});

import authRouter from "../routes/auth.route";

describe("POST /auth/reset-password — 요청 제한", () => {
  it("같은 IP에서 10회까지는 처리하고 11번째 요청은 429를 반환한다", async () => {
    const app = express();
    app.use(express.json());
    app.use("/auth", authRouter);

    const body = { token: "reset-token", password: "newpassword1234" };

    for (let i = 0; i < 10; i++) {
      const res = await request(app).post("/auth/reset-password").send(body);
      expect(res.status).toBe(200);
    }

    const blocked = await request(app).post("/auth/reset-password").send(body);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({
      success: false,
      message: "요청이 너무 많습니다. 잠시 후 다시 시도해주세요.",
    });
  });
});
