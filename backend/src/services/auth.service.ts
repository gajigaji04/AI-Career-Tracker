import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { Resend } from "resend";
import { prisma } from "../prisma/prisma";
import { AppError } from "../errors/AppError";
import { logger } from "../config/logger";
import { SANDBOX_SENDER_HINT, getMailFrom, isSandboxSender } from "../config/mail";
import { sendSms } from "./sms.service";
import { currentConsentRows, getConsentStatus } from "./consent.service";
import { deletionScheduledAt, isWithinGrace, readRestoreToken, signRestoreToken } from "./accountDeletion.service";
import { Prisma } from "@prisma/client";
import type { ExperienceLevel, OAuthProvider } from "@prisma/client";
import type { UpdateProfileDto } from "../validations/auth.validation";

const getResendClient = () => new Resend(process.env.RESEND_API_KEY);

// 존재하지 않는 계정으로 로그인할 때도 bcrypt 비교를 한 번 수행해서
// 응답 시간 차이로 계정 존재 여부가 드러나지 않게 하기 위한 더미 해시 (어떤 비밀번호와도 불일치)
const DUMMY_PASSWORD_HASH = "$2b$10$XyCTPh59ZKOsMUksXMleDOEqppc/8u2iP4YJDhxyWbZlPF4RGf7yG";
const INVALID_CREDENTIALS_MESSAGE = "이메일 또는 비밀번호가 올바르지 않습니다.";
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
const PHONE_CODE_TTL_MS = 5 * 60 * 1000;
// 인증번호 하나당 허용하는 검증 시도 횟수. 초과 시 코드 폐기 → 새로 요청해야 함
export const MAX_PHONE_CODE_ATTEMPTS = 5;
const INVALID_PHONE_CODE_MESSAGE = "인증번호가 올바르지 않거나 만료되었습니다.";
const USER_NOT_FOUND_MESSAGE = "사용자를 찾을 수 없습니다.";
// 401 은 프론트에서 토큰 만료로 보고 재발급을 시도하므로, 비밀번호 확인 실패는 400 으로 응답한다
const WRONG_PASSWORD_MESSAGE = "비밀번호가 올바르지 않습니다.";
/** 탈퇴 유예 중인 계정과 같은 이메일로 가입·소셜 연결을 시도할 때 (409) */
export const PENDING_DELETION_EMAIL_MESSAGE =
  "탈퇴 처리 중인 계정의 이메일입니다. 30일 안에 기존 계정으로 로그인하면 계정을 복구할 수 있습니다.";
const RESTORE_EXPIRED_MESSAGE = "복구 요청이 만료되었습니다. 다시 로그인해주세요.";

export const signTokens = (user: { id: string; tokenVersion: number }) => ({
  accessToken: jwt.sign({ userId: user.id }, process.env.JWT_SECRET!, { expiresIn: "1h" }),
  refreshToken: jwt.sign(
    { userId: user.id, tokenVersion: user.tokenVersion },
    process.env.JWT_REFRESH_SECRET!,
    { expiresIn: "30d" },
  ),
});

const isRecordNotFound = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025";

interface RegisterDto {
  email: string;
  password: string;
  name: string;
  nickname: string;
  phone?: string;
  jobTitle?: string;
  experienceLevel?: ExperienceLevel;
  yearsOfExperience?: number;
  interestedStack?: string[];
}

export const register = async ({
  email,
  password,
  name,
  nickname,
  phone,
  jobTitle,
  experienceLevel,
  yearsOfExperience,
  interestedStack,
}: RegisterDto) => {
  const existing = await prisma.user.findUnique({ where: { email } });

  if (existing) {
    throw new AppError(existing.deletedAt ? PENDING_DELETION_EMAIL_MESSAGE : "이미 사용 중인 이메일입니다.", 409);
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  try {
    return await prisma.user.create({
      data: {
        email,
        password: hashedPassword,
        name,
        nickname,
        phone: phone ?? null,
        jobTitle: jobTitle ?? null,
        experienceLevel: experienceLevel ?? null,
        yearsOfExperience: yearsOfExperience ?? null,
        interestedStack: interestedStack ?? [],
        // 필수 동의는 검증 단계에서 확인했으므로 현재 버전으로 함께 기록한다
        consents: { create: currentConsentRows() },
      },
      select: { id: true, email: true, name: true, nickname: true },
    });
  } catch (error) {
    // 휴대폰 번호 중복, 또는 위 이메일 확인 직후 동시 가입된 경우 (unique 제약 위반)
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError("이미 사용 중인 이메일 또는 휴대폰 번호입니다.", 409);
    }
    throw error;
  }
};

