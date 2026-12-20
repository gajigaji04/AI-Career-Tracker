import { Request, Response } from "express";
import { setAuthCookies, setRestoreCookie } from "./auth.controller";
import { AppError } from "../errors/AppError";
import {
  getCallbackUrl,
  getEnabledProviders,
  getFrontendUrl,
  isOAuthMockEnabled,
  isOAuthProviderKey,
} from "../config/oauth";
import {
  PENDING_SIGNUP_TTL_SECONDS,
  STATE_TTL_SECONDS,
  completeSignup,
  createAuthorization,
  handleCallback,
  readPendingSignup,
} from "../services/oauth/oauth.service";
import { encodeMockCode } from "../services/oauth/providers";

const STATE_COOKIE = "oauthState";
const SIGNUP_COOKIE = "oauthSignup";

// 제공자에서 돌아오는 요청은 다른 사이트에서 시작된 최상위 GET 이동이라 sameSite=lax 쿠키가 함께 온다.
// path 를 "/" 로 두는 이유: 콜백(/auth/oauth/<제공자>/callback)과 가입 완료(/auth/oauth/complete)가 같은 쿠키를 읽는다
const oauthCookieOptions = (maxAgeSeconds: number) => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  maxAge: maxAgeSeconds * 1000,
  path: "/",
});

const clearOAuthCookie = (res: Response, name: string) => {
  res.clearCookie(name, { httpOnly: true, sameSite: "lax", path: "/" });
};

/** Express 5 의 req.query 값은 배열일 수 있으므로 문자열 하나만 받는다 */
const queryString = (value: unknown) => (typeof value === "string" && value !== "" ? value : undefined);

/** 켜진 소셜 로그인 제공자 목록 (로그인 화면 버튼용) */
export const listProviders = (_req: Request, res: Response) => {
  res.status(200).json({ success: true, data: { providers: getEnabledProviders(), mock: isOAuthMockEnabled() } });
};

/** 인증 시작: state 쿠키를 심고 제공자 인증 화면으로 보낸다 */
export const start = (req: Request, res: Response) => {
  const provider = String(req.params.provider);
  if (!isOAuthProviderKey(provider)) throw new AppError("사용할 수 없는 로그인 방식입니다.", 404);

  const { url, stateToken } = createAuthorization(provider);
  res.cookie(STATE_COOKIE, stateToken, oauthCookieOptions(STATE_TTL_SECONDS));
  res.redirect(302, url);
};

/** 제공자 콜백: 결과에 따라 로그인 완료·가입 화면·로그인 화면(오류)으로 보낸다 */
export const callback = async (req: Request, res: Response) => {
  const frontend = getFrontendUrl();
  const provider = String(req.params.provider);
  // state 는 한 번만 쓴다
  const stateToken = req.cookies?.[STATE_COOKIE] as string | undefined;
  clearOAuthCookie(res, STATE_COOKIE);

  if (!isOAuthProviderKey(provider)) {
    res.redirect(302, `${frontend}/login?oauthError=unavailable`);
    return;
  }

  const result = await handleCallback({
    provider,
    code: queryString(req.query.code),
    state: queryString(req.query.state),
    stateToken,
    providerError: queryString(req.query.error),
  });

  if (result.kind === "login") {
    clearOAuthCookie(res, SIGNUP_COOKIE);
    setAuthCookies(res, result.tokens);
    res.redirect(302, `${frontend}/oauth/callback`);
    return;
  }
  if (result.kind === "restore") {
    clearOAuthCookie(res, SIGNUP_COOKIE);
    setRestoreCookie(res, result.restoreToken);
    res.redirect(302, `${frontend}/account/restore`);
    return;
  }
  if (result.kind === "signup") {
    res.cookie(SIGNUP_COOKIE, result.pendingToken, oauthCookieOptions(PENDING_SIGNUP_TTL_SECONDS));
    res.redirect(302, `${frontend}/oauth/signup`);
    return;
  }
  res.redirect(302, `${frontend}/login?oauthError=${result.code}`);
};

