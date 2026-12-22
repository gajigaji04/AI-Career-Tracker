import { describe, it, expect, vi, beforeEach, beforeAll, afterEach } from "vitest";
import request from "supertest";

// ─── Prisma는 실제 DB 대신 mock으로 대체 (유닛 테스트와 동일한 경계) ───────────
// 이 파일은 "서비스 함수를 직접 호출"하는 대신, 실제 Express 앱에 HTTP 요청을 보내서
// 라우팅 → 인증 미들웨어 → 검증 미들웨어 → 컨트롤러 → 에러 핸들러가 실제로
// 맞물려 동작하는지를 검증한다.
vi.mock("../prisma/prisma", () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn(),
    },
    aiAnalysis: {
      deleteMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    aiAnalysisRevision: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      deleteMany: vi.fn(),
    },
    aiUsage: {
      groupBy: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
    },
    study: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      groupBy: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
    application: {
      findMany: vi.fn(),
      groupBy: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
    jobPosting: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    publicJobPosting: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
    jobFitAnalysis: {
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    applicationStatusHistory: {
      findMany: vi.fn(),
      create: vi.fn(),
    },
    resume: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      deleteMany: vi.fn(),
    },
    project: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
    resumeAnalysis: {
      findMany: vi.fn(),
      updateMany: vi.fn(),
      update: vi.fn(),
    },
    interview: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    mockInterviewSession: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
    userConsent: {
      findMany: vi.fn(),
      createMany: vi.fn(),
    },
    oAuthAccount: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      delete: vi.fn(),
    },
    $queryRaw: vi.fn(),
    // 트랜잭션 클라이언트로 같은 mock 객체를 넘긴다
    $transaction: vi.fn(),
  },
}));

// rate limiter 는 메모리 카운터가 테스트 파일 전체에서 공유돼, 인증 테스트가 늘어나면
// 순서에 따라 429 로 실패한다. 이 파일은 라우트 체인 검증용이므로 limiter 는 통과시키고,
// limiter 자체의 동작은 rateLimit.middleware.test.ts 에서 따로 검증한다.
vi.mock("../middlewares/rateLimit.middleware", () => ({
  authLimiter: (_req: unknown, _res: unknown, next: () => void) => next(),
  aiLimiter: (_req: unknown, _res: unknown, next: () => void) => next(),
  oauthLimiter: (_req: unknown, _res: unknown, next: () => void) => next(),
  githubLimiter: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

process.env.JWT_SECRET = "test-jwt-secret";
process.env.JWT_REFRESH_SECRET = "test-jwt-refresh-secret";
process.env.ALLOWED_ORIGIN = "http://localhost:5173";
// ai.service.ts constructs the Groq client eagerly at module load time, so `app`
// can't even be imported without this being set to something non-empty.
process.env.GROQ_API_KEY = "test-groq-key";

import { prisma } from "../prisma/prisma";
import { setErrorReporter } from "../config/errorReporter";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import express from "express";

// ES module `import` statements are hoisted above the process.env assignments
// above, regardless of source order — so `app` (which transitively constructs
// the Groq client from GROQ_API_KEY at module load time) must be loaded via a
// dynamic import instead, after the env vars are actually set.
let app: ReturnType<typeof express>;

const mockUser = vi.mocked(prisma.user);
const mockStudy = vi.mocked(prisma.study);
const mockApplication = vi.mocked(prisma.application);
const mockJobPosting = vi.mocked(prisma.jobPosting);

const fakeUser = {
  id: "user-id-123",
  email: "test@example.com",
  password: "",
  name: "테스터",
  nickname: "테스트닉네임",
  createdAt: new Date(),
  tokenVersion: 0,
};

beforeAll(async () => {
  fakeUser.password = await bcrypt.hash("password1234", 10);
  // TS's nodenext resolution doesn't narrow a dynamic import()'s `.default` for
  // this CJS module correctly (runtime value is correct — verified by every test
  // below actually hitting real routes) — hence the double cast.
  app = (await import("../app.js")).default as unknown as ReturnType<typeof express>;
});

describe("POST /auth/register", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("유효한 요청이면 201과 생성된 유저를 반환한다", async () => {
    mockUser.findUnique.mockResolvedValue(null);
    mockUser.create.mockResolvedValue({
      id: fakeUser.id,
      email: fakeUser.email,
      name: fakeUser.name,
      nickname: fakeUser.nickname,
    } as never);

    const res = await request(app).post("/auth/register").send({
      email: fakeUser.email,
      password: "password1234",
      name: fakeUser.name,
      nickname: fakeUser.nickname,
      agreeTerms: true,
      agreePrivacy: true,
    });

    expect(res.status).toBe(201);
    expect(mockUser.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ consents: { create: expect.any(Array) } }),
      }),
    );
    expect(res.body).toEqual({
      success: true,
      data: {
        id: fakeUser.id,
        email: fakeUser.email,
        name: fakeUser.name,
        nickname: fakeUser.nickname,
      },
    });
  });

  it("필수 필드(nickname)가 없으면 검증 미들웨어가 400을 반환하고 컨트롤러까지 도달하지 않는다", async () => {
    const res = await request(app).post("/auth/register").send({
      email: fakeUser.email,
      password: "password1234",
      name: fakeUser.name,
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(mockUser.create).not.toHaveBeenCalled();
  });

  it.each([
    ["동의 값이 없으면", {}],
    ["약관 동의가 false 면", { agreeTerms: false, agreePrivacy: true }],
    ["방침 동의가 false 면", { agreeTerms: true, agreePrivacy: false }],
  ])("%s 400 을 반환하고 가입하지 않는다 (D1)", async (_label, agreement) => {
    mockUser.findUnique.mockResolvedValue(null);

    const res = await request(app)
      .post("/auth/register")
      .send({ email: fakeUser.email, password: "password1234", name: fakeUser.name, nickname: fakeUser.nickname, ...agreement });

    expect(res.status).toBe(400);
    expect(mockUser.create).not.toHaveBeenCalled();
  });

  it("이미 사용 중인 이메일이면 500이 아니라 409를 반환한다", async () => {
    mockUser.findUnique.mockResolvedValue(fakeUser as never);

    const res = await request(app).post("/auth/register").send({
      email: fakeUser.email,
      password: "password1234",
      name: fakeUser.name,
      nickname: fakeUser.nickname,
      agreeTerms: true,
      agreePrivacy: true,
    });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ success: false, message: "이미 사용 중인 이메일입니다." });
    expect(mockUser.create).not.toHaveBeenCalled();
  });
});

describe("POST /auth/login", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("올바른 자격증명이면 200과 함께 accessToken/refreshToken 쿠키를 내려준다", async () => {
    mockUser.findUnique.mockResolvedValue(fakeUser as never);

    const res = await request(app)
      .post("/auth/login")
      .send({ email: fakeUser.email, password: "password1234" });

    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe(fakeUser.email);

    const cookies = res.headers["set-cookie"] as unknown as string[];
    expect(cookies.some((c) => c.startsWith("accessToken="))).toBe(true);
    expect(cookies.some((c) => c.startsWith("refreshToken="))).toBe(true);
    // 인증 토큰은 XSS로부터 보호되도록 httpOnly 쿠키여야 한다
    expect(cookies.every((c) => c.includes("HttpOnly"))).toBe(true);
  });

  it("비밀번호가 틀리면 401을 반환한다", async () => {
    mockUser.findUnique.mockResolvedValue(fakeUser as never);

    const res = await request(app)
      .post("/auth/login")
      .send({ email: fakeUser.email, password: "wrong-password" });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it("존재하지 않는 계정과 비밀번호 불일치의 응답이 상태 코드·본문까지 동일하다 (계정 존재 여부 비노출)", async () => {
    mockUser.findUnique.mockResolvedValueOnce(null);
    const unknown = await request(app)
      .post("/auth/login")
      .send({ email: "nobody@example.com", password: "password1234" });

    mockUser.findUnique.mockResolvedValueOnce(fakeUser as never);
    const wrongPw = await request(app)
      .post("/auth/login")
      .send({ email: fakeUser.email, password: "wrong-password" });

    expect(unknown.status).toBe(401);
    expect(wrongPw.status).toBe(401);
    expect(unknown.body).toEqual(wrongPw.body);
  });

  it("이메일 형식이 잘못되면 검증 미들웨어가 400을 반환하고 DB 조회까지 가지 않는다", async () => {
    const res = await request(app)
      .post("/auth/login")
      .send({ email: "not-an-email", password: "password1234" });

    expect(res.status).toBe(400);
    expect(mockUser.findUnique).not.toHaveBeenCalled();
  });
});

describe("POST /auth/refresh + POST /auth/logout — 로그아웃 후 리프레시 토큰 무효화", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("로그인 → 로그아웃 → 로그아웃 전 발급받은 refreshToken으로 재발급 시도하면 401을 반환한다", async () => {
    // 로그아웃은 브라우저 쿠키를 지우지만, 로그아웃 전에 이미 어딘가로 흘러나간
    // refreshToken 값 자체는 여전히 "서명은 유효한 문자열"로 남아있을 수 있다.
    // 그 상황(다른 기기/탈취된 토큰)을 재현하기 위해 agent(쿠키 자동관리) 대신
    // 로그인 응답의 Set-Cookie에서 refreshToken 값을 직접 꺼내 별도로 보관한다.
    mockUser.findUnique.mockResolvedValue(fakeUser as never);

    const loginRes = await request(app)
      .post("/auth/login")
      .send({ email: fakeUser.email, password: "password1234" });
    expect(loginRes.status).toBe(200);

    const loginCookies = loginRes.headers["set-cookie"] as unknown as string[];
    const staleRefreshCookie = loginCookies.find((c) => c.startsWith("refreshToken="))!;

    // 로그아웃 처리 (별도 요청 — 이 요청에도 같은 refreshToken을 실어 보낸다)
    mockUser.update.mockResolvedValue({ ...fakeUser, tokenVersion: 1 } as never);
    const logoutRes = await request(app)
      .post("/auth/logout")
      .set("Cookie", [staleRefreshCookie]);
    expect(logoutRes.status).toBe(200);
    expect(mockUser.update).toHaveBeenCalledWith({
      where: { id: fakeUser.id },
      data: { tokenVersion: { increment: 1 } },
    });

    // 로그아웃으로 DB의 tokenVersion은 1이 됐는데, 들고 있는 건 tokenVersion 0으로
    // 서명된 예전 refreshToken이므로 재발급 시도는 거부돼야 한다
    mockUser.findUnique.mockResolvedValue({ ...fakeUser, tokenVersion: 1 } as never);

    const refreshRes = await request(app)
      .post("/auth/refresh")
      .set("Cookie", [staleRefreshCookie]);
    expect(refreshRes.status).toBe(401);
  });

  it("유효한 refreshToken이면 200과 함께 새 accessToken 쿠키를 내려준다", async () => {
    mockUser.findUnique.mockResolvedValue(fakeUser as never);

    const agent = request.agent(app);
    await agent
      .post("/auth/login")
      .send({ email: fakeUser.email, password: "password1234" });

    const res = await agent.post("/auth/refresh");

    expect(res.status).toBe(200);
    const cookies = res.headers["set-cookie"] as unknown as string[];
    expect(cookies.some((c) => c.startsWith("accessToken="))).toBe(true);
  });
});