export const login = async (email: string, password: string) => {
  const user = await prisma.user.findUnique({ where: { email } });

  // 계정 없음 / 비밀번호 불일치를 같은 상태 코드·메시지·처리 시간으로 응답 (계정 존재 여부 비노출).
  // 소셜 로그인으로만 가입해 비밀번호가 없는 계정도 더미 해시와 비교해 같은 실패로 응답한다
  const isMatch = await bcrypt.compare(password, user?.password ?? DUMMY_PASSWORD_HASH);

  if (!user || !isMatch) {
    throw new AppError(INVALID_CREDENTIALS_MESSAGE, 401);
  }

  // 탈퇴 유예 중: 로그인 토큰 대신 복구 확인 토큰을 준다 (확인 전에는 서비스를 쓸 수 없다).
  // 유예가 지나 삭제를 기다리는 계정은 없는 계정과 같게 응답한다
  if (user.deletedAt) {
    if (!isWithinGrace(user.deletedAt)) throw new AppError(INVALID_CREDENTIALS_MESSAGE, 401);
    return {
      kind: "restore" as const,
      restoreToken: signRestoreToken(user),
      deletionScheduledAt: deletionScheduledAt(user.deletedAt),
    };
  }

  const { accessToken, refreshToken } = signTokens(user);

  return {
    kind: "login" as const,
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
    },
  };
};

export const refreshAccessToken = async (refreshToken: string) => {
  let payload: { userId: string; tokenVersion: number };

  try {
    payload = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET!) as {
      userId: string;
      tokenVersion: number;
    };
  } catch {
    throw new AppError("유효하지 않은 리프레시 토큰입니다.", 401);
  }

  const user = await prisma.user.findUnique({ where: { id: payload.userId } });

  // tokenVersion이 달라졌다는 건 로그아웃 등으로 이 리프레시 토큰이 무효화됐다는 뜻
  // 탈퇴 유예 중인 계정도 거부한다 (탈퇴 때 tokenVersion 을 올리지만, 한 번 더 막는다)
  if (!user || user.deletedAt || user.tokenVersion !== payload.tokenVersion) {
    throw new AppError("유효하지 않은 리프레시 토큰입니다.", 401);
  }

  const newAccessToken = jwt.sign(
    { userId: payload.userId },
    process.env.JWT_SECRET!,
    { expiresIn: "1h" },
  );

  return { accessToken: newAccessToken };
};

// 발급된 모든 리프레시 토큰을 한 번에 무효화 (로그아웃 시 호출)
export const revokeRefreshTokens = async (userId: string) => {
  await prisma.user.update({
    where: { id: userId },
    data: { tokenVersion: { increment: 1 } },
  });
};

export const requestPasswordReset = async (email: string) => {
  const user = await prisma.user.findUnique({ where: { email } });

  // 계정 존재 여부와 무관하게 항상 같은 방식으로 동작 (이메일 존재 여부 노출 방지).
  // 탈퇴 유예 중인 계정에는 보내지 않는다 (로그인하면 복구 확인으로 이어진다)
  if (!user || user.deletedAt) return;

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordResetToken: token, passwordResetTokenExpiresAt: expiresAt },
  });

  const resetUrl = `${process.env.FRONTEND_URL}/reset-password?token=${token}`;

  // 로컬 개발(NODE_ENV=development): 실제 메일 대신 재설정 링크를 로그로 남긴다 (SMS 개발 모드와 같은 방식).
  // 운영 발송 경로는 바뀌지 않는다.
  if (process.env.NODE_ENV === "development") {
    logger.info({ email, resetUrl }, "[mail dev mode] 비밀번호 재설정 메일 대신 링크를 로그로 남김");
    return;
  }

  const from = getMailFrom();
  const { error } = await getResendClient().emails.send({
    from,
    to: email,
    subject: "[CareerHub] 비밀번호 재설정 안내",
    html: `<p>아래 링크를 눌러 비밀번호를 재설정해주세요. 이 링크는 1시간 동안 유효합니다.</p><p><a href="${resetUrl}">${resetUrl}</a></p><p>본인이 요청하지 않았다면 이 메일을 무시하셔도 됩니다.</p>`,
  });

  // 이메일 발송 실패해도 사용자에겐 항상 동일하게 응답 (열거 공격 방지) — 서버 로그로만 확인
  if (error) {
    const sandbox = isSandboxSender(from);
    logger.error(
      { err: error, sandbox },
      sandbox ? `password reset email failed to send. ${SANDBOX_SENDER_HINT}` : "password reset email failed to send",
    );
  }
};

