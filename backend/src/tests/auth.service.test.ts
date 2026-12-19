import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  register,
  login,
  refreshAccessToken,
  revokeRefreshTokens,
  resetPassword,
  getMe,
  updateProfile,
  changePassword,
  deleteAccount,
  listOAuthAccounts,
  unlinkOAuthAccount,
} from "../services/auth.service";

// ─── 1. 모듈 Mock 선언 ────────────────────────────────────────────────────────
// vi.mock()은 파일 최상단에 위치해야 함 (hoisting 때문)
// prisma 실제 DB 연결 대신 가짜 객체로 대체
vi.mock("../prisma/prisma", () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    aiAnalysis: { deleteMany: vi.fn() },
    application: { deleteMany: vi.fn() },
    study: { deleteMany: vi.fn() },
    project: { deleteMany: vi.fn() },
    resume: { findMany: vi.fn(), deleteMany: vi.fn() },
    userConsent: { findMany: vi.fn(), createMany: vi.fn() },
    oAuthAccount: { findMany: vi.fn(), delete: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}));

// S3 정리는 resume.service 테스트에서 따로 검증한다
vi.mock("../services/resume.service", () => ({
  removeResumeFiles: vi.fn(),
}));

vi.mock("bcrypt");
vi.mock("jsonwebtoken");

// ─── 2. Mock된 모듈 가져오기 ──────────────────────────────────────────────────
// vi.mocked()로 감싸면 TypeScript가 mock 메서드(.mockResolvedValue 등)를 인식함
import { prisma } from "../prisma/prisma";
import { Prisma } from "@prisma/client";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { removeResumeFiles } from "../services/resume.service";
import { PRIVACY_VERSION, TERMS_VERSION } from "../config/legal";

const mockPrismaUser = vi.mocked(prisma.user);
const mockBcrypt = vi.mocked(bcrypt);
const mockJwt = vi.mocked(jwt);

// ─── 테스트에서 재사용할 더미 데이터 ─────────────────────────────────────────
const fakeUser = {
  id: "user-id-123",
  email: "test@example.com",
  name: "테스터",
  nickname: "테스트닉네임",
  password: "hashed_password",
  tokenVersion: 0,
};