describe("GET /auth/me — 인증 미들웨어", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("쿠키가 없으면 401을 반환하고 컨트롤러를 호출하지 않는다", async () => {
    const res = await request(app).get("/auth/me");

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ success: false, message: "토큰이 없습니다." });
    expect(mockUser.findUnique).not.toHaveBeenCalled();
  });

  it("위조된 토큰이면 401을 반환한다", async () => {
    const res = await request(app)
      .get("/auth/me")
      .set("Cookie", ["accessToken=not-a-real-jwt"]);

    expect(res.status).toBe(401);
    expect(res.body.message).toBe("유효하지 않은 토큰입니다.");
  });

  it("로그인 → 발급받은 쿠키로 내 정보를 조회하는 전체 흐름이 동작한다", async () => {
    mockUser.findUnique.mockResolvedValue(fakeUser as never);

    const agent = request.agent(app);

    const loginRes = await agent
      .post("/auth/login")
      .send({ email: fakeUser.email, password: "password1234" });
    expect(loginRes.status).toBe(200);

    mockUser.findUnique.mockResolvedValue({
      id: fakeUser.id,
      email: fakeUser.email,
      name: fakeUser.name,
      createdAt: fakeUser.createdAt,
    } as never);

    vi.mocked(prisma.userConsent.findMany).mockResolvedValue([] as never);

    const meRes = await agent.get("/auth/me");
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.email).toBe(fakeUser.email);
    // 동의 기록이 없는 기존 사용자는 재동의가 필요하다
    expect(meRes.body.data.consent.required).toBe(true);
  });
});

describe("약관 재동의·내 데이터 내보내기 (D1)", () => {
  const auth = () => [
    `accessToken=${jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" })}`,
  ];
  const mockConsent = () => vi.mocked(prisma.userConsent);

  beforeEach(() => {
    vi.clearAllMocks();
    mockUser.findUnique.mockResolvedValue(fakeUser as never);
  });

  it("POST /auth/me/consents 는 현재 버전을 중복 없이 기록하고 동의 상태를 돌려준다", async () => {
    mockConsent().createMany.mockResolvedValue({ count: 2 } as never);
    mockConsent().findMany.mockResolvedValue([
      { type: "TERMS", agreedAt: new Date() },
      { type: "PRIVACY", agreedAt: new Date() },
    ] as never);

    const res = await request(app)
      .post("/auth/me/consents")
      .set("Cookie", auth())
      .send({ agreeTerms: true, agreePrivacy: true });

    expect(res.status).toBe(200);
    expect(res.body.data.required).toBe(false);
    expect(mockConsent().createMany).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true, data: expect.arrayContaining([expect.objectContaining({ userId: fakeUser.id })]) }),
    );
  });

  it("POST /auth/me/consents 는 false·누락·알 수 없는 필드면 400, 인증 없으면 401", async () => {
    const falsy = await request(app).post("/auth/me/consents").set("Cookie", auth()).send({ agreeTerms: true, agreePrivacy: false });
    const extra = await request(app)
      .post("/auth/me/consents")
      .set("Cookie", auth())
      .send({ agreeTerms: true, agreePrivacy: true, version: "1999-01-01" });
    const noAuth = await request(app).post("/auth/me/consents").send({ agreeTerms: true, agreePrivacy: true });

    expect(falsy.status).toBe(400);
    expect(extra.status).toBe(400);
    expect(noAuth.status).toBe(401);
    expect(mockConsent().createMany).not.toHaveBeenCalled();
  });

  it("GET /auth/me/export 는 본인 데이터를 첨부 파일로 내려주고 비밀번호는 담지 않는다", async () => {
    const exportRow = {
      id: fakeUser.id,
      email: fakeUser.email,
      name: fakeUser.name,
      consents: [],
      studies: [{ id: "st-1" }],
      projects: [],
      applications: [],
      jobPostings: [],
      jobFitAnalyses: [],
      resumes: [],
      resumeAnalyses: [],
      aiAnalyses: [],
      mockInterviewSessions: [],
      aiUsages: [],
    };
    // 인증 미들웨어(select: { id })와 내보내기 조회(관계 select)를 구분한다
    mockUser.findUnique.mockImplementation(((args: { select?: Record<string, unknown> }) =>
      Promise.resolve(args.select && "studies" in args.select ? exportRow : fakeUser)) as never);

    const res = await request(app).get("/auth/me/export").set("Cookie", auth()).set("Origin", "http://localhost:5173");

    expect(res.status).toBe(200);
    // 다른 Origin 의 프론트가 파일 이름을 읽을 수 있어야 한다
    expect(res.headers["access-control-expose-headers"]).toBe("Content-Disposition,X-Request-Id");
    expect(res.headers["content-disposition"]).toMatch(/^attachment; filename="careerhub-export-\d{8}\.json"$/);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body.profile).toEqual({ id: fakeUser.id, email: fakeUser.email, name: fakeUser.name });
    expect(res.body.studies).toEqual([{ id: "st-1" }]);
    expect(JSON.stringify(res.body)).not.toContain("password");
    const exportCall = mockUser.findUnique.mock.calls.find(([args]) => "studies" in ((args as { select: object }).select ?? {}));
    expect(exportCall?.[0]).toMatchObject({ where: { id: fakeUser.id } });
  });

  it("GET /auth/me/export 는 인증이 없으면 401", async () => {
    const res = await request(app).get("/auth/me/export");
    expect(res.status).toBe(401);
  });
});

describe("PATCH /auth/me — 리마인더 수신 설정", () => {
  const auth = () => [
    `accessToken=${jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" })}`,
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    mockUser.findUnique.mockResolvedValue(fakeUser as never);
  });

  it("reminderEnabled 만 보내면 그 값만 저장한다 (기본 꺼짐, opt-in)", async () => {
    mockUser.update.mockResolvedValue({ ...fakeUser, reminderEnabled: true } as never);

    const res = await request(app).patch("/auth/me").set("Cookie", auth()).send({ reminderEnabled: true });

    expect(res.status).toBe(200);
    expect(mockUser.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { reminderEnabled: true } }),
    );
  });

  it("boolean 이 아니면 400 이고 저장하지 않는다", async () => {
    const res = await request(app).patch("/auth/me").set("Cookie", auth()).send({ reminderEnabled: "yes" });

    expect(res.status).toBe(400);
    expect(mockUser.update).not.toHaveBeenCalled();
  });
});

describe("AI 결과 편집·삭제 라우트 (B4)", () => {
  const auth = () => [
    `accessToken=${jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" })}`,
  ];
  const mockAi = () => vi.mocked(prisma.aiAnalysis);
  const mockRevision = () => vi.mocked(prisma.aiAnalysisRevision);

  beforeEach(() => {
    vi.clearAllMocks();
    mockUser.findUnique.mockResolvedValue(fakeUser as never);
    vi.mocked(prisma.$transaction).mockImplementation(((fn: (tx: typeof prisma) => unknown) =>
      fn(prisma)) as never);
  });

  it("PATCH /ai/analyses/:id 는 편집본을 저장하고 이력을 남긴다", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ id: "an-1" }] as never);
    mockRevision().findFirst.mockResolvedValue(null);
    mockRevision().findMany.mockResolvedValue([]);
    mockAi().update.mockResolvedValue({ id: "an-1", content: "원본", editedContent: "고친 글" } as never);

    const res = await request(app)
      .patch("/ai/analyses/an-1")
      .set("Cookie", auth())
      .send({ editedContent: "고친 글" });

    expect(res.status).toBe(200);
    expect(res.body.data.editedContent).toBe("고친 글");
    expect(mockAi().update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "an-1" } }));
    expect(mockRevision().create).toHaveBeenCalledWith({
      data: expect.objectContaining({ analysisId: "an-1", content: "고친 글" }),
    });
  });

  it("GET /ai/analyses/:id/revisions 는 편집 이력을 { data, nextCursor } 로 돌려주고, 남의 결과는 404, 잘못된 limit 은 400", async () => {
    mockAi().findFirst.mockResolvedValueOnce({ id: "an-1" } as never);
    mockRevision().findMany.mockResolvedValue([
      { id: "r-1", content: "고친 글", createdAt: new Date("2026-12-21T01:00:00Z") },
    ] as never);

    const ok = await request(app).get("/ai/analyses/an-1/revisions?limit=20").set("Cookie", auth());
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({
      success: true,
      data: [{ id: "r-1", content: "고친 글", createdAt: "2026-12-21T01:00:00.000Z" }],
      nextCursor: null,
    });
    expect(mockAi().findFirst).toHaveBeenCalledWith({ where: { id: "an-1", userId: fakeUser.id }, select: { id: true } });

    mockAi().findFirst.mockResolvedValueOnce(null);
    const missing = await request(app).get("/ai/analyses/other/revisions").set("Cookie", auth());
    expect(missing.status).toBe(404);

    const bad = await request(app).get("/ai/analyses/an-1/revisions?limit=0").set("Cookie", auth());
    expect(bad.status).toBe(400);

    const noAuth = await request(app).get("/ai/analyses/an-1/revisions");
    expect(noAuth.status).toBe(401);
  });

  it.each([
    ["빈 문자열", { editedContent: "   " }],
    ["허용되지 않은 필드(content 변경 시도)", { editedContent: "고침", content: "원본 바꾸기" }],
    ["문자열도 null 도 아님", { editedContent: 123 }],
  ])("PATCH 는 %s 이면 400 이고 저장하지 않는다", async (_name, body) => {
    const res = await request(app).patch("/ai/analyses/an-1").set("Cookie", auth()).send(body);

    expect(res.status).toBe(400);
    expect(mockAi().update).not.toHaveBeenCalled();
  });

  it("PATCH 로 남의(없는) 결과를 고치면 404", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([] as never);

    const res = await request(app)
      .patch("/ai/analyses/other")
      .set("Cookie", auth())
      .send({ editedContent: "고침" });

    expect(res.status).toBe(404);
    expect(mockAi().update).not.toHaveBeenCalled();
  });

  it("DELETE /ai/analyses/:id 는 본인 결과를 지우고, 없으면 404", async () => {
    mockAi().findFirst.mockResolvedValueOnce({ id: "an-1", userId: fakeUser.id } as never);
    mockAi().delete.mockResolvedValue({ id: "an-1" } as never);

    const ok = await request(app).delete("/ai/analyses/an-1").set("Cookie", auth());
    expect(ok.status).toBe(200);
    expect(mockAi().delete).toHaveBeenCalledWith({ where: { id: "an-1" } });

    mockAi().findFirst.mockResolvedValueOnce(null);
    const missing = await request(app).delete("/ai/analyses/other").set("Cookie", auth());
    expect(missing.status).toBe(404);
  });

  it("편집·삭제는 인증이 없으면 401", async () => {
    const patch = await request(app).patch("/ai/analyses/an-1").send({ editedContent: "x" });
    const del = await request(app).delete("/ai/analyses/an-1");
    expect(patch.status).toBe(401);
    expect(del.status).toBe(401);
  });
});

