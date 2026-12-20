import crypto from "crypto";
import jwt from "jsonwebtoken";
import { Prisma } from "@prisma/client";
import type { OAuthProvider } from "@prisma/client";
import { prisma } from "../../prisma/prisma";
import { AppError } from "../../errors/AppError";
import { logger } from "../../config/logger";
import { PROVIDER_ENUM } from "../../config/oauth";
import type { OAuthProviderKey } from "../../config/oauth";
import { PENDING_DELETION_EMAIL_MESSAGE, signTokens } from "../auth.service";
import { isWithinGrace, signRestoreToken } from "../accountDeletion.service";
import { currentConsentRows } from "../consent.service";
import { OAuthProviderError, getOAuthAdapter } from "./providers";
import type { OAuthProfile } from "./providers";

export const STATE_TTL_SECONDS = 10 * 60;
export const PENDING_SIGNUP_TTL_SECONDS = 15 * 60;

const STATE_AUDIENCE = "careerhub-oauth-state";
const SIGNUP_AUDIENCE = "careerhub-oauth-signup";

/**
 * state·가입 대기 토큰 서명 키. 액세스 토큰 키(JWT_SECRET)에서 따로 파생해,
 * 이 토큰을 액세스 토큰 자리에 넣어도 인증 미들웨어에서 서명 검증에 실패하게 한다.
 */
const oauthSigningKey = () => crypto.createHmac("sha256", process.env.JWT_SECRET!).update("careerhub-oauth").digest();

/** 로그인 화면에 돌려줄 실패 코드 (프론트가 안내 문구로 바꾼다) */
export type OAuthErrorCode =
  | "invalid_state"
  | "cancelled"
  | "unavailable"
  | "provider_error"
  | "email_unverified"
  | "already_linked"
  // 탈퇴 유예 중인 계정과 같은 이메일이라 자동 연결하지 않음 (기존 계정으로 로그인해 복구하도록 안내)
  | "pending_deletion";

type Tokens = ReturnType<typeof signTokens>;

export type OAuthCallbackResult =
  | { kind: "login"; tokens: Tokens }
  | { kind: "signup"; pendingToken: string }
  // 연결된 계정이 탈퇴 유예 중: 로그인 대신 복구 확인으로 보낸다
  | { kind: "restore"; restoreToken: string }
  | { kind: "error"; code: OAuthErrorCode };

/** 인증 시작: 제공자 인증 주소와, 콜백에서 대조할 state 를 담은 서명 토큰(쿠키로 보관) */
export const createAuthorization = (provider: OAuthProviderKey) => {
  const adapter = getOAuthAdapter(provider);
  if (!adapter) throw new AppError("사용할 수 없는 로그인 방식입니다.", 404);

  const state = crypto.randomBytes(32).toString("base64url");
  const stateToken = jwt.sign({ state, provider }, oauthSigningKey(), {
    audience: STATE_AUDIENCE,
    expiresIn: STATE_TTL_SECONDS,
  });
  return { url: adapter.authorizeUrl(state), stateToken };
};