export const resetPassword = async (token: string, newPassword: string) => {
  const user = await prisma.user.findUnique({ where: { passwordResetToken: token } });

  if (
    !user ||
    user.deletedAt ||
    !user.passwordResetTokenExpiresAt ||
    user.passwordResetTokenExpiresAt < new Date()
  ) {
    throw new AppError("유효하지 않거나 만료된 링크입니다.", 400);
  }

  const hashedPassword = await bcrypt.hash(newPassword, 10);

  await prisma.user.update({
    where: { id: user.id },
    data: {
      password: hashedPassword,
      passwordResetToken: null,
      passwordResetTokenExpiresAt: null,
      // 비밀번호가 유출돼서 재설정하는 상황일 수 있으므로, 그 전에 발급된
      // refresh token은 새 비밀번호와 무관하게 전부 무효화한다.
      tokenVersion: { increment: 1 },
    },
  });
};

// 아이디(이메일) 찾기: 휴대폰 번호로 6자리 인증번호 발송
export const requestFindEmail = async (phone: string) => {
  const user = await prisma.user.findUnique({ where: { phone } });

  // 등록되지 않은 번호여도 항상 같은 방식으로 동작 (번호 등록 여부 노출 방지)
  if (!user) return;

  const code = crypto.randomInt(100000, 1000000).toString();
  const expiresAt = new Date(Date.now() + PHONE_CODE_TTL_MS);

  await prisma.user.update({
    where: { id: user.id },
    data: {
      phoneVerificationCode: code,
      phoneVerificationCodeExpiresAt: expiresAt,
      phoneVerificationAttempts: 0,
    },
  });

  try {
    await sendSms(phone, `[CareerHub] 아이디 찾기 인증번호는 ${code}입니다. 5분 이내에 입력해주세요.`);
  } catch (err) {
    logger.error({ err }, "find-email SMS failed to send");
  }
};

// 인증번호 확인 후 마스킹 없이 이메일 반환 (휴대폰 소유를 이미 증명했으므로)
// 미등록 번호 / 코드 없음 / 만료 / 불일치 / 시도 횟수 초과 모두 같은 400 응답 (번호 등록 여부 비노출)
export const verifyFindEmail = async (phone: string, code: string) => {
  const user = await prisma.user.findUnique({ where: { phone } });

  if (!user || !user.phoneVerificationCode || !user.phoneVerificationCodeExpiresAt) {
    throw new AppError(INVALID_PHONE_CODE_MESSAGE, 400);
  }

  const clearCode = () =>
    prisma.user.update({
      where: { id: user.id },
      data: {
        phoneVerificationCode: null,
        phoneVerificationCodeExpiresAt: null,
        phoneVerificationAttempts: 0,
      },
    });

  if (user.phoneVerificationCodeExpiresAt < new Date()) {
    await clearCode();
    throw new AppError(INVALID_PHONE_CODE_MESSAGE, 400);
  }

  // 비교 전에 시도 횟수를 원자적으로 먼저 차감한다. 동시 요청이 들어와도
  // 조건(lt: MAX)을 통과한 요청만 비교할 수 있으므로 총 시도가 MAX 를 넘지 않는다.
  const claimed = await prisma.user.updateMany({
    where: {
      id: user.id,
      phoneVerificationCode: user.phoneVerificationCode,
      phoneVerificationAttempts: { lt: MAX_PHONE_CODE_ATTEMPTS },
    },
    data: { phoneVerificationAttempts: { increment: 1 } },
  });

  if (claimed.count === 0) {
    await clearCode();
    throw new AppError(INVALID_PHONE_CODE_MESSAGE, 400);
  }

  if (!isSameCode(user.phoneVerificationCode, code)) {
    // 이번 시도로 최대 횟수에 도달했으면 코드 폐기
    if (user.phoneVerificationAttempts + 1 >= MAX_PHONE_CODE_ATTEMPTS) {
      await clearCode();
    }
    throw new AppError(INVALID_PHONE_CODE_MESSAGE, 400);
  }

  await clearCode();

  return { email: user.email };
};

// 문자열 비교 시간으로 코드 자릿수 일치 여부를 추측할 수 없도록 상수 시간 비교
const isSameCode = (expected: string, actual: string) => {
  const a = Buffer.from(expected);
  const b = Buffer.from(actual);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

// 내 정보 응답에 포함하는 필드 (전화번호·토큰 관련 필드는 제외, 비밀번호는 설정 여부만 hasPassword 로 돌려준다)
const ME_SELECT = {
  id: true,
  email: true,
  name: true,
  nickname: true,
  jobTitle: true,
  experienceLevel: true,
  yearsOfExperience: true,
  interestedStack: true,
  reminderEnabled: true,
  role: true,
  createdAt: true,
  password: true,
} as const;

/** 비밀번호 해시를 빼고 설정 여부(hasPassword)만 남긴다 */
const toMe = <T extends { password: string | null }>({ password, ...rest }: T) => ({
  ...rest,
  hasPassword: password !== null,
});

/** 내 정보 + 현재 약관·방침 동의 상태 (consent.required 면 화면에서 재동의를 받는다) */
export const getMe = async (userId: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: ME_SELECT,
  });
  if (!user) return null;

  return { ...toMe(user), consent: await getConsentStatus(userId) };
};