describe("PATCH /auth/me/password — 비밀번호 변경", () => {
  const auth = () => [
    `accessToken=${jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" })}`,
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("인증 쿠키가 없으면 401", async () => {
    const res = await request(app)
      .patch("/auth/me/password")
      .send({ currentPassword: "password1234", newPassword: "newpassword1234" });

    expect(res.status).toBe(401);
    expect(mockUser.findUnique).not.toHaveBeenCalled();
  });

  it.each([
    ["새 비밀번호 8자 미만", { currentPassword: "password1234", newPassword: "short" }],
    ["현재와 같은 새 비밀번호", { currentPassword: "password1234", newPassword: "password1234" }],
    ["스키마에 없는 필드", { currentPassword: "password1234", newPassword: "newpassword1234", userId: "other" }],
  ])("%s 이면 400 이고 사용자를 조회하지 않는다", async (_name, body) => {
    const res = await request(app).patch("/auth/me/password").set("Cookie", auth()).send(body);

    expect(res.status).toBe(400);
    // 인증 확인 조회 1회만 있어야 한다 (비밀번호 검증 조회·서비스 호출 없음)
    expect(mockUser.findUnique).toHaveBeenCalledTimes(1);
  });

  it("현재 비밀번호가 틀리면 400 (401 이 아니므로 프론트가 토큰 재발급을 시도하지 않음)", async () => {
    mockUser.findUnique.mockResolvedValue(fakeUser as never);

    const res = await request(app)
      .patch("/auth/me/password")
      .set("Cookie", auth())
      .send({ currentPassword: "wrongpassword", newPassword: "newpassword1234" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ success: false, message: "비밀번호가 올바르지 않습니다." });
    expect(mockUser.update).not.toHaveBeenCalled();
  });

  it("변경 후 이전 리프레시 토큰으로는 재발급할 수 없고, 새로 받은 토큰으로는 재발급된다", async () => {
    mockUser.findUnique.mockResolvedValue(fakeUser as never);
    const loginRes = await request(app)
      .post("/auth/login")
      .send({ email: fakeUser.email, password: "password1234" });
    const staleRefresh = (loginRes.headers["set-cookie"] as unknown as string[]).find((c) =>
      c.startsWith("refreshToken="),
    )!;

    mockUser.update.mockResolvedValue({ id: fakeUser.id, tokenVersion: 1 } as never);
    const changeRes = await request(app)
      .patch("/auth/me/password")
      .set("Cookie", auth())
      .send({ currentPassword: "password1234", newPassword: "newpassword1234" });

    expect(changeRes.status).toBe(200);
    const newCookies = changeRes.headers["set-cookie"] as unknown as string[];
    expect(newCookies.some((c) => c.startsWith("accessToken="))).toBe(true);
    const newRefresh = newCookies.find((c) => c.startsWith("refreshToken="))!;

    // DB 의 tokenVersion 은 1
    mockUser.findUnique.mockResolvedValue({ ...fakeUser, tokenVersion: 1 } as never);
    const [stale, fresh] = await Promise.all([
      request(app).post("/auth/refresh").set("Cookie", [staleRefresh]),
      request(app).post("/auth/refresh").set("Cookie", [newRefresh]),
    ]);
    expect(stale.status).toBe(401);
    expect(fresh.status).toBe(200);
  });
});

describe("DELETE /auth/me — 회원 탈퇴", () => {
  const auth = () => [
    `accessToken=${jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" })}`,
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.$transaction).mockImplementation(((fn: (tx: typeof prisma) => unknown) =>
      fn(prisma)) as never);
  });

  it("인증 쿠키가 없으면 401", async () => {
    const res = await request(app).delete("/auth/me").send({ password: "password1234" });

    expect(res.status).toBe(401);
    expect(mockUser.findUnique).not.toHaveBeenCalled();
  });

  it.each([
    ["비밀번호 없음", {}],
    ["스키마에 없는 필드", { password: "password1234", userId: "other" }],
  ])("%s 이면 400 이고 사용자를 조회하지 않는다", async (_name, body) => {
    const res = await request(app).delete("/auth/me").set("Cookie", auth()).send(body);

    expect(res.status).toBe(400);
    // 인증 확인 조회 1회만 있어야 한다 (비밀번호 검증 조회·서비스 호출 없음)
    expect(mockUser.findUnique).toHaveBeenCalledTimes(1);
  });

  it("비밀번호가 틀리면 400 이고 아무것도 지우지 않는다", async () => {
    mockUser.findUnique.mockResolvedValue(fakeUser as never);

    const res = await request(app).delete("/auth/me").set("Cookie", auth()).send({ password: "wrongpassword" });

    expect(res.status).toBe(400);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(mockUser.delete).not.toHaveBeenCalled();
  });

  it("비밀번호가 맞으면 30일 유예로 바꾸고 삭제 예정 시각을 돌려주며 토큰 쿠키를 비운다", async () => {
    mockUser.findUnique.mockResolvedValue(fakeUser as never);
    mockUser.updateMany.mockResolvedValue({ count: 1 } as never);

    const res = await request(app).delete("/auth/me").set("Cookie", auth()).send({ password: "password1234" });

    expect(res.status).toBe(200);
    expect(mockUser.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: fakeUser.id, deletedAt: null } }),
    );
    expect(mockUser.delete).not.toHaveBeenCalled();
    expect(Date.parse(res.body.data.deletionScheduledAt)).toBeGreaterThan(Date.now() + 29 * 24 * 60 * 60 * 1000);
    const cookies = res.headers["set-cookie"] as unknown as string[];
    expect(cookies.find((c) => c.startsWith("accessToken="))).toMatch(/^accessToken=;/);
    expect(cookies.find((c) => c.startsWith("refreshToken="))).toMatch(/^refreshToken=;/);
  });
});

describe("PATCH /auth/me — 프로필 수정", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const token = () => jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" });
  const patchMe = (body: unknown) =>
    request(app).patch("/auth/me").set("Cookie", [`accessToken=${token()}`]).send(body as object);

  it("인증 쿠키가 없으면 401 이고 DB 를 건드리지 않는다", async () => {
    const res = await request(app).patch("/auth/me").send({ nickname: "새닉네임" });

    expect(res.status).toBe(401);
    expect(mockUser.update).not.toHaveBeenCalled();
  });

  it("정제된 값으로 수정하고 수정된 내 정보를 반환한다", async () => {
    mockUser.update.mockResolvedValue({
      id: fakeUser.id,
      email: fakeUser.email,
      name: fakeUser.name,
      nickname: "새닉네임",
      jobTitle: null,
      experienceLevel: "JUNIOR_DEVELOPER",
      yearsOfExperience: 2,
      interestedStack: ["React", "Node.js"],
      createdAt: fakeUser.createdAt,
    } as never);

    const res = await patchMe({
      nickname: "  새닉네임 ",
      jobTitle: "   ",
      experienceLevel: "JUNIOR_DEVELOPER",
      yearsOfExperience: 2,
      interestedStack: [" React", "react", "Node.js"],
    });

    expect(res.status).toBe(200);
    expect(res.body.data.nickname).toBe("새닉네임");
    expect(mockUser.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: fakeUser.id },
        data: {
          nickname: "새닉네임",
          jobTitle: null,
          experienceLevel: "JUNIOR_DEVELOPER",
          yearsOfExperience: 2,
          interestedStack: ["React", "Node.js"],
        },
      }),
    );
  });

  it.each([
    ["이메일", { email: "other@example.com" }],
    ["비밀번호", { password: "newpassword123" }],
    ["전화번호", { phone: "01012345678" }],
  ])("%s 처럼 수정할 수 없는 필드가 있으면 400 이다", async (_label, body) => {
    const res = await patchMe({ nickname: "새닉네임", ...body });

    expect(res.status).toBe(400);
    expect(mockUser.update).not.toHaveBeenCalled();
  });

  it.each([
    ["빈 body", {}],
    ["빈 이름", { name: "  " }],
    ["알 수 없는 경력 단계", { experienceLevel: "CEO" }],
    ["음수 경력 연수", { yearsOfExperience: -1 }],
    ["소수 경력 연수", { yearsOfExperience: 1.5 }],
    ["관심 스택 21개", { interestedStack: Array.from({ length: 21 }, (_, i) => `stack${i}`) }],
    ["31자 기술 스택", { interestedStack: ["a".repeat(31)] }],
  ])("%s 이면 400 이다", async (_label, body) => {
    const res = await patchMe(body);

    expect(res.status).toBe(400);
    expect(mockUser.update).not.toHaveBeenCalled();
  });
});

describe("POST /studies — 인증 + 검증 미들웨어가 실제로 체인되는지", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const validToken = () =>
    jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" });

  it("인증 쿠키가 없으면 401이고 검증/컨트롤러 단계까지 가지 않는다", async () => {
    const res = await request(app).post("/studies").send({
      title: "제목",
      content: "내용",
      category: "프론트엔드",
      studyTime: 60,
      studyDate: "2026-08-01",
    });

    expect(res.status).toBe(401);
    expect(mockStudy.create).not.toHaveBeenCalled();
  });

  it("인증은 됐지만 studyTime이 빠지면 400을 반환한다", async () => {
    const res = await request(app)
      .post("/studies")
      .set("Cookie", [`accessToken=${validToken()}`])
      .send({ title: "제목", content: "내용", category: "프론트엔드", studyDate: "2026-08-01" });

    expect(res.status).toBe(400);
    expect(mockStudy.create).not.toHaveBeenCalled();
  });

  it("인증 + 유효한 body면 201로 생성된 학습 기록을 반환한다", async () => {
    mockStudy.create.mockResolvedValue({
      id: "study-1",
      userId: fakeUser.id,
      title: "제목",
      content: "내용",
      category: "프론트엔드",
      studyTime: 60,
      studyDate: new Date("2026-08-01"),
    } as never);

    const res = await request(app)
      .post("/studies")
      .set("Cookie", [`accessToken=${validToken()}`])
      .send({
        title: "제목",
        content: "내용",
        category: "프론트엔드",
        studyTime: 60,
        studyDate: "2026-08-01",
      });

    expect(res.status).toBe(201);
    expect(mockStudy.create).toHaveBeenCalledTimes(1);
  });

  it("스키마에 없는 필드(userId)를 섞어 보내도 검증된 값만 서비스로 전달되어 DB에 들어가지 않는다", async () => {
    mockStudy.create.mockResolvedValue({ id: "study-1" } as never);

    const res = await request(app)
      .post("/studies")
      .set("Cookie", [`accessToken=${validToken()}`])
      .send({
        title: "제목",
        content: "내용",
        category: "프론트엔드",
        studyTime: 60,
        studyDate: "2026-08-01",
        userId: "other-user",
      });

    expect(res.status).toBe(201);
    // userId 는 토큰의 사용자여야 하고, body 의 값이 쓰이면 안 됨
    expect(mockStudy.create.mock.calls[0]?.[0].data.userId).toBe(fakeUser.id);
  });
});

describe("PATCH /studies/:id — 수정 API 입력 검증", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const validToken = () =>
    jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" });

  it("스키마에 없는 필드(userId)가 있으면 400을 반환하고 조회·수정까지 가지 않는다", async () => {
    const res = await request(app)
      .patch("/studies/study-1")
      .set("Cookie", [`accessToken=${validToken()}`])
      .send({ title: "수정", userId: "other-user" });

    expect(res.status).toBe(400);
    expect(mockStudy.findFirst).not.toHaveBeenCalled();
    expect(mockStudy.update).not.toHaveBeenCalled();
  });

  it("필드 타입이 잘못되면(studyTime 문자열) 400을 반환한다", async () => {
    const res = await request(app)
      .patch("/studies/study-1")
      .set("Cookie", [`accessToken=${validToken()}`])
      .send({ studyTime: "많이" });

    expect(res.status).toBe(400);
    expect(mockStudy.update).not.toHaveBeenCalled();
  });

  it("유효한 부분 수정이면 200을 반환하고 허용 필드만 update에 전달한다", async () => {
    mockStudy.findFirst.mockResolvedValue({ id: "study-1", userId: fakeUser.id } as never);
    mockStudy.update.mockResolvedValue({ id: "study-1", title: "수정" } as never);

    const res = await request(app)
      .patch("/studies/study-1")
      .set("Cookie", [`accessToken=${validToken()}`])
      .send({ title: "수정" });

    expect(res.status).toBe(200);
    expect(mockStudy.update).toHaveBeenCalledWith({
      where: { id: "study-1" },
      data: { title: "수정" },
    });
  });
});

describe("POST /ai/cover-letter — AI 라우트도 다른 라우트와 동일하게 검증되는지", () => {
  const validToken = () =>
    jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" });

  it("인증 없이는 401이다", async () => {
    const res = await request(app).post("/ai/cover-letter").send({});
    expect(res.status).toBe(401);
  });

  it("인증은 됐지만 applicationId가 없으면 400을 반환하고 Groq를 호출하지 않는다", async () => {
    const res = await request(app)
      .post("/ai/cover-letter")
      .set("Cookie", [`accessToken=${validToken()}`])
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });
});