const isSameState = (expected: string, actual: string) => {
  const a = Buffer.from(expected);
  const b = Buffer.from(actual);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

/** 쿠키의 state 토큰이 유효하고, 이 제공자로 시작했고, 돌아온 state 와 같은지 */
const isValidState = (provider: OAuthProviderKey, state: string | undefined, stateToken: string | undefined) => {
  if (!state || !stateToken) return false;
  try {
    const payload = jwt.verify(stateToken, oauthSigningKey(), { audience: STATE_AUDIENCE }) as {
      state?: unknown;
      provider?: unknown;
    };
    return payload.provider === provider && typeof payload.state === "string" && isSameState(payload.state, state);
  } catch {
    return false;
  }
};

const login = (user: { id: string; tokenVersion: number }): OAuthCallbackResult => ({
  kind: "login",
  tokens: signTokens(user),
});

const findLinkedUser = async (provider: OAuthProvider, providerAccountId: string) => {
  const account = await prisma.oAuthAccount.findUnique({
    where: { provider_providerAccountId: { provider, providerAccountId } },
    select: { user: { select: { id: true, tokenVersion: true, deletedAt: true } } },
  });
  return account?.user ?? null;
};

/**
 * 제공자 프로필로 로그인·자동 연결·가입 대기를 정한다.
 * 1) 이미 연결된 제공자 계정 → 로그인 (탈퇴 유예 중이면 복구 확인, 유예가 지났으면 거부)
 * 2) 제공자가 확인한 이메일과 같은 기존 계정 → 연결 후 로그인 (확인되지 않은 이메일은 연결하지 않는다)
 * 3) 확인된 이메일이고 기존 계정 없음 → 가입 대기 (닉네임·약관 동의를 받아 완료)
 * 2)·3) 에서 같은 이메일의 계정이 탈퇴 유예 중이면 연결·가입하지 않는다 (pending_deletion)
 */
export const resolveProfile = async (provider: OAuthProvider, profile: OAuthProfile): Promise<OAuthCallbackResult> => {
  const linked = await findLinkedUser(provider, profile.providerAccountId);
  if (linked) {
    if (!linked.deletedAt) return login(linked);
    if (!isWithinGrace(linked.deletedAt)) return { kind: "error", code: "pending_deletion" };
    return { kind: "restore", restoreToken: signRestoreToken(linked) };
  }

  if (!profile.email || !profile.emailVerified) return { kind: "error", code: "email_unverified" };
  const email = profile.email.trim();

  const existing = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: { id: true, tokenVersion: true, deletedAt: true },
  });

  if (existing?.deletedAt) return { kind: "error", code: "pending_deletion" };

  if (existing) {
    try {
      await prisma.oAuthAccount.create({
        data: { provider, providerAccountId: profile.providerAccountId, email, userId: existing.id },
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
      // 같은 제공자 계정의 동시 콜백이 먼저 연결했으면 그대로 로그인,
      // 이 사용자에게 같은 제공자의 다른 계정이 이미 연결돼 있으면 거부
      const raced = await findLinkedUser(provider, profile.providerAccountId);
      if (raced?.id === existing.id && !raced.deletedAt) return login(raced);
      return { kind: "error", code: "already_linked" };
    }
    return login(existing);
  }

  const pendingToken = jwt.sign(
    { provider, providerAccountId: profile.providerAccountId, email, name: profile.name },
    oauthSigningKey(),
    { audience: SIGNUP_AUDIENCE, expiresIn: PENDING_SIGNUP_TTL_SECONDS },
  );
  return { kind: "signup", pendingToken };
};

interface CallbackInput {
  provider: OAuthProviderKey;
  code: string | undefined;
  state: string | undefined;
  stateToken: string | undefined;
  /** 사용자가 제공자 화면에서 거부했을 때 제공자가 넘기는 error 값 */
  providerError: string | undefined;
}

export const handleCallback = async ({
  provider,
  code,
  state,
  stateToken,
  providerError,
}: CallbackInput): Promise<OAuthCallbackResult> => {
  // state 를 가장 먼저 확인한다 (다른 사람이 시작한 인증 결과를 이 브라우저에 붙이는 요청 차단)
  if (!isValidState(provider, state, stateToken)) return { kind: "error", code: "invalid_state" };
  if (providerError) return { kind: "error", code: "cancelled" };
  if (!code) return { kind: "error", code: "provider_error" };

  const adapter = getOAuthAdapter(provider);
  if (!adapter) return { kind: "error", code: "unavailable" };

  let profile: OAuthProfile;
  try {
    profile = await adapter.fetchProfile(code);
  } catch (error) {
    if (!(error instanceof OAuthProviderError)) throw error;
    logger.warn({ provider, err: error.message }, "oauth provider request failed");
    return { kind: "error", code: "provider_error" };
  }

  return resolveProfile(PROVIDER_ENUM[provider], profile);
};

interface PendingSignup {
  provider: OAuthProvider;
  providerAccountId: string;
  email: string;
  name: string | null;
}

/** 가입 대기 토큰을 읽는다. 없거나 만료·위조면 null */
export const readPendingSignup = (token: string | undefined): PendingSignup | null => {
  if (!token) return null;
  try {
    const payload = jwt.verify(token, oauthSigningKey(), { audience: SIGNUP_AUDIENCE }) as Partial<PendingSignup>;
    if (
      typeof payload.provider !== "string" ||
      !(Object.values(PROVIDER_ENUM) as string[]).includes(payload.provider) ||
      typeof payload.providerAccountId !== "string" ||
      typeof payload.email !== "string"
    ) {
      return null;
    }
    return {
      provider: payload.provider,
      providerAccountId: payload.providerAccountId,
      email: payload.email,
      name: typeof payload.name === "string" ? payload.name : null,
    };
  } catch {
    return null;
  }
};

const SIGNUP_EXPIRED_MESSAGE = "가입 정보가 만료되었습니다. 소셜 로그인을 다시 시도해주세요.";
const SIGNUP_CONFLICT_MESSAGE = "이미 가입된 이메일이거나 연결된 소셜 계정입니다. 로그인해주세요.";

/** 소셜 가입 완료: 비밀번호 없는 사용자 + 제공자 연결 + 현재 버전 약관 동의를 한 번에 만든다 */
export const completeSignup = async (
  token: string | undefined,
  dto: { name: string; nickname: string },
): Promise<Tokens & { user: { id: string; email: string; name: string } }> => {
  const pending = readPendingSignup(token);
  if (!pending) throw new AppError(SIGNUP_EXPIRED_MESSAGE, 400);

  // 가입 대기 중에 같은 이메일로 다른 가입이 끝난 경우 (대소문자만 다른 이메일 포함)
  const existing = await prisma.user.findFirst({
    where: { email: { equals: pending.email, mode: "insensitive" } },
    select: { id: true, deletedAt: true },
  });
  if (existing) throw new AppError(existing.deletedAt ? PENDING_DELETION_EMAIL_MESSAGE : SIGNUP_CONFLICT_MESSAGE, 409);

  try {
    const user = await prisma.user.create({
      data: {
        email: pending.email,
        password: null,
        name: dto.name,
        nickname: dto.nickname,
        consents: { create: currentConsentRows() },
        oauthAccounts: {
          create: { provider: pending.provider, providerAccountId: pending.providerAccountId, email: pending.email },
        },
      },
      select: { id: true, email: true, name: true, tokenVersion: true },
    });
    return { ...signTokens(user), user: { id: user.id, email: user.email, name: user.name } };
  } catch (error) {
    // 같은 가입 대기 토큰으로 동시에 완료하거나, 그 사이 같은 이메일·제공자 계정이 생긴 경우
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError(SIGNUP_CONFLICT_MESSAGE, 409);
    }
    throw error;
  }
};