/** 프로필 수정. 검증된 값 중 허용 필드만 골라 반영한다 (보내지 않은 항목은 그대로) */
export const updateProfile = async (userId: string, dto: UpdateProfileDto) => {
  const data: Prisma.UserUpdateInput = {};
  if (dto.name !== undefined) data.name = dto.name;
  if (dto.nickname !== undefined) data.nickname = dto.nickname;
  if (dto.jobTitle !== undefined) data.jobTitle = dto.jobTitle;
  if (dto.experienceLevel !== undefined) data.experienceLevel = dto.experienceLevel;
  if (dto.yearsOfExperience !== undefined) data.yearsOfExperience = dto.yearsOfExperience;
  if (dto.interestedStack !== undefined) data.interestedStack = dto.interestedStack;
  if (dto.reminderEnabled !== undefined) data.reminderEnabled = dto.reminderEnabled;

  try {
    return toMe(
      await prisma.user.update({
        where: { id: userId },
        data,
        select: ME_SELECT,
      }),
    );
  } catch (error) {
    // 토큰 발급 뒤 계정이 삭제된 경우
    if (isRecordNotFound(error)) {
      throw new AppError(USER_NOT_FOUND_MESSAGE, 404);
    }
    throw error;
  }
};

const findOwnUser = async (userId: string) => {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, password: true } });
  if (!user) throw new AppError(USER_NOT_FOUND_MESSAGE, 404);
  return user;
};

/** 비밀번호가 있는 계정의 비밀번호를 확인한다. 입력이 없거나 틀리면 400 */
const verifyPassword = async (hash: string, password: string | undefined) => {
  if (!password) throw new AppError("비밀번호를 입력해주세요.", 400);
  const isMatch = await bcrypt.compare(password, hash);
  if (!isMatch) throw new AppError(WRONG_PASSWORD_MESSAGE, 400);
};

/**
 * 비밀번호 변경. tokenVersion 을 올려 다른 기기의 리프레시 토큰을 모두 무효화하고,
 * 요청한 기기에서는 로그인이 유지되도록 새 버전으로 토큰을 다시 발급해 돌려준다.
 * 소셜 로그인으로만 가입해 비밀번호가 없는 계정은 현재 비밀번호 확인 없이 새로 설정한다.
 */
export const changePassword = async (userId: string, currentPassword: string | undefined, newPassword: string) => {
  const user = await findOwnUser(userId);
  if (user.password !== null) await verifyPassword(user.password, currentPassword);

  const hashedPassword = await bcrypt.hash(newPassword, 10);

  try {
    const user = await prisma.user.update({
      where: { id: userId },
      data: {
        password: hashedPassword,
        // 변경 전에 요청해 둔 재설정 링크로 다시 바꾸지 못하게 지운다
        passwordResetToken: null,
        passwordResetTokenExpiresAt: null,
        tokenVersion: { increment: 1 },
      },
      select: { id: true, tokenVersion: true },
    });
    return signTokens(user);
  } catch (error) {
    if (isRecordNotFound(error)) throw new AppError(USER_NOT_FOUND_MESSAGE, 404);
    throw error;
  }
};

/**
 * 회원 탈퇴 신청. 본인 확인 뒤 계정을 30일 유예 상태(deletedAt)로 바꾸고 바로 지우지는 않는다.
 * 본인 확인은 비밀번호, 비밀번호가 없는 소셜 가입 계정은 가입 이메일 재입력으로 한다.
 * - tokenVersion 을 올려 모든 리프레시 토큰을 무효화한다 (남은 액세스 토큰은 인증 미들웨어가 막는다)
 * - 휴대폰 번호·인증번호·비밀번호 재설정 링크는 바로 지운다 (복구하면 번호를 다시 인증한다)
 * 유예가 지나면 삭제 작업(accountDeletion.service.ts)이 데이터와 이력서 파일을 지운다.
 */