describe("GET /ai/usage — 오늘의 기능별 사용량", () => {
  const mockAiUsage = vi.mocked(prisma.aiUsage);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("인증 없이는 401이다", async () => {
    const res = await request(app).get("/ai/usage");
    expect(res.status).toBe(401);
    expect(mockAiUsage.groupBy).not.toHaveBeenCalled();
  });

  it("기능별 사용 횟수와 남은 횟수, 한도, 초기화 시각을 돌려준다", async () => {
    mockUser.findUnique.mockResolvedValue(fakeUser as never);
    mockAiUsage.groupBy.mockResolvedValue([{ feature: "JOB_FIT", _count: { _all: 2 } }] as never);

    const res = await request(app)
      .get("/ai/usage")
      .set("Cookie", [`accessToken=${jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" })}`]);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.limit).toBe(10);
    expect(typeof res.body.data.resetsAt).toBe("string");
    expect(res.body.data.features).toContainEqual({ feature: "JOB_FIT", used: 2, remaining: 8 });
    expect(res.body.data.features).toContainEqual({ feature: "COVER_LETTER", used: 0, remaining: 10 });
    expect(mockAiUsage.groupBy).toHaveBeenCalledWith(expect.objectContaining({ by: ["feature"] }));
  });
});

describe("GET /calendar — 인증 + 쿼리 검증 + 일정 조회", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const authCookie = () => [
    `accessToken=${jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" })}`,
  ];
  const NOVEMBER = { from: "2026-10-31T15:00:00.000Z", to: "2026-11-30T15:00:00.000Z" };

  it("인증 쿠키가 없으면 401이고 DB 조회까지 가지 않는다", async () => {
    const res = await request(app).get("/calendar").query(NOVEMBER);

    expect(res.status).toBe(401);
    expect(mockStudy.findMany).not.toHaveBeenCalled();
  });

  it.each([
    ["기간 누락", {}],
    ["날짜 형식 오류", { from: "abc", to: "2026-11-30" }],
    ["to 가 from 보다 앞섬", { from: "2026-11-30", to: "2026-11-01" }],
    ["400일 초과", { from: "2025-01-01", to: "2026-03-01" }],
  ])("%s 이면 400이고 DB 조회까지 가지 않는다", async (_name, query) => {
    const res = await request(app).get("/calendar").set("Cookie", authCookie()).query(query);

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(mockStudy.findMany).not.toHaveBeenCalled();
    expect(mockApplication.findMany).not.toHaveBeenCalled();
  });

  it("인증 + 올바른 기간이면 로그인한 사용자의 일정을 날짜순으로 반환한다", async () => {
    mockStudy.findMany.mockResolvedValue([
      {
        id: "study-1",
        title: "React Query 정리",
        category: "Frontend",
        studyTime: 90,
        studyDate: new Date("2026-11-10T00:00:00.000Z"),
      },
    ] as never);
    mockApplication.findMany.mockResolvedValue([
      {
        id: "app-1",
        companyName: "카카오",
        position: "프론트엔드 개발자",
        status: "INTERVIEW",
        appliedAt: new Date("2026-11-03T00:00:00.000Z"),
        deadlineAt: null,
      },
    ] as never);
    vi.mocked(prisma.interview.findMany).mockResolvedValue([
      {
        id: "interview-1",
        round: 1,
        type: "ONLINE",
        scheduledAt: new Date("2026-11-21T05:00:00.000Z"),
        location: null,
        application: { id: "app-1", companyName: "카카오", position: "프론트엔드 개발자", status: "INTERVIEW" },
      },
    ] as never);
    mockJobPosting.findMany.mockResolvedValue([] as never);

    const res = await request(app).get("/calendar").set("Cookie", authCookie()).query(NOVEMBER);

    expect(res.status).toBe(200);
    expect(res.body.data.map((e: { type: string; date: string }) => [e.type, e.date])).toEqual([
      ["APPLIED", "2026-11-03T00:00:00.000Z"],
      ["STUDY", "2026-11-10T00:00:00.000Z"],
      ["INTERVIEW", "2026-11-21T05:00:00.000Z"],
    ]);
    expect(mockStudy.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ userId: fakeUser.id }) }),
    );
  });
});

describe("날짜 입력 검증 — 지원 내역 마감일, 학습 날짜", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.$transaction).mockImplementation(((fn: (tx: typeof prisma) => unknown) =>
      fn(prisma)) as never);
  });

  const authCookie = () => [
    `accessToken=${jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" })}`,
  ];
  const fakeApplication = {
    id: "app-1",
    userId: fakeUser.id,
    companyName: "카카오",
    position: "프론트엔드 개발자",
    status: "APPLIED",
    appliedAt: new Date("2026-11-03T00:00:00.000Z"),
    deadlineAt: new Date("2026-11-07T00:00:00.000Z"),
    memo: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  it("지원 내역 생성 시 마감일이 날짜가 아니면 400이고 저장하지 않는다", async () => {
    const res = await request(app)
      .post("/applications")
      .set("Cookie", authCookie())
      .send({ companyName: "카카오", position: "FE", status: "APPLIED", deadlineAt: "다음주" });

    expect(res.status).toBe(400);
    expect(mockApplication.create).not.toHaveBeenCalled();
  });

  it("지원 내역 수정 시 마감일을 null 로 보내면 지운다", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ id: "app-1", status: "APPLIED" }] as never);
    mockApplication.update.mockResolvedValue({ ...fakeApplication, deadlineAt: null } as never);

    const res = await request(app)
      .patch("/applications/app-1")
      .set("Cookie", authCookie())
      .send({ deadlineAt: null });

    expect(res.status).toBe(200);
    expect(mockApplication.update).toHaveBeenCalledWith({
      where: { id: "app-1" },
      data: { deadlineAt: null },
    });
  });

  it("면접 일시(interviewAt)는 더 이상 지원 내역 필드가 아니다 (생성은 무시, 수정은 400)", async () => {
    const [create, update] = await Promise.all([
      request(app)
        .post("/applications")
        .set("Cookie", authCookie())
        .send({ companyName: "카카오", position: "FE", status: "APPLIED", interviewAt: "2026-11-21T14:00:00+09:00" }),
      request(app)
        .patch("/applications/app-1")
        .set("Cookie", authCookie())
        .send({ interviewAt: "2026-11-21T14:00:00+09:00" }),
    ]);

    // 생성 스키마는 strict 가 아니라 모르는 키를 버린다 → 저장 값에 interviewAt 이 없어야 한다
    expect(create.status).toBe(201);
    const saved = vi.mocked(mockApplication.create).mock.calls[0]?.[0] as { data: Record<string, unknown> };
    expect(saved.data).not.toHaveProperty("interviewAt");
    expect(update.status).toBe(400);
    expect(mockApplication.update).not.toHaveBeenCalled();
  });

  it("단계를 바꾸면 이전 단계와 메모로 변경 기록을 남기고, 단계 메모는 지원 내역에 저장하지 않는다", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ id: "app-1", status: "APPLIED" }] as never);
    mockApplication.update.mockResolvedValue({ ...fakeApplication, status: "DOCUMENT_PASS" } as never);

    const res = await request(app)
      .patch("/applications/app-1")
      .set("Cookie", authCookie())
      .send({ status: "DOCUMENT_PASS", statusMemo: " 서류 합격 메일 " });

    expect(res.status).toBe(200);
    expect(prisma.applicationStatusHistory.create).toHaveBeenCalledWith({
      data: { applicationId: "app-1", fromStatus: "APPLIED", toStatus: "DOCUMENT_PASS", memo: "서류 합격 메일" },
    });
    expect(mockApplication.update).toHaveBeenCalledWith({
      where: { id: "app-1" },
      data: { status: "DOCUMENT_PASS" },
    });
  });

  it("지원 내역 수정으로 지원일(appliedAt)은 바꿀 수 없다 (스키마에 없는 필드 → 400)", async () => {
    const res = await request(app)
      .patch("/applications/app-1")
      .set("Cookie", authCookie())
      .send({ appliedAt: "2026-01-01" });

    expect(res.status).toBe(400);
    expect(mockApplication.update).not.toHaveBeenCalled();
  });

  it("학습 기록 생성 시 날짜가 날짜가 아니면 500 이 아니라 400 이다", async () => {
    const res = await request(app)
      .post("/studies")
      .set("Cookie", authCookie())
      .send({ title: "제목", content: "내용", category: "FE", studyTime: 30, studyDate: "not-a-date" });

    expect(res.status).toBe(400);
    expect(mockStudy.create).not.toHaveBeenCalled();
  });
});

describe("/applications/:id/history · /interviews — 인증·검증·소유권", () => {
  const auth = () => [
    `accessToken=${jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" })}`,
  ];
  const mockInterview = vi.mocked(prisma.interview);
  const validInterview = { round: 1, type: "ONLINE", scheduledAt: "2026-12-10T14:00:00+09:00" };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("인증 쿠키가 없으면 기록·면접 API 모두 401", async () => {
    const results = await Promise.all([
      request(app).get("/applications/app-1/history"),
      request(app).get("/applications/app-1/interviews"),
      request(app).post("/applications/app-1/interviews").send(validInterview),
      request(app).patch("/applications/app-1/interviews/i-1").send({ round: 2 }),
      request(app).delete("/applications/app-1/interviews/i-1"),
    ]);

    expect(results.map((r) => r.status)).toEqual([401, 401, 401, 401, 401]);
    expect(mockApplication.findFirst).not.toHaveBeenCalled();
    expect(mockInterview.findFirst).not.toHaveBeenCalled();
  });

  it("남의 지원 내역이면 기록·면접 조회와 면접 추가가 404", async () => {
    mockApplication.findFirst.mockResolvedValue(null);

    const [history, list, create] = await Promise.all([
      request(app).get("/applications/app-1/history").set("Cookie", auth()),
      request(app).get("/applications/app-1/interviews").set("Cookie", auth()),
      request(app).post("/applications/app-1/interviews").set("Cookie", auth()).send(validInterview),
    ]);

    expect([history.status, list.status, create.status]).toEqual([404, 404, 404]);
    expect(mockApplication.findFirst).toHaveBeenCalledWith({ where: { id: "app-1", userId: fakeUser.id } });
    expect(mockInterview.create).not.toHaveBeenCalled();
  });

  it("단계 변경 기록을 오래된 순으로 반환한다", async () => {
    mockApplication.findFirst.mockResolvedValue({ id: "app-1" } as never);
    vi.mocked(prisma.applicationStatusHistory.findMany).mockResolvedValue([
      { id: "h1", fromStatus: null, toStatus: "APPLIED", memo: null, changedAt: new Date("2026-11-01T00:00:00Z") },
      { id: "h2", fromStatus: "APPLIED", toStatus: "INTERVIEW", memo: "연락 옴", changedAt: new Date("2026-11-05T00:00:00Z") },
    ] as never);

    const res = await request(app).get("/applications/app-1/history").set("Cookie", auth());

    expect(res.status).toBe(200);
    expect(res.body.data.map((h: { toStatus: string }) => h.toStatus)).toEqual(["APPLIED", "INTERVIEW"]);
  });

  it("면접 추가: 검증을 통과한 값만 저장하고 201", async () => {
    mockApplication.findFirst.mockResolvedValue({ id: "app-1" } as never);
    mockInterview.create.mockResolvedValue({ id: "i-1" } as never);

    const res = await request(app)
      .post("/applications/app-1/interviews")
      .set("Cookie", auth())
      .send({ ...validInterview, location: " 판교 ", applicationId: "other-app" });

    expect(res.status).toBe(201);
    expect(mockInterview.create).toHaveBeenCalledWith({
      data: {
        applicationId: "app-1",
        round: 1,
        type: "ONLINE",
        scheduledAt: new Date("2026-12-10T05:00:00.000Z"),
        location: "판교",
        memo: null,
      },
    });
  });

  it.each([
    ["차수 누락", { type: "ONLINE", scheduledAt: "2026-12-10T14:00:00+09:00" }],
    ["알 수 없는 유형", { ...validInterview, type: "VIDEO" }],
    ["일시가 날짜가 아님", { ...validInterview, scheduledAt: "다음주" }],
  ])("면접 추가: %s 이면 400 이고 저장하지 않는다", async (_name, body) => {
    const res = await request(app).post("/applications/app-1/interviews").set("Cookie", auth()).send(body);

    expect(res.status).toBe(400);
    expect(mockInterview.create).not.toHaveBeenCalled();
  });

  it("면접 수정: 모르는 필드가 있으면 400, 남의 면접이면 404", async () => {
    mockInterview.findFirst.mockResolvedValue(null);

    const [invalid, notOwned] = await Promise.all([
      request(app).patch("/applications/app-1/interviews/i-1").set("Cookie", auth()).send({ applicationId: "x" }),
      request(app).patch("/applications/app-1/interviews/i-1").set("Cookie", auth()).send({ round: 2 }),
    ]);

    expect(invalid.status).toBe(400);
    expect(notOwned.status).toBe(404);
    expect(mockInterview.update).not.toHaveBeenCalled();
  });

  it("면접 삭제: 내 면접이면 200", async () => {
    mockInterview.findFirst.mockResolvedValue({ id: "i-1" } as never);

    const res = await request(app).delete("/applications/app-1/interviews/i-1").set("Cookie", auth());

    expect(res.status).toBe(200);
    expect(mockInterview.findFirst).toHaveBeenCalledWith({
      where: { id: "i-1", applicationId: "app-1", application: { userId: fakeUser.id } },
    });
    expect(mockInterview.delete).toHaveBeenCalledWith({ where: { id: "i-1" } });
  });
});