// ─── 3. describe: 테스트 그룹 ─────────────────────────────────────────────────
describe("AuthService", () => {
  // 각 테스트 실행 전 mock 상태 초기화 (테스트 간 간섭 방지)
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ── register() ──────────────────────────────────────────────────────────────
  describe("register()", () => {
    const registerDto = {
      email: "test@example.com",
      password: "password123",
      name: "테스터",
      nickname: "테스트닉네임",
    };

    it("새 유저를 생성하고 반환해야 한다", async () => {
      // Arrange: mock 반환값 설정
      // findUnique → null (이미 존재하는 유저 없음)
      mockPrismaUser.findUnique.mockResolvedValue(null);
      // bcrypt.hash → 가짜 해시값
      mockBcrypt.hash.mockResolvedValue("hashed_password" as never);
      // prisma.user.create → 생성된 유저 반환
      mockPrismaUser.create.mockResolvedValue({
        id: fakeUser.id,
        email: fakeUser.email,
        name: fakeUser.name,
        nickname: fakeUser.nickname,
      } as never);

      // Act: 실제 함수 호출
      const result = await register(registerDto);

      // Assert: 결과 검증
      expect(result).toEqual({
        id: fakeUser.id,
        email: fakeUser.email,
        name: fakeUser.name,
        nickname: fakeUser.nickname,
      });

      // bcrypt.hash가 올바른 인자로 호출됐는지 확인
      expect(mockBcrypt.hash).toHaveBeenCalledWith("password123", 10);

      // prisma.user.create가 해시된 비밀번호로 호출됐는지 확인
      expect(mockPrismaUser.create).toHaveBeenCalledWith({
        data: {
          email: registerDto.email,
          password: "hashed_password",
          name: registerDto.name,
          nickname: registerDto.nickname,
          phone: null,
          jobTitle: null,
          experienceLevel: null,
          yearsOfExperience: null,
          interestedStack: [],
          // 필수 동의를 현재 버전으로 함께 기록한다 (D1)
          consents: {
            create: [
              { type: "TERMS", version: TERMS_VERSION },
              { type: "PRIVACY", version: PRIVACY_VERSION },
            ],
          },
        },
        select: { id: true, email: true, name: true, nickname: true },
      });
    });

    it("이미 존재하는 이메일이면 409 에러를 던져야 한다", async () => {
      // Arrange: 이미 유저가 존재하는 상황
      mockPrismaUser.findUnique.mockResolvedValue(fakeUser as never);

      // Assert: 500 이 되는 일반 Error 가 아니라 409 AppError 여야 함
      await expect(register(registerDto)).rejects.toMatchObject({
        message: "이미 사용 중인 이메일입니다.",
        statusCode: 409,
      });

      // 에러가 발생했으므로 create는 호출되지 않아야 함
      expect(mockPrismaUser.create).not.toHaveBeenCalled();
    });

    it("휴대폰 번호 중복 등 unique 제약 위반(P2002)이면 409 에러를 던져야 한다", async () => {
      mockPrismaUser.findUnique.mockResolvedValue(null);
      mockBcrypt.hash.mockResolvedValue("hashed_password" as never);
      mockPrismaUser.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
          code: "P2002",
          clientVersion: "test",
        }),
      );

      await expect(register(registerDto)).rejects.toMatchObject({ statusCode: 409 });
    });

    it("unique 제약 위반이 아닌 DB 에러는 그대로 던져야 한다 (409로 숨기지 않음)", async () => {
      mockPrismaUser.findUnique.mockResolvedValue(null);
      mockBcrypt.hash.mockResolvedValue("hashed_password" as never);
      mockPrismaUser.create.mockRejectedValue(new Error("connection lost"));

      await expect(register(registerDto)).rejects.toThrow("connection lost");
    });
  });

  // ── login() ─────────────────────────────────────────────────────────────────
  describe("login()", () => {
    it("올바른 이메일/비밀번호로 토큰과 유저 정보를 반환해야 한다", async () => {
      // Arrange
      mockPrismaUser.findUnique.mockResolvedValue(fakeUser as never);
      mockBcrypt.compare.mockResolvedValue(true as never);
      mockJwt.sign.mockReturnValue("fake.jwt.token" as never);

      // Act
      const result = await login("test@example.com", "password123");

      // Assert
      expect(result).toEqual({
        accessToken: "fake.jwt.token",
        refreshToken: "fake.jwt.token",
        user: {
          id: fakeUser.id,
          email: fakeUser.email,
          name: fakeUser.name,
        },
      });

      expect(mockBcrypt.compare).toHaveBeenCalledWith(
        "password123",
        fakeUser.password,
      );

      // access token, refresh token 각각 다른 secret으로 서명해야 함
      expect(mockJwt.sign).toHaveBeenCalledWith(
        { userId: fakeUser.id },
        process.env.JWT_SECRET,
        { expiresIn: "1h" },
      );
      expect(mockJwt.sign).toHaveBeenCalledWith(
        { userId: fakeUser.id, tokenVersion: fakeUser.tokenVersion },
        process.env.JWT_REFRESH_SECRET,
        { expiresIn: "30d" },
      );
    });

    it("존재하지 않는 이메일이면 401 + 공통 메시지를 던지고, 더미 해시로 bcrypt 비교를 수행해야 한다", async () => {
      mockPrismaUser.findUnique.mockResolvedValue(null);
      mockBcrypt.compare.mockResolvedValue(false as never);

      await expect(login("wrong@example.com", "password123")).rejects.toMatchObject({
        message: "이메일 또는 비밀번호가 올바르지 않습니다.",
        statusCode: 401,
      });

      // 계정이 없어도 bcrypt 비교를 거쳐야 응답 시간으로 계정 존재 여부를 알 수 없음
      expect(mockBcrypt.compare).toHaveBeenCalledTimes(1);
      expect(mockBcrypt.compare).toHaveBeenCalledWith(
        "password123",
        expect.stringMatching(/^\$2[aby]\$10\$/),
      );
      expect(mockJwt.sign).not.toHaveBeenCalled();
    });

    it("비밀번호가 틀리면 계정 없음과 동일한 401 + 공통 메시지를 던져야 한다", async () => {
      mockPrismaUser.findUnique.mockResolvedValue(fakeUser as never);
      mockBcrypt.compare.mockResolvedValue(false as never);

      await expect(login("test@example.com", "wrongpassword")).rejects.toMatchObject({
        message: "이메일 또는 비밀번호가 올바르지 않습니다.",
        statusCode: 401,
      });

      // 비밀번호 틀렸으므로 jwt.sign은 호출되지 않아야 함
      expect(mockJwt.sign).not.toHaveBeenCalled();
    });
  });

  // ── refreshAccessToken() ──────────────────────────────────────────────────────
  describe("login() — 소셜 가입 계정", () => {
    it("비밀번호가 없는 계정은 더미 해시와 비교해 계정 없음과 같은 401 로 응답한다", async () => {
      mockPrismaUser.findUnique.mockResolvedValue({ ...fakeUser, password: null } as never);
      mockBcrypt.compare.mockResolvedValue(false as never);

      await expect(login(fakeUser.email, "anything")).rejects.toMatchObject({
        statusCode: 401,
        message: "이메일 또는 비밀번호가 올바르지 않습니다.",
      });
      expect(mockBcrypt.compare).toHaveBeenCalledWith("anything", expect.stringMatching(/^\$2b\$10\$/));
    });
  });

  describe("refreshAccessToken()", () => {
    it("tokenVersion이 일치하면 새 accessToken을 반환해야 한다", async () => {
      mockJwt.verify.mockReturnValue({
        userId: fakeUser.id,
        tokenVersion: 0,
      } as never);
      mockPrismaUser.findUnique.mockResolvedValue(fakeUser as never);
      mockJwt.sign.mockReturnValue("new.access.token" as never);

      const result = await refreshAccessToken("some.refresh.token");

      expect(result).toEqual({ accessToken: "new.access.token" });
    });

    it("서명 검증에 실패하면 401 에러를 던져야 한다", async () => {
      mockJwt.verify.mockImplementation(() => {
        throw new Error("invalid signature");
      });

      await expect(refreshAccessToken("bad.token")).rejects.toThrow(
        "유효하지 않은 리프레시 토큰입니다.",
      );
    });

    it("로그아웃 등으로 tokenVersion이 올라갔으면(불일치) 401 에러를 던져야 한다", async () => {
      mockJwt.verify.mockReturnValue({
        userId: fakeUser.id,
        tokenVersion: 0,
      } as never);
      mockPrismaUser.findUnique.mockResolvedValue({
        ...fakeUser,
        tokenVersion: 1,
      } as never);

      await expect(refreshAccessToken("stale.refresh.token")).rejects.toThrow(
        "유효하지 않은 리프레시 토큰입니다.",
      );
    });

    it("유저가 존재하지 않으면 401 에러를 던져야 한다", async () => {
      mockJwt.verify.mockReturnValue({
        userId: "deleted-user",
        tokenVersion: 0,
      } as never);
      mockPrismaUser.findUnique.mockResolvedValue(null);

      await expect(refreshAccessToken("orphan.token")).rejects.toThrow(
        "유효하지 않은 리프레시 토큰입니다.",
      );
    });
  });

  // ── revokeRefreshTokens() ─────────────────────────────────────────────────────
  describe("revokeRefreshTokens()", () => {
    it("해당 유저의 tokenVersion을 1 증가시켜야 한다", async () => {
      mockPrismaUser.update.mockResolvedValue(fakeUser as never);

      await revokeRefreshTokens(fakeUser.id);

      expect(mockPrismaUser.update).toHaveBeenCalledWith({
        where: { id: fakeUser.id },
        data: { tokenVersion: { increment: 1 } },
      });
    });
  });

  // ── resetPassword() ───────────────────────────────────────────────────────────
  describe("resetPassword()", () => {
    it("비밀번호 변경과 동시에 tokenVersion을 증가시켜 기존 refresh token을 무효화해야 한다", async () => {
      mockPrismaUser.findUnique.mockResolvedValue({
        ...fakeUser,
        passwordResetToken: "valid-token",
        passwordResetTokenExpiresAt: new Date(Date.now() + 60 * 1000),
      } as never);
      mockBcrypt.hash.mockResolvedValue("new_hashed_password" as never);
      mockPrismaUser.update.mockResolvedValue(fakeUser as never);

      await resetPassword("valid-token", "newPassword123");

      expect(mockPrismaUser.update).toHaveBeenCalledWith({
        where: { id: fakeUser.id },
        data: {
          password: "new_hashed_password",
          passwordResetToken: null,
          passwordResetTokenExpiresAt: null,
          tokenVersion: { increment: 1 },
        },
      });
    });

    it("만료되거나 존재하지 않는 토큰이면 400 에러를 던져야 한다", async () => {
      mockPrismaUser.findUnique.mockResolvedValue(null);

      await expect(resetPassword("bad-token", "newPassword123")).rejects.toThrow(
        "유효하지 않거나 만료된 링크입니다.",
      );
      expect(mockPrismaUser.update).not.toHaveBeenCalled();
    });
  });
});