export const deleteAccount = async (userId: string, confirm: { password?: string; email?: string }) => {
  const user = await findOwnUser(userId);
  if (user.password !== null) {
    await verifyPassword(user.password, confirm.password);
  } else if (!confirm.email || confirm.email.trim().toLowerCase() !== user.email.toLowerCase()) {
    throw new AppError("가입한 이메일이 일치하지 않습니다.", 400);
  }

  const deletedAt = new Date();
  // 이미 탈퇴 신청한 계정이면 바꾸지 않는다 (동시 요청 포함)
  const { count } = await prisma.user.updateMany({
    where: { id: userId, deletedAt: null },
    data: {
      deletedAt,
      phone: null,
      phoneVerificationCode: null,
      phoneVerificationCodeExpiresAt: null,
      phoneVerificationAttempts: 0,
      passwordResetToken: null,
      passwordResetTokenExpiresAt: null,
      tokenVersion: { increment: 1 },
    },
  });
  if (count === 0) throw new AppError(USER_NOT_FOUND_MESSAGE, 404);

  return { deletionScheduledAt: deletionScheduledAt(deletedAt) };
};

/** 복구 확인 화면 정보. 토큰이 없거나 만료·무효, 복구할 수 없는 계정이면 404 */
export const getRestoreInfo = async (restoreToken: string | undefined) => {
  const payload = readRestoreToken(restoreToken);
  const user = payload
    ? await prisma.user.findUnique({
        where: { id: payload.userId },
        select: { email: true, deletedAt: true, tokenVersion: true },
      })
    : null;
  if (!payload || !user?.deletedAt || user.tokenVersion !== payload.tokenVersion || !isWithinGrace(user.deletedAt)) {
    throw new AppError(RESTORE_EXPIRED_MESSAGE, 404);
  }
  return { email: user.email, deletionScheduledAt: deletionScheduledAt(user.deletedAt) };
};

/**
 * 탈퇴 유예 중인 계정 복구 후 로그인. 삭제 작업과 겹치지 않도록 사용자 행을 잠근 뒤
 * 아직 유예 중인지·토큰 발급 뒤 바뀐 것이 없는지 확인한다.
 */
export const restoreAccount = async (restoreToken: string | undefined) => {
  const payload = readRestoreToken(restoreToken);
  if (!payload) throw new AppError(RESTORE_EXPIRED_MESSAGE, 400);

  const user = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ deletedAt: Date | null; tokenVersion: number }[]>`
      SELECT "deletedAt", "tokenVersion" FROM "User" WHERE "id" = ${payload.userId} FOR UPDATE
    `;
    const row = rows[0];
    if (!row?.deletedAt || row.tokenVersion !== payload.tokenVersion || !isWithinGrace(row.deletedAt)) {
      throw new AppError(RESTORE_EXPIRED_MESSAGE, 400);
    }
    // tokenVersion 을 올려 같은 복구 토큰을 다시 쓸 수 없게 한다
    return tx.user.update({
      where: { id: payload.userId },
      data: { deletedAt: null, tokenVersion: { increment: 1 } },
      select: { id: true, email: true, name: true, tokenVersion: true },
    });
  });

  return { ...signTokens(user), user: { id: user.id, email: user.email, name: user.name } };
};

/** 연결된 소셜 로그인 목록 (제공자 쪽 고유 ID 는 내부 대조용이라 돌려주지 않는다) */
export const listOAuthAccounts = (userId: string) =>
  prisma.oAuthAccount.findMany({
    where: { userId },
    select: { provider: true, email: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });

/**
 * 소셜 로그인 연결 해제. 비밀번호가 없는 계정의 마지막 연결은 해제하지 않는다 (로그인 수단이 사라짐).
 * 동시에 두 연결을 해제해 둘 다 지워지지 않도록 사용자 행을 잠근 뒤 남은 연결 수를 센다.
 */
export const unlinkOAuthAccount = async (userId: string, provider: OAuthProvider) => {
  await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ hasPassword: boolean }[]>`
      SELECT ("password" IS NOT NULL) AS "hasPassword" FROM "User" WHERE "id" = ${userId} FOR UPDATE
    `;
    const user = rows[0];
    if (!user) throw new AppError(USER_NOT_FOUND_MESSAGE, 404);

    const accounts = await tx.oAuthAccount.findMany({ where: { userId }, select: { id: true, provider: true } });
    const target = accounts.find((account) => account.provider === provider);
    if (!target) throw new AppError("연결된 소셜 계정이 없습니다.", 404);
    if (!user.hasPassword && accounts.length <= 1) {
      throw new AppError("마지막 로그인 수단은 해제할 수 없습니다. 비밀번호를 먼저 설정해주세요.", 400);
    }

    await tx.oAuthAccount.delete({ where: { id: target.id } });
  });
};