describe("/resumes/:id/analyses — 인증·검증·소유권", () => {
  const auth = () => [
    `accessToken=${jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" })}`,
  ];
  const mockResume = vi.mocked(prisma.resume);
  const mockResumeAnalysis = vi.mocked(prisma.resumeAnalysis);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("인증 쿠키가 없으면 분석 실행·조회 모두 401", async () => {
    const [run, list] = await Promise.all([
      request(app).post("/resumes/r-1/analyses"),
      request(app).get("/resumes/r-1/analyses"),
    ]);

    expect([run.status, list.status]).toEqual([401, 401]);
    expect(mockResume.findFirst).not.toHaveBeenCalled();
  });

  it.each([
    ["스키마에 없는 필드", { jobPostingId: "p-1", userId: "other" }],
    ["빈 공고 ID", { jobPostingId: "  " }],
  ])("분석 실행: %s 이면 400 이고 이력서를 조회하지 않는다", async (_name, body) => {
    const res = await request(app).post("/resumes/r-1/analyses").set("Cookie", auth()).send(body);

    expect(res.status).toBe(400);
    expect(mockResume.findFirst).not.toHaveBeenCalled();
  });

  it("남의 이력서면 body 없이 보내도 404 (분석 실행·조회)", async () => {
    mockResume.findFirst.mockResolvedValue(null);

    const [run, list] = await Promise.all([
      request(app).post("/resumes/r-1/analyses").set("Cookie", auth()),
      request(app).get("/resumes/r-1/analyses").set("Cookie", auth()),
    ]);

    expect([run.status, list.status]).toEqual([404, 404]);
    expect(mockResume.findFirst).toHaveBeenCalledWith({ where: { id: "r-1", userId: fakeUser.id } });
    expect(mockResumeAnalysis.findMany).not.toHaveBeenCalled();
  });

  it("분석 기록 조회: 본인 이력서면 200", async () => {
    mockResume.findFirst.mockResolvedValue({ id: "r-1", userId: fakeUser.id } as never);
    mockResumeAnalysis.updateMany.mockResolvedValue({ count: 0 } as never);
    mockResumeAnalysis.findMany.mockResolvedValue([{ id: "a-1", status: "COMPLETED" }] as never);

    const res = await request(app).get("/resumes/r-1/analyses").set("Cookie", auth());

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([{ id: "a-1", status: "COMPLETED" }]);
  });
});

describe("PATCH /projects/:id — URL 비우기", () => {
  const auth = () => [
    `accessToken=${jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" })}`,
  ];
  const mockProject = vi.mocked(prisma.project);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("빈 문자열·null 로 보낸 URL 은 null 로 update 에 전달한다", async () => {
    mockProject.findFirst.mockResolvedValue({ id: "p-1", userId: fakeUser.id } as never);
    mockProject.update.mockResolvedValue({ id: "p-1", githubUrl: null, deployUrl: null } as never);

    const res = await request(app)
      .patch("/projects/p-1")
      .set("Cookie", auth())
      .send({ githubUrl: "", deployUrl: null });

    expect(res.status).toBe(200);
    expect(mockProject.update).toHaveBeenCalledWith({
      where: { id: "p-1" },
      data: { githubUrl: null, deployUrl: null },
    });
  });

  it("URL 형식이 아니면 400 이고 조회·수정하지 않는다", async () => {
    const res = await request(app)
      .patch("/projects/p-1")
      .set("Cookie", auth())
      .send({ githubUrl: "github.com/no-scheme" });

    expect(res.status).toBe(400);
    expect(mockProject.findFirst).not.toHaveBeenCalled();
    expect(mockProject.update).not.toHaveBeenCalled();
  });
});

describe("POST /resumes — 허용하지 않는 파일 형식", () => {
  const auth = () => [
    `accessToken=${jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" })}`,
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("PDF·DOC·DOCX 가 아니면 400 형식 오류를 반환하고 저장하지 않는다", async () => {
    const res = await request(app)
      .post("/resumes")
      .set("Cookie", auth())
      .attach("file", Buffer.from("plain text resume"), { filename: "resume.txt", contentType: "text/plain" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ success: false, message: "PDF, DOC, DOCX 파일만 업로드할 수 있습니다." });
    expect(vi.mocked(prisma.resume).create).not.toHaveBeenCalled();
  });

  it("파일 없이 보내면 기존처럼 '파일이 없습니다.' 400 을 반환한다", async () => {
    const res = await request(app).post("/resumes").set("Cookie", auth());

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ success: false, message: "파일이 없습니다." });
  });

  it("10MB 를 넘는 파일이면 500 이 아니라 400 용량 오류를 반환하고 저장하지 않는다", async () => {
    const res = await request(app)
      .post("/resumes")
      .set("Cookie", auth())
      .attach("file", Buffer.alloc(10 * 1024 * 1024 + 1), { filename: "big.pdf", contentType: "application/pdf" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ success: false, message: "이력서 파일은 10MB 이하만 업로드할 수 있습니다." });
    expect(vi.mocked(prisma.resume).create).not.toHaveBeenCalled();
  });
});

describe("요청 id·오류 추적 연결 지점 (C5)", () => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const token = () => jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" });

  beforeEach(() => {
    vi.clearAllMocks();
    setErrorReporter(null);
  });

  it("모든 응답에 X-Request-Id 를 붙이고 다른 Origin 에서도 읽을 수 있게 노출한다", async () => {
    const res = await request(app).get("/no-such-route").set("Origin", "http://localhost:5173");

    expect(res.headers["x-request-id"]).toMatch(UUID);
    expect(res.headers["access-control-expose-headers"]).toContain("X-Request-Id");
  });

  it("앞단이 넘긴 안전한 X-Request-Id 는 이어 쓰고, 허용하지 않는 값은 새로 만든다", async () => {
    const kept = await request(app).get("/no-such-route").set("X-Request-Id", "nginx-abc123");
    expect(kept.headers["x-request-id"]).toBe("nginx-abc123");

    const replaced = await request(app).get("/no-such-route").set("X-Request-Id", "a".repeat(65));
    expect(replaced.headers["x-request-id"]).toMatch(UUID);
  });

  it("예상하지 못한 오류(500)는 응답에 요청 id 를 넣고 오류 추적 reporter 에 문맥과 함께 넘긴다", async () => {
    const reporter = vi.fn();
    setErrorReporter(reporter);
    mockUser.findUnique.mockRejectedValueOnce(new Error("db down"));

    const res = await request(app)
      .post("/studies?q=private")
      .set("Cookie", [`accessToken=${token()}`])
      .send({});

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ success: false, message: "Internal Server Error", requestId: res.headers["x-request-id"] });
    expect(reporter).toHaveBeenCalledTimes(1);
    const [error, context] = reporter.mock.calls[0]!;
    expect((error as Error).message).toBe("db down");
    // 경로에는 쿼리 문자열을 넣지 않는다
    expect(context).toEqual({ source: "request", requestId: res.headers["x-request-id"], method: "POST", path: "/studies" });
  });

  it("의도된 오류 응답(AppError·검증 실패·401)은 reporter 에 넘기지 않는다", async () => {
    const reporter = vi.fn();
    setErrorReporter(reporter);
    mockUser.findUnique.mockResolvedValue(fakeUser as never);

    const unauthorized = await request(app).post("/studies").send({});
    const invalid = await request(app).post("/studies").set("Cookie", [`accessToken=${token()}`]).send({});

    expect(unauthorized.status).toBe(401);
    expect(invalid.status).toBe(400);
    expect(unauthorized.body.requestId).toBeUndefined();
    expect(reporter).not.toHaveBeenCalled();
  });
});

describe("GET /admin/stats — 관리자 전용 (D3)", () => {
  const token = () => jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" });
  const mockAiUsage = vi.mocked(prisma.aiUsage);
  const mockQueryRaw = vi.mocked(prisma.$queryRaw);

  beforeEach(() => {
    vi.clearAllMocks();
    mockUser.count.mockResolvedValue(0 as never);
    mockAiUsage.groupBy.mockResolvedValue([] as never);
    mockQueryRaw.mockResolvedValue([] as never);
  });

  it("로그인하지 않으면 401", async () => {
    const res = await request(app).get("/admin/stats");

    expect(res.status).toBe(401);
  });

  it("일반 사용자는 403 이고 집계 쿼리까지 가지 않는다", async () => {
    mockUser.findUnique.mockResolvedValue({ id: fakeUser.id, role: "USER" } as never);

    const res = await request(app).get("/admin/stats").set("Cookie", [`accessToken=${token()}`]);

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ success: false, message: "관리자만 접근할 수 있습니다." });
    expect(mockUser.count).not.toHaveBeenCalled();
    expect(mockQueryRaw).not.toHaveBeenCalled();
  });

  it("권한은 토큰이 아니라 요청마다 DB 에서 읽는다 (인증 조회에 role 포함)", async () => {
    mockUser.findUnique.mockResolvedValue({ id: fakeUser.id, role: "ADMIN" } as never);

    const res = await request(app).get("/admin/stats").set("Cookie", [`accessToken=${token()}`]);

    expect(res.status).toBe(200);
    expect(mockUser.findUnique).toHaveBeenCalledWith({
      where: { id: fakeUser.id },
      select: { id: true, role: true, deletedAt: true },
    });
  });

  it("관리자는 기간별 집계를 받는다 (days 기본 7, 30 허용)", async () => {
    mockUser.findUnique.mockResolvedValue({ id: fakeUser.id, role: "ADMIN" } as never);
    // 호출 순서: 전체(유예 제외) → 유예 중 → 기간 내 가입
    mockUser.count.mockResolvedValueOnce(10 as never).mockResolvedValueOnce(1 as never).mockResolvedValueOnce(2 as never);

    const week = await request(app).get("/admin/stats").set("Cookie", [`accessToken=${token()}`]);
    const month = await request(app).get("/admin/stats?days=30").set("Cookie", [`accessToken=${token()}`]);

    expect(week.status).toBe(200);
    expect(week.body.data.period.days).toBe(7);
    expect(week.body.data.users).toEqual({ total: 10, newInPeriod: 2, pendingDeletion: 1 });
    expect(week.body.data.daily).toHaveLength(7);
    expect(week.body.data.aiUsage.byFeature).toHaveLength(5);
    expect(month.status).toBe(200);
    expect(month.body.data.daily).toHaveLength(30);
  });

  it("days 가 7·30 이 아니거나 모르는 쿼리가 있으면 400", async () => {
    mockUser.findUnique.mockResolvedValue({ id: fakeUser.id, role: "ADMIN" } as never);

    const bad = await request(app).get("/admin/stats?days=90").set("Cookie", [`accessToken=${token()}`]);
    const extra = await request(app).get("/admin/stats?userId=abc").set("Cookie", [`accessToken=${token()}`]);

    expect(bad.status).toBe(400);
    expect(extra.status).toBe(400);
    expect(mockUser.count).not.toHaveBeenCalled();
  });
});

