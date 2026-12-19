import { Request, Response } from "express";
import jwt from "jsonwebtoken";
import * as authService from "../services/auth.service";
import { AuthRequest } from "../middlewares/auth.middleware";
import { agreeToCurrentConsents } from "../services/consent.service";
import { exportUserData } from "../services/dataExport.service";
import { PROVIDER_ENUM, isOAuthProviderKey } from "../config/oauth";
import { AppError } from "../errors/AppError";

const ACCESS_COOKIE_OPTS = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  maxAge: 60 * 60 * 1000,
};

const REFRESH_COOKIE_OPTS = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  maxAge: 30 * 24 * 60 * 60 * 1000,
};

/** 로그인 토큰 쿠키 발급 (비밀번호 로그인·소셜 로그인 공용) */
export const setAuthCookies = (res: Response, tokens: { accessToken: string; refreshToken: string }) => {
  res.cookie("accessToken", tokens.accessToken, ACCESS_COOKIE_OPTS);
  res.cookie("refreshToken", tokens.refreshToken, REFRESH_COOKIE_OPTS);
};

const clearAuthCookies = (res: Response) => {
  res.clearCookie("accessToken", { httpOnly: true, sameSite: "lax" });
  res.clearCookie("refreshToken", { httpOnly: true, sameSite: "lax" });
};

export const register = async (req: Request, res: Response) => {
  const user = await authService.register(req.body);

  res.status(201).json({
    success: true,
    data: user,
  });
};

export const login = async (req: Request, res: Response) => {
  const { email, password } = req.body;

  const { accessToken, refreshToken, user } = await authService.login(email, password);

  res.cookie("accessToken", accessToken, ACCESS_COOKIE_OPTS);
  res.cookie("refreshToken", refreshToken, REFRESH_COOKIE_OPTS);

  res.status(200).json({
    success: true,
    data: { user },
  });
};

export const refresh = async (req: Request, res: Response) => {
  const refreshToken = req.cookies.refreshToken as string | undefined;

  if (!refreshToken) {
    res.status(400).json({
      success: false,
      message: "리프레시 토큰이 없습니다.",
    });
    return;
  }

  const { accessToken } = await authService.refreshAccessToken(refreshToken);

  res.cookie("accessToken", accessToken, ACCESS_COOKIE_OPTS);

  res.status(200).json({ success: true });
};

export const logout = async (req: Request, res: Response) => {
  const refreshToken = req.cookies.refreshToken as string | undefined;

  if (refreshToken) {
    try {
      // 만료된 리프레시 토큰이라도(서명은 유효) 무효화는 시도한다
      const { userId } = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET!, {
        ignoreExpiration: true,
      }) as { userId: string };

      await authService.revokeRefreshTokens(userId);
    } catch {
      // 위조된 토큰이면 무효화할 대상이 없으므로 그냥 쿠키만 지우고 넘어감
    }
  }

  clearAuthCookies(res);
  res.status(200).json({ success: true });
};

export const forgotPassword = async (req: Request, res: Response) => {
  await authService.requestPasswordReset(req.body.email as string);

  res.status(200).json({
    success: true,
    message: "입력하신 이메일이 가입되어 있다면, 비밀번호 재설정 링크를 발송했습니다.",
  });
};

export const resetPassword = async (req: Request, res: Response) => {
  await authService.resetPassword(req.body.token as string, req.body.password as string);

  res.status(200).json({ success: true, message: "비밀번호가 재설정되었습니다." });
};

export const requestFindEmail = async (req: Request, res: Response) => {
  await authService.requestFindEmail(req.body.phone as string);

  res.status(200).json({
    success: true,
    message: "입력하신 번호가 가입되어 있다면, 인증번호를 발송했습니다.",
  });
};

export const verifyFindEmail = async (req: Request, res: Response) => {
  const { email } = await authService.verifyFindEmail(
    req.body.phone as string,
    req.body.code as string,
  );

  res.status(200).json({ success: true, data: { email } });
};

export const getMe = async (req: AuthRequest, res: Response) => {
  const user = await authService.getMe(req.userId!);

  res.status(200).json({
    success: true,
    data: user,
  });
};

/** 현재 버전 약관·방침 재동의 */
export const agreeConsents = async (req: AuthRequest, res: Response) => {
  const consent = await agreeToCurrentConsents(req.userId!);

  res.status(200).json({ success: true, data: consent });
};

/** 내 데이터 내보내기: JSON 파일로 내려받는다 */
export const exportMe = async (req: AuthRequest, res: Response) => {
  const data = await exportUserData(req.userId!);
  const date = data.exportedAt.slice(0, 10).replaceAll("-", "");

  res.setHeader("Content-Disposition", `attachment; filename="careerhub-export-${date}.json"`);
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json(data);
};

export const updateMe = async (req: AuthRequest, res: Response) => {
  const user = await authService.updateProfile(req.userId!, req.body);

  res.status(200).json({ success: true, data: user });
};

export const changePassword = async (req: AuthRequest, res: Response) => {
  const { accessToken, refreshToken } = await authService.changePassword(
    req.userId!,
    req.body.currentPassword as string | undefined,
    req.body.newPassword as string,
  );

  // 다른 기기의 세션은 끊기고, 이 기기는 새 토큰으로 로그인 유지
  res.cookie("accessToken", accessToken, ACCESS_COOKIE_OPTS);
  res.cookie("refreshToken", refreshToken, REFRESH_COOKIE_OPTS);
  res.status(200).json({ success: true, message: "비밀번호를 저장했습니다." });
};

export const deleteMe = async (req: AuthRequest, res: Response) => {
  await authService.deleteAccount(req.userId!, req.body as { password?: string; email?: string });

  clearAuthCookies(res);
  res.status(200).json({ success: true, message: "회원 탈퇴가 완료되었습니다." });
};

/** 연결된 소셜 로그인 목록 */
export const listOAuthAccounts = async (req: AuthRequest, res: Response) => {
  const accounts = await authService.listOAuthAccounts(req.userId!);

  res.status(200).json({ success: true, data: accounts });
};

/** 소셜 로그인 연결 해제 (경로의 제공자는 google·github·kakao) */
export const unlinkOAuthAccount = async (req: AuthRequest, res: Response) => {
  const provider = String(req.params.provider);
  if (!isOAuthProviderKey(provider)) throw new AppError("연결된 소셜 계정이 없습니다.", 404);

  await authService.unlinkOAuthAccount(req.userId!, PROVIDER_ENUM[provider]);
  res.status(200).json({ success: true, message: "소셜 로그인 연결을 해제했습니다." });
};
