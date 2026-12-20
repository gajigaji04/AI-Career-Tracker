import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import jwt from "jsonwebtoken";
import { Prisma } from "@prisma/client";

vi.mock("../prisma/prisma", () => ({
  prisma: {
    user: { findFirst: vi.fn(), create: vi.fn() },
    oAuthAccount: { findUnique: vi.fn(), create: vi.fn() },
  },
}));

import { prisma } from "../prisma/prisma";
import {
  completeSignup,
  createAuthorization,
  handleCallback,
  readPendingSignup,
  resolveProfile,
} from "../services/oauth/oauth.service";
import { encodeMockCode } from "../services/oauth/providers";
import { PRIVACY_VERSION, TERMS_VERSION } from "../config/legal";
import { readRestoreToken } from "../services/accountDeletion.service";

const mockUser = vi.mocked(prisma.user);
const mockAccount = vi.mocked(prisma.oAuthAccount);

const profile = { providerAccountId: "gh-1", email: "dev@example.com", emailVerified: true, name: "개발자" };
const p2002 = () => new Prisma.PrismaClientKnownRequestError("Unique constraint", { code: "P2002", clientVersion: "test" });

const saved = { ...process.env };

beforeEach(() => {
  vi.clearAllMocks();
  process.env.JWT_SECRET = "test-access-secret";
  process.env.JWT_REFRESH_SECRET = "test-refresh-secret";
  process.env.NODE_ENV = "test";
  process.env.OAUTH_MOCK = "true";
});

afterEach(() => {
  process.env = { ...saved };
});

/** 인증 시작 → 가짜 인증 화면에서 고른 프로필로 콜백까지 */
const startAndCallback = async (overrides: Partial<Parameters<typeof handleCallback>[0]> = {}) => {
  const { url, stateToken } = createAuthorization("github");
  const state = new URL(url).searchParams.get("state")!;
  return handleCallback({
    provider: "github",
    code: encodeMockCode(profile),
    state,
    stateToken,
    providerError: undefined,
    ...overrides,
  });
};