/** 가입 대기 정보 (가입 화면에 이메일·제공자·이름을 미리 보여 준다) */
export const getPending = (req: Request, res: Response) => {
  const pending = readPendingSignup(req.cookies?.[SIGNUP_COOKIE] as string | undefined);
  if (!pending) throw new AppError("진행 중인 소셜 가입이 없습니다. 소셜 로그인을 다시 시도해주세요.", 404);

  res.status(200).json({
    success: true,
    data: { provider: pending.provider, email: pending.email, name: pending.name },
  });
};

/** 소셜 가입 완료: 닉네임·약관 동의를 받아 계정을 만들고 로그인시킨다 */
export const complete = async (req: Request, res: Response) => {
  const { accessToken, refreshToken, user } = await completeSignup(req.cookies?.[SIGNUP_COOKIE] as string | undefined, {
    name: req.body.name as string,
    nickname: req.body.nickname as string,
  });

  clearOAuthCookie(res, SIGNUP_COOKIE);
  setAuthCookies(res, { accessToken, refreshToken });
  res.status(201).json({ success: true, data: { user } });
};

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

const assertMockEnabled = () => {
  if (!isOAuthMockEnabled()) throw new AppError("찾을 수 없는 경로입니다.", 404);
};

/**
 * 가짜 제공자 인증 화면 (OAUTH_MOCK=true, 운영 제외). 실제 제공자 화면 대신
 * 제공자 계정 ID·이메일·이메일 확인 여부를 직접 골라 로그인 흐름을 확인한다.
 */
export const mockAuthorize = (req: Request, res: Response) => {
  assertMockEnabled();
  const provider = queryString(req.query.provider) ?? "";
  const state = queryString(req.query.state) ?? "";
  if (!isOAuthProviderKey(provider)) throw new AppError("사용할 수 없는 로그인 방식입니다.", 404);

  const p = escapeHtml(provider);
  const s = escapeHtml(state);
  res.status(200).type("html").send(`<!DOCTYPE html>
<html lang="ko">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>가짜 ${p} 로그인</title></head>
<body>
<main>
<h1>가짜 ${p} 로그인 (개발용)</h1>
<p>실제 ${p} 계정이 아닙니다. 아래 값이 제공자가 돌려주는 사용자 정보로 쓰입니다.</p>
<form method="get" action="approve">
<input type="hidden" name="provider" value="${p}">
<input type="hidden" name="state" value="${s}">
<p><label>제공자 계정 ID <input name="providerAccountId" value="mock-${p}-user" required></label></p>
<p><label>이메일 <input name="email" type="email" value="mock.${p}@example.com"></label></p>
<p><label><input name="emailVerified" type="checkbox" value="true" checked> 제공자가 확인한 이메일</label></p>
<p><label>이름 <input name="name" value="가짜 ${p} 사용자"></label></p>
<p><button type="submit">로그인</button> <button type="submit" name="deny" value="1">취소</button></p>
</form>
</main>
</body>
</html>`);
};

/** 가짜 인증 화면 제출: 고른 프로필을 가짜 인가 코드로 만들어 콜백으로 보낸다 */
export const mockApprove = (req: Request, res: Response) => {
  assertMockEnabled();
  const provider = queryString(req.query.provider) ?? "";
  if (!isOAuthProviderKey(provider)) throw new AppError("사용할 수 없는 로그인 방식입니다.", 404);

  const params = new URLSearchParams({ state: queryString(req.query.state) ?? "" });
  if (queryString(req.query.deny)) {
    params.set("error", "access_denied");
  } else {
    params.set(
      "code",
      encodeMockCode({
        providerAccountId: queryString(req.query.providerAccountId) ?? "",
        email: queryString(req.query.email) ?? null,
        emailVerified: req.query.emailVerified === "true",
        name: queryString(req.query.name) ?? null,
      }),
    );
  }
  res.redirect(302, `${getCallbackUrl(provider)}?${params.toString()}`);
};