describe("소셜 로그인 (D2) — 가짜 제공자로 전체 흐름", () => {
  const mockAccount = vi.mocked(prisma.oAuthAccount);
  const FRONTEND = "http://localhost:5173";

  const cookiesOf = (res: request.Response) => (res.headers["set-cookie"] as unknown as string[] | undefined) ?? [];
  const cookieValue = (res: request.Response, name: string) =>
    cookiesOf(res)
      .find((c) => c.startsWith(`${name}=`))
      ?.split(";")[0];

  /** 시작 → 가짜 인증 화면 제출 → 콜백 주소(경로+쿼리)와 state 쿠키 */
  const runUntilCallback = async (fields: Record<string, string>) => {
    const startRes = await request(app).get("/auth/oauth/github");
    expect(startRes.status).toBe(302);
    const authorize = new URL(startRes.headers.location!);
    const stateCookie = cookieValue(startRes, "oauthState")!;

    const approve = await request(app)
      .get("/auth/oauth/mock/approve")
      .query({ provider: "github", state: authorize.searchParams.get("state")!, ...fields });
    expect(approve.status).toBe(302);
    const callback = new URL(approve.headers.location!);
    return { path: callback.pathname + callback.search, stateCookie };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.OAUTH_MOCK = "true";
    process.env.FRONTEND_URL = FRONTEND;
  });

  afterEach(() => {
    delete process.env.OAUTH_MOCK;
  });

  it("GET /auth/oauth/providers 는 가짜 제공자가 켜져 있으면 세 제공자를 돌려준다", async () => {
    const res = await request(app).get("/auth/oauth/providers");

    expect(res.body).toEqual({ success: true, data: { providers: ["google", "github", "kakao"], mock: true } });
  });

  it("시작은 HttpOnly state 쿠키(Path=/)를 심고 가짜 인증 화면으로 보낸다", async () => {
    const res = await request(app).get("/auth/oauth/github");

    expect(res.headers.location).toMatch(/\/auth\/oauth\/mock\/authorize\?provider=github&state=[\w-]{20,}$/);
    const cookie = cookiesOf(res).find((c) => c.startsWith("oauthState="))!;
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Path=\//);
    expect(cookie).toMatch(/SameSite=Lax/);
  });

  it("가짜 인증 화면은 쿼리 값을 HTML 이스케이프한다", async () => {
    const res = await request(app)
      .get("/auth/oauth/mock/authorize")
      .query({ provider: "kakao", state: '"><script>alert(1)</script>' });

    expect(res.status).toBe(200);
    expect(res.text).not.toContain("<script>");
    expect(res.text).toContain("&quot;&gt;&lt;script&gt;");
  });

  it("연결된 계정이면 로그인 쿠키를 발급하고 state 쿠키를 지운 뒤 프론트 /oauth/callback 으로 보낸다", async () => {
    mockAccount.findUnique.mockResolvedValue({ user: { id: fakeUser.id, tokenVersion: 0 } } as never);
    const { path, stateCookie } = await runUntilCallback({ providerAccountId: "gh-1", email: "a@example.com", emailVerified: "true" });

    const res = await request(app).get(path).set("Cookie", [stateCookie]);

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(`${FRONTEND}/oauth/callback`);
    expect(cookieValue(res, "accessToken")).toMatch(/^accessToken=ey/);
    expect(cookieValue(res, "refreshToken")).toMatch(/^refreshToken=ey/);
    expect(cookieValue(res, "oauthState")).toBe("oauthState=");
  });

  it("연결된 계정이 탈퇴 유예 중이면 로그인 쿠키 없이 복구 확인 쿠키를 심고 /account/restore 로 보낸다", async () => {
    mockAccount.findUnique.mockResolvedValue({
      user: { id: fakeUser.id, tokenVersion: 1, deletedAt: new Date() },
    } as never);
    const { path, stateCookie } = await runUntilCallback({ providerAccountId: "gh-1", email: "a@example.com", emailVerified: "true" });

    const res = await request(app).get(path).set("Cookie", [stateCookie]);

    expect(res.headers.location).toBe(`${FRONTEND}/account/restore`);
    expect(cookieValue(res, "accountRestore")).toMatch(/^accountRestore=ey/);
    expect(cookiesOf(res).find((c) => c.startsWith("accountRestore="))).toMatch(/HttpOnly/);
    expect(cookiesOf(res).some((c) => c.startsWith("accessToken="))).toBe(false);
  });

  it("같은 이메일의 계정이 탈퇴 유예 중이면 자동 연결하지 않고 pending_deletion 으로 로그인 화면에 보낸다", async () => {
    mockAccount.findUnique.mockResolvedValue(null);
    mockUser.findFirst.mockResolvedValue({ id: fakeUser.id, tokenVersion: 1, deletedAt: new Date() } as never);
    const { path, stateCookie } = await runUntilCallback({ providerAccountId: "gh-9", email: "a@example.com", emailVerified: "true" });

    const res = await request(app).get(path).set("Cookie", [stateCookie]);

    expect(res.headers.location).toBe(`${FRONTEND}/login?oauthError=pending_deletion`);
    expect(mockAccount.create).not.toHaveBeenCalled();
  });

  it("state 쿠키 없이 돌아오면 invalid_state 로 로그인 화면에 보내고 DB 를 조회하지 않는다", async () => {
    const { path } = await runUntilCallback({ providerAccountId: "gh-1", email: "a@example.com", emailVerified: "true" });

    const res = await request(app).get(path);

    expect(res.headers.location).toBe(`${FRONTEND}/login?oauthError=invalid_state`);
    expect(mockAccount.findUnique).not.toHaveBeenCalled();
    expect(cookiesOf(res).some((c) => c.startsWith("accessToken="))).toBe(false);
  });

  it("확인되지 않은 이메일은 email_unverified, 취소는 cancelled, 없는 제공자는 unavailable", async () => {
    mockAccount.findUnique.mockResolvedValue(null);
    const unverified = await runUntilCallback({ providerAccountId: "gh-2", email: "a@example.com" });
    const res1 = await request(app).get(unverified.path).set("Cookie", [unverified.stateCookie]);
    expect(res1.headers.location).toBe(`${FRONTEND}/login?oauthError=email_unverified`);
    expect(mockUser.findFirst).not.toHaveBeenCalled();

    const denied = await runUntilCallback({ deny: "1" });
    const res2 = await request(app).get(denied.path).set("Cookie", [denied.stateCookie]);
    expect(res2.headers.location).toBe(`${FRONTEND}/login?oauthError=cancelled`);

    const res3 = await request(app).get("/auth/oauth/naver/callback?code=x&state=y");
    expect(res3.headers.location).toBe(`${FRONTEND}/login?oauthError=unavailable`);
  });

  it("새 사용자는 가입 대기 쿠키 → 가입 정보 조회 → 약관 동의와 함께 가입 완료 (비밀번호 없는 계정)", async () => {
    mockAccount.findUnique.mockResolvedValue(null);
    mockUser.findFirst.mockResolvedValue(null);
    const { path, stateCookie } = await runUntilCallback({
      providerAccountId: "gh-3",
      email: "new@example.com",
      emailVerified: "true",
      name: "새사용자",
    });

    const callbackRes = await request(app).get(path).set("Cookie", [stateCookie]);
    expect(callbackRes.headers.location).toBe(`${FRONTEND}/oauth/signup`);
    const signupCookie = cookieValue(callbackRes, "oauthSignup")!;
    expect(cookiesOf(callbackRes).some((c) => c.startsWith("accessToken="))).toBe(false);

    const pending = await request(app).get("/auth/oauth/pending").set("Cookie", [signupCookie]);
    expect(pending.body.data).toEqual({ provider: "GITHUB", email: "new@example.com", name: "새사용자" });

    const noConsent = await request(app)
      .post("/auth/oauth/complete")
      .set("Cookie", [signupCookie])
      .send({ name: "새사용자", nickname: "새닉" });
    expect(noConsent.status).toBe(400);

    mockUser.create.mockResolvedValue({ id: "new-id", email: "new@example.com", name: "새사용자", tokenVersion: 0 } as never);
    const done = await request(app)
      .post("/auth/oauth/complete")
      .set("Cookie", [signupCookie])
      .send({ name: "새사용자", nickname: "새닉", agreeTerms: true, agreePrivacy: true });

    expect(done.status).toBe(201);
    expect(done.body.data.user).toEqual({ id: "new-id", email: "new@example.com", name: "새사용자" });
    expect(mockUser.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: "new@example.com",
          password: null,
          oauthAccounts: { create: { provider: "GITHUB", providerAccountId: "gh-3", email: "new@example.com" } },
        }),
      }),
    );
    expect(cookieValue(done, "accessToken")).toMatch(/^accessToken=ey/);
    expect(cookieValue(done, "oauthSignup")).toBe("oauthSignup=");
  });

  it("가입 대기 쿠키가 없으면 정보 조회 404, 가입 완료 400", async () => {
    const pending = await request(app).get("/auth/oauth/pending");
    expect(pending.status).toBe(404);

    const done = await request(app)
      .post("/auth/oauth/complete")
      .send({ name: "a", nickname: "b", agreeTerms: true, agreePrivacy: true });
    expect(done.status).toBe(400);
    expect(mockUser.create).not.toHaveBeenCalled();
  });

  it("state 쿠키 값을 액세스 토큰 자리에 넣어도 인증되지 않는다 (다른 키로 서명)", async () => {
    const startRes = await request(app).get("/auth/oauth/github");
    const stateToken = cookieValue(startRes, "oauthState")!.slice("oauthState=".length);

    const res = await request(app).get("/auth/me").set("Cookie", [`accessToken=${stateToken}`]);

    expect(res.status).toBe(401);
    expect(mockUser.findUnique).not.toHaveBeenCalled();
  });

  it("가짜 제공자가 꺼져 있으면(자격 증명도 없음) 시작·가짜 화면 모두 404", async () => {
    process.env.OAUTH_MOCK = "false";

    expect((await request(app).get("/auth/oauth/github")).status).toBe(404);
    expect((await request(app).get("/auth/oauth/mock/authorize?provider=github&state=s")).status).toBe(404);
    expect((await request(app).get("/auth/oauth/mock/approve?provider=github&state=s")).status).toBe(404);
    expect((await request(app).get("/auth/oauth/providers")).body.data).toEqual({ providers: [], mock: false });
  });
});

