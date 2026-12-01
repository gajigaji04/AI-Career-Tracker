import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  register,
  login,
  refreshAccessToken,
  revokeRefreshTokens,
  resetPassword,
  getMe,
  updateProfile,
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
    },
  },
}));

vi.mock("bcrypt");
vi.mock("jsonwebtoken");

// ─── 2. Mock된 모듈 가져오기 ──────────────────────────────────────────────────
// vi.mocked()로 감싸면 TypeScript가 mock 메서드(.mockResolvedValue 등)를 인식함
import { prisma } from "../prisma/prisma";
import { Prisma } from "@prisma/client";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";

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

  it("getMe() 는 비밀번호·토큰 필드 없이 프로필 항목을 함께 조회해야 한다", async () => {
    mockPrismaUser.findUnique.mockResolvedValue(profile as never);

    const result = await getMe(fakeUser.id);

    expect(result).toEqual(profile);
    const select = mockPrismaUser.findUnique.mock.calls[0]?.[0]?.select as Record<string, boolean>;
    expect(select).toMatchObject({
      nickname: true,
      jobTitle: true,
      experienceLevel: true,
      yearsOfExperience: true,
      interestedStack: true,
    });
    expect(select).not.toHaveProperty("password");
    expect(select).not.toHaveProperty("tokenVersion");
    expect(select).not.toHaveProperty("phone");
  });

  it("updateProfile() 는 보낸 항목만 반영하고 null 로 선택 항목을 지울 수 있어야 한다", async () => {
    mockPrismaUser.update.mockResolvedValue(profile as never);

    const result = await updateProfile(fakeUser.id, {
      nickname: "새닉네임",
      jobTitle: null,
      yearsOfExperience: null,
    });

    expect(result).toEqual(profile);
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