// ── 프로필 조회·수정 ─────────────────────────────────────────────────────────
describe("AuthService — 프로필", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const profile = {
    id: fakeUser.id,
    email: fakeUser.email,
    name: fakeUser.name,
    nickname: fakeUser.nickname,
    jobTitle: "백엔드 개발자",
    experienceLevel: "JUNIOR_DEVELOPER",
    yearsOfExperience: 2,
    interestedStack: ["Node.js"],
    createdAt: new Date(),
  };

  it("getMe() 는 비밀번호·토큰 필드 없이 프로필 항목·비밀번호 설정 여부·현재 약관 동의 상태를 함께 조회해야 한다", async () => {
    mockPrismaUser.findUnique.mockResolvedValue({ ...profile, password: "hashed_password" } as never);
    vi.mocked(prisma.userConsent.findMany).mockResolvedValue([] as never);

    const result = await getMe(fakeUser.id);

    // 비밀번호 해시는 응답에 넣지 않고 설정 여부만 돌려준다
    expect(result).not.toHaveProperty("password");
    expect(result).toEqual({
      ...profile,
      hasPassword: true,
      consent: {
        required: true,
        terms: { currentVersion: TERMS_VERSION, agreedAt: null },
        privacy: { currentVersion: PRIVACY_VERSION, agreedAt: null },
      },
    });
    const select = mockPrismaUser.findUnique.mock.calls[0]?.[0]?.select as Record<string, boolean>;
    expect(select).toMatchObject({
      nickname: true,
      jobTitle: true,
      experienceLevel: true,
      yearsOfExperience: true,
      interestedStack: true,
    });
    expect(select).not.toHaveProperty("tokenVersion");
    expect(select).not.toHaveProperty("phone");
  });

  it("updateProfile() 는 보낸 항목만 반영하고 null 로 선택 항목을 지울 수 있어야 한다", async () => {
    // 소셜 가입 계정(비밀번호 없음)도 hasPassword 만 돌려준다
    mockPrismaUser.update.mockResolvedValue({ ...profile, password: null } as never);

    const result = await updateProfile(fakeUser.id, {
      nickname: "새닉네임",
      jobTitle: null,
      yearsOfExperience: null,
    });

    expect(result).toEqual({ ...profile, hasPassword: false });
    expect(mockPrismaUser.update).toHaveBeenCalledWith({
      where: { id: fakeUser.id },
      data: { nickname: "새닉네임", jobTitle: null, yearsOfExperience: null },
      select: expect.objectContaining({ id: true, interestedStack: true }),
    });
  });

  it("updateProfile() 는 허용 필드 외의 값이 섞여 들어와도 DB 에 넘기지 않아야 한다", async () => {
    mockPrismaUser.update.mockResolvedValue(profile as never);

    await updateProfile(fakeUser.id, {
      name: "새이름",
      email: "other@example.com",
      password: "x",
      tokenVersion: 99,
    } as never);

    expect(mockPrismaUser.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { name: "새이름" } }),
    );
  });

  it("updateProfile() 대상 사용자가 없으면(P2025) 404 를 던져야 한다", async () => {
    mockPrismaUser.update.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("Record not found", {
        code: "P2025",
        clientVersion: "test",
      }),
    );

    await expect(updateProfile(fakeUser.id, { name: "새이름" })).rejects.toMatchObject({
      statusCode: 404,
      message: "사용자를 찾을 수 없습니다.",
    });
  });

  it("updateProfile() 의 다른 DB 오류는 그대로 던져야 한다", async () => {
    mockPrismaUser.update.mockRejectedValue(new Error("db down"));

    await expect(updateProfile(fakeUser.id, { name: "새이름" })).rejects.toThrow("db down");
  });
});