describe("handleCallback() — state 확인", () => {
  it("state 토큰이 없거나, 돌아온 state 가 다르거나, 다른 제공자로 시작했으면 invalid_state 이고 프로필을 조회하지 않는다", async () => {
    await expect(startAndCallback({ stateToken: undefined })).resolves.toEqual({ kind: "error", code: "invalid_state" });
    await expect(startAndCallback({ state: "other-state" })).resolves.toEqual({ kind: "error", code: "invalid_state" });
    await expect(startAndCallback({ state: undefined })).resolves.toEqual({ kind: "error", code: "invalid_state" });

    const { url, stateToken } = createAuthorization("google");
    const state = new URL(url).searchParams.get("state")!;
    await expect(
      handleCallback({ provider: "github", code: "x", state, stateToken, providerError: undefined }),
    ).resolves.toEqual({ kind: "error", code: "invalid_state" });

    expect(mockAccount.findUnique).not.toHaveBeenCalled();
  });

  it("액세스 토큰 키로 직접 서명한 state 토큰은 받지 않는다 (별도 파생 키)", async () => {
    const forged = jwt.sign({ state: "s", provider: "github" }, process.env.JWT_SECRET!, {
      audience: "careerhub-oauth-state",
    });
    await expect(startAndCallback({ state: "s", stateToken: forged })).resolves.toEqual({
      kind: "error",
      code: "invalid_state",
    });
  });

  it("만료된 state 토큰은 invalid_state", async () => {
    vi.useFakeTimers();
    try {
      const { url, stateToken } = createAuthorization("github");
      const state = new URL(url).searchParams.get("state")!;
      vi.advanceTimersByTime(11 * 60 * 1000);
      await expect(
        handleCallback({ provider: "github", code: "x", state, stateToken, providerError: undefined }),
      ).resolves.toEqual({ kind: "error", code: "invalid_state" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("사용자가 제공자 화면에서 취소하면 cancelled, code 가 없으면 provider_error, 잘못된 코드도 provider_error", async () => {
    await expect(startAndCallback({ providerError: "access_denied" })).resolves.toEqual({ kind: "error", code: "cancelled" });
    await expect(startAndCallback({ code: undefined })).resolves.toEqual({ kind: "error", code: "provider_error" });
    await expect(startAndCallback({ code: "broken" })).resolves.toEqual({ kind: "error", code: "provider_error" });
  });

  it("그 사이 제공자가 꺼졌으면 unavailable, 처음부터 꺼져 있으면 시작이 404", async () => {
    const { url, stateToken } = createAuthorization("github");
    const state = new URL(url).searchParams.get("state")!;
    process.env.OAUTH_MOCK = "false";

    await expect(
      handleCallback({ provider: "github", code: "x", state, stateToken, providerError: undefined }),
    ).resolves.toEqual({ kind: "error", code: "unavailable" });
    expect(() => createAuthorization("github")).toThrow(expect.objectContaining({ statusCode: 404 }));
  });
});

describe("resolveProfile() — 로그인·자동 연결·가입 대기", () => {
  it("이미 연결된 제공자 계정이면 바로 로그인한다", async () => {
    mockAccount.findUnique.mockResolvedValue({ user: { id: "u1", tokenVersion: 3 } } as never);

    const result = await startAndCallback();

    expect(result.kind).toBe("login");
    expect(mockAccount.findUnique).toHaveBeenCalledWith({
      where: { provider_providerAccountId: { provider: "GITHUB", providerAccountId: "gh-1" } },
      select: { user: { select: { id: true, tokenVersion: true, deletedAt: true } } },
    });
    const tokens = (result as { tokens: { refreshToken: string } }).tokens;
    expect(jwt.verify(tokens.refreshToken, process.env.JWT_REFRESH_SECRET!)).toMatchObject({ userId: "u1", tokenVersion: 3 });
    expect(mockUser.findFirst).not.toHaveBeenCalled();
  });

  it("연결된 계정이 탈퇴 유예 중이면 로그인 대신 복구 확인 토큰을 준다", async () => {
    const deletedAt = new Date(Date.now() - 24 * 60 * 60 * 1000);
    mockAccount.findUnique.mockResolvedValue({ user: { id: "u1", tokenVersion: 4, deletedAt } } as never);

    const result = await resolveProfile("GITHUB", profile);

    expect(result.kind).toBe("restore");
    expect(readRestoreToken((result as { restoreToken: string }).restoreToken)).toEqual({ userId: "u1", tokenVersion: 4 });
    expect(mockUser.findFirst).not.toHaveBeenCalled();
  });

  it("연결된 계정의 유예 기간(30일)이 지났으면 pending_deletion 이고 로그인시키지 않는다", async () => {
    const deletedAt = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
    mockAccount.findUnique.mockResolvedValue({ user: { id: "u1", tokenVersion: 4, deletedAt } } as never);

    await expect(resolveProfile("GITHUB", profile)).resolves.toEqual({ kind: "error", code: "pending_deletion" });
  });

  it("같은 이메일의 계정이 탈퇴 유예 중이면 자동 연결하지 않고 pending_deletion", async () => {
    mockAccount.findUnique.mockResolvedValue(null);
    mockUser.findFirst.mockResolvedValue({ id: "u1", tokenVersion: 1, deletedAt: new Date() } as never);

    await expect(resolveProfile("GITHUB", profile)).resolves.toEqual({ kind: "error", code: "pending_deletion" });
    expect(mockAccount.create).not.toHaveBeenCalled();
  });

  it("이메일이 없거나 확인되지 않았으면 기존 계정이 있어도 연결하지 않는다", async () => {
    mockAccount.findUnique.mockResolvedValue(null);

    await expect(resolveProfile("GITHUB", { ...profile, emailVerified: false })).resolves.toEqual({
      kind: "error",
      code: "email_unverified",
    });
    await expect(resolveProfile("GITHUB", { ...profile, email: null })).resolves.toEqual({
      kind: "error",
      code: "email_unverified",
    });
    expect(mockUser.findFirst).not.toHaveBeenCalled();
    expect(mockAccount.create).not.toHaveBeenCalled();
  });

  it("확인된 이메일과 같은 기존 계정(대소문자 무시)이 있으면 연결하고 로그인한다", async () => {
    mockAccount.findUnique.mockResolvedValue(null);
    mockUser.findFirst.mockResolvedValue({ id: "u1", tokenVersion: 0 } as never);

    const result = await resolveProfile("GITHUB", { ...profile, email: " Dev@Example.com " });

    expect(result.kind).toBe("login");
    expect(mockUser.findFirst).toHaveBeenCalledWith({
      where: { email: { equals: "Dev@Example.com", mode: "insensitive" } },
      select: { id: true, tokenVersion: true, deletedAt: true },
    });
    expect(mockAccount.create).toHaveBeenCalledWith({
      data: { provider: "GITHUB", providerAccountId: "gh-1", email: "Dev@Example.com", userId: "u1" },
    });
  });

  it("동시 콜백으로 같은 제공자 계정이 먼저 연결됐으면(P2002) 그대로 로그인한다", async () => {
    mockAccount.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ user: { id: "u1", tokenVersion: 0 } } as never);
    mockUser.findFirst.mockResolvedValue({ id: "u1", tokenVersion: 0 } as never);
    mockAccount.create.mockRejectedValue(p2002());

    await expect(resolveProfile("GITHUB", profile)).resolves.toMatchObject({ kind: "login" });
  });

  it("이 사용자에게 같은 제공자의 다른 계정이 이미 연결돼 있으면(P2002) already_linked", async () => {
    mockAccount.findUnique.mockResolvedValue(null);
    mockUser.findFirst.mockResolvedValue({ id: "u1", tokenVersion: 0 } as never);
    mockAccount.create.mockRejectedValue(p2002());

    await expect(resolveProfile("GITHUB", profile)).resolves.toEqual({ kind: "error", code: "already_linked" });
  });

  it("연결 중 다른 DB 오류는 그대로 던진다", async () => {
    mockAccount.findUnique.mockResolvedValue(null);
    mockUser.findFirst.mockResolvedValue({ id: "u1", tokenVersion: 0 } as never);
    mockAccount.create.mockRejectedValue(new Error("db down"));

    await expect(resolveProfile("GITHUB", profile)).rejects.toThrow("db down");
  });

  it("확인된 이메일의 새 사용자는 가입 대기 토큰을 발급하고, 그 토큰으로 가입 정보를 읽는다", async () => {
    mockAccount.findUnique.mockResolvedValue(null);
    mockUser.findFirst.mockResolvedValue(null);

    const result = await resolveProfile("KAKAO", { ...profile, name: null });

    expect(result.kind).toBe("signup");
    const token = (result as { pendingToken: string }).pendingToken;
    expect(readPendingSignup(token)).toEqual({
      provider: "KAKAO",
      providerAccountId: "gh-1",
      email: "dev@example.com",
      name: null,
    });
    expect(mockUser.create).not.toHaveBeenCalled();
  });
});

describe("readPendingSignup()", () => {
  it("없음·위조·state 토큰·내용이 틀린 토큰은 null", () => {
    expect(readPendingSignup(undefined)).toBeNull();
    expect(readPendingSignup("garbage")).toBeNull();
    // state 토큰은 audience 가 달라 가입 토큰으로 쓸 수 없다
    expect(readPendingSignup(createAuthorization("github").stateToken)).toBeNull();
    const forged = jwt.sign(
      { provider: "GITHUB", providerAccountId: "x", email: "a@example.com" },
      process.env.JWT_SECRET!,
      { audience: "careerhub-oauth-signup" },
    );
    expect(readPendingSignup(forged)).toBeNull();
  });
});

describe("completeSignup()", () => {
  const pendingToken = async () => {
    mockAccount.findUnique.mockResolvedValue(null);
    mockUser.findFirst.mockResolvedValue(null);
    const result = await resolveProfile("GITHUB", profile);
    vi.clearAllMocks();
    return (result as { pendingToken: string }).pendingToken;
  };

  it("비밀번호 없는 사용자·제공자 연결·현재 버전 약관 동의를 함께 만들고 토큰을 발급한다", async () => {
    const token = await pendingToken();
    mockUser.findFirst.mockResolvedValue(null);
    mockUser.create.mockResolvedValue({ id: "new", email: profile.email, name: "홍길동", tokenVersion: 0 } as never);

    const result = await completeSignup(token, { name: "홍길동", nickname: "길동" });

    expect(mockUser.create).toHaveBeenCalledWith({
      data: {
        email: "dev@example.com",
        password: null,
        name: "홍길동",
        nickname: "길동",
        consents: {
          create: [
            { type: "TERMS", version: TERMS_VERSION },
            { type: "PRIVACY", version: PRIVACY_VERSION },
          ],
        },
        oauthAccounts: { create: { provider: "GITHUB", providerAccountId: "gh-1", email: "dev@example.com" } },
      },
      select: { id: true, email: true, name: true, tokenVersion: true },
    });
    expect(result.user).toEqual({ id: "new", email: profile.email, name: "홍길동" });
    expect(jwt.verify(result.accessToken, process.env.JWT_SECRET!)).toMatchObject({ userId: "new" });
  });

  it("가입 대기 토큰이 없거나 만료됐으면 400", async () => {
    await expect(completeSignup(undefined, { name: "a", nickname: "b" })).rejects.toMatchObject({ statusCode: 400 });
    expect(mockUser.create).not.toHaveBeenCalled();
  });

  it("그 사이 같은 이메일(대소문자 무시)로 가입됐으면 409", async () => {
    const token = await pendingToken();
    mockUser.findFirst.mockResolvedValue({ id: "other" } as never);

    await expect(completeSignup(token, { name: "a", nickname: "b" })).rejects.toMatchObject({ statusCode: 409 });
    expect(mockUser.create).not.toHaveBeenCalled();
  });

  it("그 사이 같은 이메일의 계정이 탈퇴 유예 중이면 409 + 복구 안내", async () => {
    const token = await pendingToken();
    mockUser.findFirst.mockResolvedValue({ id: "other", deletedAt: new Date() } as never);

    await expect(completeSignup(token, { name: "a", nickname: "b" })).rejects.toMatchObject({
      statusCode: 409,
      message: expect.stringContaining("복구"),
    });
    expect(mockUser.create).not.toHaveBeenCalled();
  });

  it("동시 완료 등 unique 제약 위반(P2002)은 409, 다른 오류는 그대로", async () => {
    const token = await pendingToken();
    mockUser.findFirst.mockResolvedValue(null);
    mockUser.create.mockRejectedValueOnce(p2002()).mockRejectedValueOnce(new Error("db down"));

    await expect(completeSignup(token, { name: "a", nickname: "b" })).rejects.toMatchObject({ statusCode: 409 });
    await expect(completeSignup(token, { name: "a", nickname: "b" })).rejects.toThrow("db down");
  });
});