describe("소셜 가입 계정(비밀번호 없음)과 연결 관리 (D2)", () => {
  const auth = () => [
    `accessToken=${jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" })}`,
  ];
  const socialUser = { ...fakeUser, email: "social@example.com", password: null, role: "USER" };
  const mockAccount = vi.mocked(prisma.oAuthAccount);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.$transaction).mockImplementation(((fn: (tx: typeof prisma) => unknown) =>
      fn(prisma)) as never);
  });

  it("비밀번호 로그인은 계정 없음과 같은 401", async () => {
    mockUser.findUnique.mockResolvedValue(socialUser as never);

    const res = await request(app).post("/auth/login").send({ email: socialUser.email, password: "anything1" });

    expect(res.status).toBe(401);
    expect(res.body.message).toBe("이메일 또는 비밀번호가 올바르지 않습니다.");
  });

  it("GET /auth/me 는 hasPassword=false 를 돌려주고 비밀번호 필드는 없다", async () => {
    mockUser.findUnique.mockResolvedValue(socialUser as never);
    vi.mocked(prisma.userConsent.findMany).mockResolvedValue([] as never);

    const res = await request(app).get("/auth/me").set("Cookie", auth());

    expect(res.body.data.hasPassword).toBe(false);
    expect(res.body.data).not.toHaveProperty("password");
  });

  it("현재 비밀번호 없이 비밀번호를 설정한다", async () => {
    mockUser.findUnique.mockResolvedValue(socialUser as never);
    mockUser.update.mockResolvedValue({ id: fakeUser.id, tokenVersion: 1 } as never);

    const res = await request(app).patch("/auth/me/password").set("Cookie", auth()).send({ newPassword: "newpassword1" });

    expect(res.status).toBe(200);
    expect(mockUser.update).toHaveBeenCalled();
  });

  it("탈퇴는 가입 이메일로 확인하고, 본인 확인 값이 하나도 없으면 400", async () => {
    mockUser.findUnique.mockResolvedValue(socialUser as never);
    mockUser.updateMany.mockResolvedValue({ count: 1 } as never);

    const empty = await request(app).delete("/auth/me").set("Cookie", auth()).send({});
    expect(empty.status).toBe(400);

    const wrong = await request(app).delete("/auth/me").set("Cookie", auth()).send({ email: "other@example.com" });
    expect(wrong.status).toBe(400);
    expect(mockUser.updateMany).not.toHaveBeenCalled();

    const ok = await request(app).delete("/auth/me").set("Cookie", auth()).send({ email: "social@example.com" });
    expect(ok.status).toBe(200);
    expect(mockUser.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: fakeUser.id, deletedAt: null } }),
    );
  });

  it("GET /auth/me/oauth-accounts 는 로그인이 필요하고 연결 목록을 돌려준다", async () => {
    expect((await request(app).get("/auth/me/oauth-accounts")).status).toBe(401);

    mockUser.findUnique.mockResolvedValue(socialUser as never);
    mockAccount.findMany.mockResolvedValue([{ provider: "GITHUB", email: "social@example.com", createdAt: new Date() }] as never);
    const res = await request(app).get("/auth/me/oauth-accounts").set("Cookie", auth());

    expect(res.status).toBe(200);
    expect(res.body.data[0]).toMatchObject({ provider: "GITHUB" });
    expect(res.body.data[0]).not.toHaveProperty("providerAccountId");
  });

  it("DELETE /auth/me/oauth-accounts/:provider — 없는 제공자 404, 마지막 로그인 수단 400, 다른 수단이 있으면 해제", async () => {
    mockUser.findUnique.mockResolvedValue(socialUser as never);

    expect((await request(app).delete("/auth/me/oauth-accounts/naver").set("Cookie", auth())).status).toBe(404);

    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ hasPassword: false }] as never);
    mockAccount.findMany.mockResolvedValue([{ id: "a1", provider: "GITHUB" }] as never);
    const last = await request(app).delete("/auth/me/oauth-accounts/github").set("Cookie", auth());
    expect(last.status).toBe(400);
    expect(mockAccount.delete).not.toHaveBeenCalled();

    mockAccount.findMany.mockResolvedValue([
      { id: "a1", provider: "GITHUB" },
      { id: "a2", provider: "KAKAO" },
    ] as never);
    const ok = await request(app).delete("/auth/me/oauth-accounts/github").set("Cookie", auth());
    expect(ok.status).toBe(200);
    expect(mockAccount.delete).toHaveBeenCalledWith({ where: { id: "a1" } });
  });
});

describe("정의되지 않은 라우트 / 에러 핸들러", () => {
  it("존재하지 않는 라우트는 404를 반환한다", async () => {
    const res = await request(app).get("/no-such-route");
    expect(res.status).toBe(404);
  });
});

describe("/job-postings — 인증·검증·소유권이 라우트 체인에서 동작하는지", () => {
  const validToken = () =>
    jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" });
  const auth = () => ["accessToken=" + validToken()];
  const validBody = { companyName: "카카오", position: "프론트엔드 개발자", content: "React 경험 2년" };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.$transaction).mockImplementation(((fn: (tx: typeof prisma) => unknown) =>
      fn(prisma)) as never);
  });

  it("인증 쿠키가 없으면 목록·등록·분석 모두 401", async () => {
    const [list, create, analyze] = await Promise.all([
      request(app).get("/job-postings"),
      request(app).post("/job-postings").send(validBody),
      request(app).post("/job-postings/posting-1/fit-analyses"),
    ]);

    expect([list.status, create.status, analyze.status]).toEqual([401, 401, 401]);
    expect(mockJobPosting.create).not.toHaveBeenCalled();
  });

  it("http(s) 가 아닌 URL 이면 400 이고 저장하지 않는다", async () => {
    const res = await request(app)
      .post("/job-postings")
      .set("Cookie", auth())
      .send({ ...validBody, url: "javascript:alert(1)" });

    expect(res.status).toBe(400);
    expect(mockJobPosting.create).not.toHaveBeenCalled();
  });

  it("본문이 6000자를 넘으면 400", async () => {
    const res = await request(app)
      .post("/job-postings")
      .set("Cookie", auth())
      .send({ ...validBody, content: "가".repeat(6001) });

    expect(res.status).toBe(400);
    expect(mockJobPosting.create).not.toHaveBeenCalled();
  });

  it("유효한 요청이면 201 이고, body 의 userId 대신 토큰의 사용자로 저장한다", async () => {
    mockJobPosting.create.mockResolvedValue({ id: "posting-1" } as never);

    const res = await request(app)
      .post("/job-postings")
      .set("Cookie", auth())
      .send({ ...validBody, userId: "other-user" });

    expect(res.status).toBe(201);
    expect(mockJobPosting.create.mock.calls[0]?.[0].data.userId).toBe(fakeUser.id);
  });

  it("목록: 허용 외 정렬값이면 400, 검색어·정렬은 서비스 조회 조건으로 전달된다", async () => {
    const bad = await request(app).get("/job-postings?sort=name").set("Cookie", auth());
    expect(bad.status).toBe(400);

    mockJobPosting.findMany.mockResolvedValue([] as never);
    const ok = await request(app).get("/job-postings?q=react&sort=deadline").set("Cookie", auth());

    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ success: true, data: [] });
    expect(mockJobPosting.findMany.mock.calls[0]?.[0]?.where).toMatchObject({
      userId: fakeUser.id,
      OR: expect.arrayContaining([{ companyName: { contains: "react", mode: "insensitive" } }]),
    });
  });

  it("수정: 스키마에 없는 필드가 있으면 400 이고 조회·수정하지 않는다", async () => {
    const res = await request(app)
      .patch("/job-postings/posting-1")
      .set("Cookie", auth())
      .send({ companyName: "네이버", userId: "other-user" });

    expect(res.status).toBe(400);
    expect(mockJobPosting.findFirst).not.toHaveBeenCalled();
    expect(mockJobPosting.update).not.toHaveBeenCalled();
  });

  it("남의 공고 상세·삭제·분석 기록 조회는 404", async () => {
    mockJobPosting.findFirst.mockResolvedValue(null);

    const [detail, remove, analyses] = await Promise.all([
      request(app).get("/job-postings/posting-1").set("Cookie", auth()),
      request(app).delete("/job-postings/posting-1").set("Cookie", auth()),
      request(app).get("/job-postings/posting-1/fit-analyses").set("Cookie", auth()),
    ]);

    expect([detail.status, remove.status, analyses.status]).toEqual([404, 404, 404]);
    expect(mockJobPosting.delete).not.toHaveBeenCalled();
  });

  it("공고로 지원 내역 생성: 이미 연결된 지원 내역이 있으면 409", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ id: "posting-1" }] as never);
    mockApplication.findFirst.mockResolvedValue({ id: "app-1" } as never);

    const res = await request(app).post("/job-postings/posting-1/applications").set("Cookie", auth());

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(mockApplication.create).not.toHaveBeenCalled();
  });

  it("공고로 지원 내역 생성: 성공하면 201 과 공고가 연결된 지원 내역", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ id: "posting-1" }] as never);
    mockApplication.findFirst.mockResolvedValue(null);
    mockJobPosting.findUniqueOrThrow.mockResolvedValue({
      id: "posting-1",
      companyName: "카카오",
      position: "프론트엔드 개발자",
      deadlineAt: null,
    } as never);
    mockApplication.create.mockResolvedValue({ id: "app-1", jobPostingId: "posting-1" } as never);

    const res = await request(app).post("/job-postings/posting-1/applications").set("Cookie", auth());

    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ id: "app-1", jobPostingId: "posting-1" });
    expect(mockApplication.create.mock.calls[0]?.[0].data).toMatchObject({
      jobPostingId: "posting-1",
      userId: fakeUser.id,
    });
  });
});

describe("GET /ai/mock-interviews — 모의 면접 세션 목록 (B6)", () => {
  const auth = () => [
    `accessToken=${jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" })}`,
  ];
  const mockSession = vi.mocked(prisma.mockInterviewSession);
  const row = (id: string, createdAt: string) => ({
    id,
    status: "IN_PROGRESS",
    createdAt: new Date(createdAt),
    updatedAt: new Date(createdAt),
    applicationId: "app-1",
    application: { companyName: "회사A", position: "백엔드" },
    _count: { turns: 2 },
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockUser.findUnique.mockResolvedValue(fakeUser as never);
  });

  it("limit 이 있으면 data 와 nextCursor 를 돌려주고, 본인 세션만 조회한다", async () => {
    mockSession.findMany.mockResolvedValue([row("s-2", "2026-12-10T01:00:00Z"), row("s-1", "2026-12-09T01:00:00Z")] as never);

    const res = await request(app).get("/ai/mock-interviews?limit=1").set("Cookie", auth());

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({ id: "s-2", questionCount: 2, application: { companyName: "회사A" } });
    expect(res.body.data[0]).not.toHaveProperty("_count");
    expect(typeof res.body.nextCursor).toBe("string");
    expect(mockSession.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ userId: fakeUser.id }), take: 2 }),
    );
    // 목록 경로가 /:id 로 잘못 매칭되지 않는다
    expect(mockSession.findFirst).not.toHaveBeenCalled();
  });

  it("잘못된 cursor·limit 은 400, 인증 없으면 401", async () => {
    const badCursor = await request(app).get("/ai/mock-interviews?cursor=not-a-cursor").set("Cookie", auth());
    const badLimit = await request(app).get("/ai/mock-interviews?limit=0").set("Cookie", auth());
    const noAuth = await request(app).get("/ai/mock-interviews");

    expect(badCursor.status).toBe(400);
    expect(badLimit.status).toBe(400);
    expect(noAuth.status).toBe(401);
    expect(mockSession.findMany).not.toHaveBeenCalled();
  });
});