// ── 비밀번호 변경·회원 탈퇴 ───────────────────────────────────────────────────

describe("AuthService — 비밀번호 변경·회원 탈퇴", () => {
  const mockRemoveResumeFiles = vi.mocked(removeResumeFiles);

  beforeEach(() => {
    vi.clearAllMocks();
    // 트랜잭션 클라이언트로 같은 mock 객체를 넘긴다
    vi.mocked(prisma.$transaction).mockImplementation(((fn: (tx: typeof prisma) => unknown) =>
      fn(prisma)) as never);
  });

  describe("changePassword()", () => {
    it("현재 비밀번호가 맞으면 새 해시로 바꾸고 tokenVersion 을 올린 뒤 새 버전으로 토큰을 발급한다", async () => {
      mockPrismaUser.findUnique.mockResolvedValue(fakeUser as never);
      mockBcrypt.compare.mockResolvedValue(true as never);
      mockBcrypt.hash.mockResolvedValue("new_hashed_password" as never);
      mockPrismaUser.update.mockResolvedValue({ id: fakeUser.id, tokenVersion: 1 } as never);
      mockJwt.sign.mockReturnValueOnce("new-access" as never).mockReturnValueOnce("new-refresh" as never);

      const tokens = await changePassword(fakeUser.id, "oldPassword1", "newPassword1");

      expect(mockBcrypt.compare).toHaveBeenCalledWith("oldPassword1", fakeUser.password);
      expect(mockPrismaUser.update).toHaveBeenCalledWith({
        where: { id: fakeUser.id },
        data: {
          password: "new_hashed_password",
          passwordResetToken: null,
          passwordResetTokenExpiresAt: null,
          tokenVersion: { increment: 1 },
        },
        select: { id: true, tokenVersion: true },
      });
      // 리프레시 토큰은 올라간 버전(1)으로 서명 → 이전 버전(0) 토큰은 재발급 불가
      expect(mockJwt.sign).toHaveBeenCalledWith(
        { userId: fakeUser.id, tokenVersion: 1 },
        process.env.JWT_REFRESH_SECRET,
        { expiresIn: "30d" },
      );
      expect(tokens).toEqual({ accessToken: "new-access", refreshToken: "new-refresh" });
    });

    it("현재 비밀번호가 틀리면 400 이고 바꾸지 않는다", async () => {
      mockPrismaUser.findUnique.mockResolvedValue(fakeUser as never);
      mockBcrypt.compare.mockResolvedValue(false as never);

      await expect(changePassword(fakeUser.id, "wrong", "newPassword1")).rejects.toMatchObject({
        statusCode: 400,
        message: "비밀번호가 올바르지 않습니다.",
      });
      expect(mockBcrypt.hash).not.toHaveBeenCalled();
      expect(mockPrismaUser.update).not.toHaveBeenCalled();
    });

    it("토큰 발급 뒤 계정이 삭제됐으면 404", async () => {
      mockPrismaUser.findUnique.mockResolvedValue(null);

      await expect(changePassword(fakeUser.id, "old", "newPassword1")).rejects.toMatchObject({ statusCode: 404 });
      expect(mockPrismaUser.update).not.toHaveBeenCalled();
    });

    it("확인과 수정 사이에 계정이 삭제되면(P2025) 404", async () => {
      mockPrismaUser.findUnique.mockResolvedValue(fakeUser as never);
      mockBcrypt.compare.mockResolvedValue(true as never);
      mockBcrypt.hash.mockResolvedValue("new_hashed_password" as never);
      mockPrismaUser.update.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError("Record not found", { code: "P2025", clientVersion: "test" }),
      );

      await expect(changePassword(fakeUser.id, "old", "newPassword1")).rejects.toMatchObject({ statusCode: 404 });
    });
  });

  describe("changePassword() — 비밀번호 설정", () => {
    it("비밀번호가 없는 계정은 현재 비밀번호 확인 없이 새 비밀번호를 설정한다", async () => {
      mockPrismaUser.findUnique.mockResolvedValue({ email: fakeUser.email, password: null } as never);
      mockBcrypt.hash.mockResolvedValue("new_hashed_password" as never);
      mockPrismaUser.update.mockResolvedValue({ id: fakeUser.id, tokenVersion: 1 } as never);
      mockJwt.sign.mockReturnValueOnce("a" as never).mockReturnValueOnce("r" as never);

      await changePassword(fakeUser.id, undefined, "newPassword1");

      expect(mockBcrypt.compare).not.toHaveBeenCalled();
      expect(mockPrismaUser.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ password: "new_hashed_password" }) }),
      );
    });

    it("비밀번호가 있는 계정이 현재 비밀번호를 보내지 않으면 400 이고 바꾸지 않는다", async () => {
      mockPrismaUser.findUnique.mockResolvedValue(fakeUser as never);

      await expect(changePassword(fakeUser.id, undefined, "newPassword1")).rejects.toMatchObject({
        statusCode: 400,
        message: "비밀번호를 입력해주세요.",
      });
      expect(mockPrismaUser.update).not.toHaveBeenCalled();
    });
  });

  describe("deleteAccount() — 소셜 가입 계정", () => {
    const socialUser = { email: "Social@Example.com", password: null };

    it("비밀번호가 없는 계정은 가입 이메일(대소문자·앞뒤 공백 무시)로 본인 확인 후 탈퇴한다", async () => {
      mockPrismaUser.findUnique.mockResolvedValue(socialUser as never);
      vi.mocked(prisma.$queryRaw).mockResolvedValue([{ id: fakeUser.id }] as never);
      vi.mocked(prisma.resume.findMany).mockResolvedValue([] as never);

      await deleteAccount(fakeUser.id, { email: " social@example.com " });

      expect(mockBcrypt.compare).not.toHaveBeenCalled();
      expect(mockPrismaUser.delete).toHaveBeenCalledWith({ where: { id: fakeUser.id } });
    });

    it("이메일이 다르거나 비밀번호만 보내면 400 이고 지우지 않는다", async () => {
      mockPrismaUser.findUnique.mockResolvedValue(socialUser as never);

      await expect(deleteAccount(fakeUser.id, { email: "other@example.com" })).rejects.toMatchObject({
        statusCode: 400,
        message: "가입한 이메일이 일치하지 않습니다.",
      });
      await expect(deleteAccount(fakeUser.id, { password: "password1234" })).rejects.toMatchObject({ statusCode: 400 });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it("비밀번호가 있는 계정은 이메일로 탈퇴할 수 없다", async () => {
      mockPrismaUser.findUnique.mockResolvedValue(fakeUser as never);

      await expect(deleteAccount(fakeUser.id, { email: fakeUser.email })).rejects.toMatchObject({
        statusCode: 400,
        message: "비밀번호를 입력해주세요.",
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe("deleteAccount()", () => {
    const FILE_URLS = [
      "https://bucket.s3.ap-northeast-2.amazonaws.com/resumes/user-id-123/1-a.pdf",
      "https://bucket.s3.ap-northeast-2.amazonaws.com/resumes/user-id-123/2-b.pdf",
    ];

    const arrangeValidUser = () => {
      mockPrismaUser.findUnique.mockResolvedValue(fakeUser as never);
      mockBcrypt.compare.mockResolvedValue(true as never);
      vi.mocked(prisma.$queryRaw).mockResolvedValue([{ id: fakeUser.id }] as never);
      vi.mocked(prisma.resume.findMany).mockResolvedValue(FILE_URLS.map((fileUrl) => ({ fileUrl })) as never);
    };

    it("사용자 행을 잠근 뒤 연결 데이터를 자식 → 부모 순서로 지우고, 커밋 뒤 이력서 파일을 정리한다", async () => {
      arrangeValidUser();

      await deleteAccount(fakeUser.id, { password: "password1234" });

      const where = { where: { userId: fakeUser.id } };
      expect(prisma.resume.findMany).toHaveBeenCalledWith({ ...where, select: { fileUrl: true } });
      expect(prisma.aiAnalysis.deleteMany).toHaveBeenCalledWith(where);
      expect(prisma.application.deleteMany).toHaveBeenCalledWith(where);
      expect(prisma.study.deleteMany).toHaveBeenCalledWith(where);
      expect(prisma.project.deleteMany).toHaveBeenCalledWith(where);
      expect(prisma.resume.deleteMany).toHaveBeenCalledWith(where);
      expect(mockPrismaUser.delete).toHaveBeenCalledWith({ where: { id: fakeUser.id } });

      const order = (fn: unknown) => vi.mocked(fn as () => void).mock.invocationCallOrder[0]!;
      const sequence = [
        prisma.$queryRaw,
        prisma.resume.findMany,
        prisma.aiAnalysis.deleteMany,
        prisma.application.deleteMany,
        prisma.resume.deleteMany,
        mockPrismaUser.delete,
        mockRemoveResumeFiles,
      ].map(order);
      expect(sequence).toEqual([...sequence].sort((a, b) => a - b));
      expect(mockRemoveResumeFiles).toHaveBeenCalledWith(FILE_URLS);
    });

    it("비밀번호가 틀리면 400 이고 아무것도 지우지 않는다", async () => {
      mockPrismaUser.findUnique.mockResolvedValue(fakeUser as never);
      mockBcrypt.compare.mockResolvedValue(false as never);

      await expect(deleteAccount(fakeUser.id, { password: "wrong" })).rejects.toMatchObject({
        statusCode: 400,
        message: "비밀번호가 올바르지 않습니다.",
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(mockRemoveResumeFiles).not.toHaveBeenCalled();
    });

    it("잠글 사용자 행이 없으면(동시 탈퇴) 404 이고 지우지 않는다", async () => {
      arrangeValidUser();
      vi.mocked(prisma.$queryRaw).mockResolvedValue([] as never);

      await expect(deleteAccount(fakeUser.id, { password: "password1234" })).rejects.toMatchObject({ statusCode: 404 });
      expect(prisma.aiAnalysis.deleteMany).not.toHaveBeenCalled();
      expect(mockPrismaUser.delete).not.toHaveBeenCalled();
      expect(mockRemoveResumeFiles).not.toHaveBeenCalled();
    });

    it("DB 삭제가 실패하면 오류를 그대로 던지고 이력서 파일은 지우지 않는다", async () => {
      arrangeValidUser();
      mockPrismaUser.delete.mockRejectedValue(new Error("db down"));

      await expect(deleteAccount(fakeUser.id, { password: "password1234" })).rejects.toThrow("db down");
      expect(mockRemoveResumeFiles).not.toHaveBeenCalled();
    });
  });
});

// ── 소셜 로그인 연결 관리 (D2) ────────────────────────────────────────────────

describe("AuthService — 소셜 로그인 연결 관리", () => {
  const mockAccounts = vi.mocked(prisma.oAuthAccount);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.$transaction).mockImplementation(((fn: (tx: typeof prisma) => unknown) =>
      fn(prisma)) as never);
  });

  it("listOAuthAccounts() 는 제공자 쪽 고유 ID 없이 연결 순서대로 돌려준다", async () => {
    mockAccounts.findMany.mockResolvedValue([] as never);

    await listOAuthAccounts(fakeUser.id);

    expect(mockAccounts.findMany).toHaveBeenCalledWith({
      where: { userId: fakeUser.id },
      select: { provider: true, email: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });
  });

  it("unlinkOAuthAccount() 는 사용자 행을 잠근 뒤 해당 제공자 연결을 지운다", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ hasPassword: false }] as never);
    mockAccounts.findMany.mockResolvedValue([
      { id: "a1", provider: "GOOGLE" },
      { id: "a2", provider: "GITHUB" },
    ] as never);

    await unlinkOAuthAccount(fakeUser.id, "GITHUB");

    expect(mockAccounts.delete).toHaveBeenCalledWith({ where: { id: "a2" } });
    const order = (fn: unknown) => vi.mocked(fn as () => void).mock.invocationCallOrder[0]!;
    expect(order(prisma.$queryRaw)).toBeLessThan(order(mockAccounts.findMany));
  });

  it("비밀번호가 없는 계정의 마지막 연결은 400 이고 지우지 않는다", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ hasPassword: false }] as never);
    mockAccounts.findMany.mockResolvedValue([{ id: "a1", provider: "KAKAO" }] as never);

    await expect(unlinkOAuthAccount(fakeUser.id, "KAKAO")).rejects.toMatchObject({ statusCode: 400 });
    expect(mockAccounts.delete).not.toHaveBeenCalled();
  });

  it("비밀번호가 있으면 마지막 연결도 해제한다", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ hasPassword: true }] as never);
    mockAccounts.findMany.mockResolvedValue([{ id: "a1", provider: "KAKAO" }] as never);

    await unlinkOAuthAccount(fakeUser.id, "KAKAO");

    expect(mockAccounts.delete).toHaveBeenCalledWith({ where: { id: "a1" } });
  });

  it("연결되지 않은 제공자는 404, 사용자가 없으면 404", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ hasPassword: true }] as never);
    mockAccounts.findMany.mockResolvedValue([{ id: "a1", provider: "KAKAO" }] as never);
    await expect(unlinkOAuthAccount(fakeUser.id, "GOOGLE")).rejects.toMatchObject({ statusCode: 404 });

    vi.mocked(prisma.$queryRaw).mockResolvedValue([] as never);
    await expect(unlinkOAuthAccount(fakeUser.id, "GOOGLE")).rejects.toMatchObject({ statusCode: 404 });
    expect(mockAccounts.delete).not.toHaveBeenCalled();
  });
});