describe("목록 API — 페이지네이션·검색·필터 (#89)", () => {
  const auth = () => [
    `accessToken=${jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" })}`,
  ];
  const mockProject = vi.mocked(prisma.project);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET /studies?limit= 은 data 배열과 nextCursor 를 함께 반환한다", async () => {
    mockStudy.findMany.mockResolvedValue([
      { id: "s-2", studyDate: new Date("2026-12-02T00:00:00.000Z") },
      { id: "s-1", studyDate: new Date("2026-12-01T00:00:00.000Z") },
    ] as never);

    const res = await request(app).get("/studies?limit=1&q=react&from=2026-12-01").set("Cookie", auth());

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].id).toBe("s-2");
    expect(typeof res.body.nextCursor).toBe("string");
    expect(mockStudy.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 2 }));
  });

  it("GET /applications 는 limit 이 없으면 전체 목록 + nextCursor null (대시보드·AI 화면 호환)", async () => {
    mockApplication.findMany.mockResolvedValue([{ id: "a-1" }, { id: "a-2" }] as never);

    const res = await request(app).get("/applications").set("Cookie", auth());

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.nextCursor).toBeNull();
    expect(mockApplication.findMany.mock.calls[0]?.[0]).not.toHaveProperty("take");
  });

  it.each([
    ["/studies?limit=0", "limit"],
    ["/studies?limit=51", "limit"],
    ["/projects?cursor=broken", "cursor"],
    ["/applications?status=DONE", "status"],
    ["/studies?from=2026-12-02&to=2026-12-01", "to"],
  ])("%s 는 400 이고 조회하지 않는다", async (url, field) => {
    const res = await request(app).get(url).set("Cookie", auth());

    expect(res.status).toBe(400);
    expect(res.body.errors.fieldErrors).toHaveProperty(field);
    expect(mockStudy.findMany).not.toHaveBeenCalled();
    expect(mockProject.findMany).not.toHaveBeenCalled();
    expect(mockApplication.findMany).not.toHaveBeenCalled();
  });

  it("GET /projects/tech-stacks 는 /projects/:id 로 잡히지 않고 스택 목록을 반환한다", async () => {
    mockProject.findMany.mockResolvedValue([{ techStack: ["React", "Express"] }] as never);

    const res = await request(app).get("/projects/tech-stacks").set("Cookie", auth());

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(["Express", "React"]);
    expect(mockProject.findFirst).not.toHaveBeenCalled();
  });

  it("GET /applications/status-counts 는 /applications/:id 로 잡히지 않고 단계별 건수를 반환한다", async () => {
    vi.mocked(prisma.application.groupBy).mockResolvedValue([{ status: "REJECTED", _count: { _all: 2 } }] as never);

    const res = await request(app).get("/applications/status-counts").set("Cookie", auth());

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ APPLIED: 0, DOCUMENT_PASS: 0, INTERVIEW: 0, FINAL_PASS: 0, REJECTED: 2 });
    expect(mockApplication.findFirst).not.toHaveBeenCalled();
  });

  it("GET /dashboard 는 개수·주간 학습·퍼널을 함께 반환하고 목록 API 를 부르지 않는다", async () => {
    vi.mocked(prisma.study.count).mockResolvedValue(3);
    vi.mocked(prisma.project.count).mockResolvedValue(1);
    vi.mocked(prisma.study.groupBy).mockResolvedValue([
      { studyDate: new Date("2026-12-06"), _sum: { studyTime: 50 } },
    ] as never);
    vi.mocked(prisma.application.groupBy).mockResolvedValue([
      { status: "INTERVIEW", _count: { _all: 2 } },
      { status: "APPLIED", _count: { _all: 1 } },
    ] as never);

    const res = await request(app).get("/dashboard").set("Cookie", auth());

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      studies: 3,
      projects: 1,
      applications: 3,
      funnel: { applied: 3, documentPass: 2, interview: 2, finalPass: 0, rejected: 0 },
    });
    expect(res.body.data.weeklyStudy.days).toHaveLength(7);
    expect(mockStudy.findMany).not.toHaveBeenCalled();
    expect(mockApplication.findMany).not.toHaveBeenCalled();
  });

  it("목록 API 는 인증이 없으면 401", async () => {
    const res = await request(app).get("/projects/tech-stacks");
    expect(res.status).toBe(401);
  });
});

describe("탈퇴 30일 유예 — 로그인·복구 흐름", () => {
  const cookiesOf = (res: request.Response) => (res.headers["set-cookie"] as unknown as string[] | undefined) ?? [];
  const cookieValue = (res: request.Response, name: string) =>
    cookiesOf(res)
      .find((c) => c.startsWith(`${name}=`))
      ?.split(";")[0];
  const deletedAt = () => new Date(Date.now() - 24 * 60 * 60 * 1000);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.$transaction).mockImplementation(((fn: (tx: typeof prisma) => unknown) =>
      fn(prisma)) as never);
  });

  /** 유예 중인 계정으로 로그인해 복구 확인 쿠키를 받는다 */
  const loginPending = async (tokenVersion = 1) => {
    mockUser.findUnique.mockResolvedValueOnce({ ...fakeUser, tokenVersion, deletedAt: deletedAt() } as never);
    const res = await request(app).post("/auth/login").send({ email: fakeUser.email, password: "password1234" });
    return { res, restoreCookie: cookieValue(res, "accountRestore")! };
  };

  it("유예 중인 계정의 로그인은 로그인 쿠키 대신 복구 확인 쿠키를 주고 restoreRequired 를 돌려준다", async () => {
    const { res, restoreCookie } = await loginPending();

    expect(res.status).toBe(200);
    expect(res.body.data.restoreRequired).toBe(true);
    expect(res.body.data.user).toBeUndefined();
    expect(restoreCookie).toMatch(/^accountRestore=ey/);
    expect(cookiesOf(res).find((c) => c.startsWith("accountRestore="))).toMatch(/HttpOnly/);
    // 로그인 쿠키는 발급하지 않고 비운다
    expect(cookieValue(res, "accessToken")).toBe("accessToken=");
  });

  it("복구 확인 토큰은 액세스 토큰 자리에 넣어도 인증되지 않는다 (별도 파생 키)", async () => {
    const { restoreCookie } = await loginPending();
    const token = restoreCookie.slice("accountRestore=".length);

    const res = await request(app).get("/auth/me").set("Cookie", [`accessToken=${token}`]);

    expect(res.status).toBe(401);
  });

  it("GET /auth/restore 는 이메일과 삭제 예정 시각을, 쿠키가 없으면 404 를 돌려준다", async () => {
    const { restoreCookie } = await loginPending(1);
    const when = deletedAt();
    mockUser.findUnique.mockResolvedValueOnce({ email: fakeUser.email, deletedAt: when, tokenVersion: 1 } as never);

    const res = await request(app).get("/auth/restore").set("Cookie", [restoreCookie]);
    const none = await request(app).get("/auth/restore");

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      email: fakeUser.email,
      deletionScheduledAt: new Date(when.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    });
    expect(none.status).toBe(404);
  });

  it("POST /auth/restore 는 복구 후 로그인 쿠키를 발급하고 복구 확인 쿠키를 지운다", async () => {
    const { restoreCookie } = await loginPending(1);
    vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([{ deletedAt: deletedAt(), tokenVersion: 1 }] as never);
    mockUser.update.mockResolvedValueOnce({ id: fakeUser.id, email: fakeUser.email, name: fakeUser.name, tokenVersion: 2 } as never);

    const res = await request(app).post("/auth/restore").set("Cookie", [restoreCookie]);

    expect(res.status).toBe(200);
    expect(res.body.data.user).toEqual({ id: fakeUser.id, email: fakeUser.email, name: fakeUser.name });
    expect(cookieValue(res, "accessToken")).toMatch(/^accessToken=ey/);
    expect(cookieValue(res, "refreshToken")).toMatch(/^refreshToken=ey/);
    expect(cookieValue(res, "accountRestore")).toBe("accountRestore=");
    expect(mockUser.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { deletedAt: null, tokenVersion: { increment: 1 } } }),
    );
  });

  it("POST /auth/restore 는 쿠키가 없으면 400 이고 아무것도 바꾸지 않는다", async () => {
    const res = await request(app).post("/auth/restore");

    expect(res.status).toBe(400);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(cookiesOf(res).some((c) => c.startsWith("accessToken="))).toBe(false);
  });

  it("DELETE /auth/restore 는 복구 확인 쿠키만 지운다", async () => {
    const res = await request(app).delete("/auth/restore");

    expect(res.status).toBe(200);
    expect(cookieValue(res, "accountRestore")).toBe("accountRestore=");
    expect(mockUser.update).not.toHaveBeenCalled();
  });

  it("같은 이메일의 계정이 유예 중이면 가입은 409 + 복구 안내", async () => {
    mockUser.findUnique.mockResolvedValueOnce({ ...fakeUser, deletedAt: deletedAt() } as never);

    const res = await request(app).post("/auth/register").send({
      email: fakeUser.email,
      password: "password1234",
      name: "테스터",
      nickname: "닉네임",
      agreeTerms: true,
      agreePrivacy: true,
    });

    expect(res.status).toBe(409);
    expect(res.body.message).toContain("복구");
    expect(mockUser.create).not.toHaveBeenCalled();
  });
});

describe("탈퇴한 사용자의 남은 토큰 (인증 미들웨어)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const token = () => jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" });

  it("토큰은 유효하지만 사용자가 없으면 401 이고 생성 요청은 서비스까지 가지 않는다", async () => {
    mockUser.findUnique.mockResolvedValueOnce(null as never);

    const res = await request(app)
      .post("/studies")
      .set("Cookie", [`accessToken=${token()}`])
      .send({});

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(mockStudy.create).not.toHaveBeenCalled();
  });

  it("탈퇴 유예 중인 사용자의 남은 액세스 토큰은 401 이고 서비스까지 가지 않는다", async () => {
    mockUser.findUnique.mockResolvedValueOnce({ id: fakeUser.id, role: "USER", deletedAt: new Date() } as never);

    const res = await request(app)
      .post("/studies")
      .set("Cookie", [`accessToken=${token()}`])
      .send({});

    expect(res.status).toBe(401);
    expect(mockStudy.create).not.toHaveBeenCalled();
  });

  it("사용자 조회 중 DB 오류가 나면 401 이 아니라 500 을 반환한다", async () => {
    mockUser.findUnique.mockRejectedValueOnce(new Error("db down"));

    const res = await request(app)
      .post("/studies")
      .set("Cookie", [`accessToken=${token()}`])
      .send({});

    expect(res.status).toBe(500);
    expect(mockStudy.create).not.toHaveBeenCalled();
  });
});

describe("GET /public-job-postings — 비로그인 공개 조회 (Phase 4)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("로그인 없이 목록을 조회하고 nextCursor 를 돌려준다", async () => {
    vi.mocked(prisma.publicJobPosting.findMany).mockResolvedValue([] as never);

    const res = await request(app).get("/public-job-postings?limit=5");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: [], nextCursor: null });
    expect(vi.mocked(prisma.publicJobPosting.findMany).mock.calls[0]?.[0]).toMatchObject({ take: 6 });
  });

  it("limit 이 최댓값(50)을 넘으면 400 과 오류 목록을 돌려준다", async () => {
    const res = await request(app).get("/public-job-postings?limit=51");

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errors).toBeDefined();
    expect(prisma.publicJobPosting.findMany).not.toHaveBeenCalled();
  });

  it("공개되지 않았거나 없는 공고 상세는 404 를 돌려준다", async () => {
    vi.mocked(prisma.publicJobPosting.findFirst).mockResolvedValue(null as never);

    const res = await request(app).get("/public-job-postings/missing-id");

    expect(res.status).toBe(404);
    expect(vi.mocked(prisma.publicJobPosting.findFirst).mock.calls[0]?.[0]).toMatchObject({
      where: { id: "missing-id", isPublished: true },
    });
  });
});

describe("GitHub 저장소 가져오기 (P5-1)", () => {
  const auth = () => [
    `accessToken=${jwt.sign({ userId: fakeUser.id }, process.env.JWT_SECRET!, { expiresIn: "1h" })}`,
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    mockUser.findUnique.mockResolvedValue(fakeUser as never);
  });

  it("인증 없이 부르면 401", async () => {
    expect((await request(app).get("/github/repos")).status).toBe(401);
    expect((await request(app).post("/github/repos/1296269/import")).status).toBe(401);
  });

  it("GET /github/repos 는 GitHub 계정이 연결되지 않았으면 connected: false 를 돌려준다", async () => {
    vi.mocked(prisma.oAuthAccount.findFirst).mockResolvedValue(null);

    const res = await request(app).get("/github/repos").set("Cookie", auth());

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ connected: false, login: null, repos: [] });
    expect(vi.mocked(prisma.oAuthAccount.findFirst).mock.calls[0]?.[0]).toMatchObject({
      where: { userId: fakeUser.id, provider: "GITHUB" },
    });
  });

  it("POST /github/repos/:repoId/import 는 숫자가 아닌 저장소 ID 를 400 으로 막는다 (DB·GitHub 조회 없음)", async () => {
    for (const bad of ["abc", "0", "12a", "-1", "1".repeat(21)]) {
      const res = await request(app).post(`/github/repos/${bad}/import`).set("Cookie", auth());
      expect(res.status).toBe(400);
    }
    expect(prisma.oAuthAccount.findFirst).not.toHaveBeenCalled();
  });

  it("POST /github/repos/:repoId/import 는 GitHub 계정이 연결되지 않았으면 403", async () => {
    vi.mocked(prisma.oAuthAccount.findFirst).mockResolvedValue(null);

    const res = await request(app).post("/github/repos/1296269/import").set("Cookie", auth());

    expect(res.status).toBe(403);
    expect(res.body.message).toContain("GitHub 계정을 먼저 연결");
  });
});
