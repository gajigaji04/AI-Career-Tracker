import { api, API_URL } from "./axios";
import type { ApiMessage, ApiResponse } from "../types/api";
import type { AuthUser } from "./auth";

/** URL 경로에 쓰는 제공자 이름 (서버 config/oauth.ts 와 같다) */
export type OAuthProviderKey = "google" | "github" | "kakao";
/** 서버가 저장·응답하는 제공자 값 */
export type OAuthProviderCode = "GOOGLE" | "GITHUB" | "KAKAO";

export const OAUTH_PROVIDER_KEYS: OAuthProviderKey[] = ["google", "github", "kakao"];

export const OAUTH_PROVIDER_LABELS: Record<OAuthProviderKey, string> = {
  google: "Google",
  github: "GitHub",
  kakao: "카카오",
};

export const toProviderKey = (code: OAuthProviderCode) => code.toLowerCase() as OAuthProviderKey;

export type OAuthProviders = {
  providers: OAuthProviderKey[];
  /** 개발용 가짜 제공자가 켜져 있으면 true (버튼 옆에 개발용임을 표시) */
  mock: boolean;
};

export type PendingOAuthSignup = {
  provider: OAuthProviderCode;
  email: string;
  name: string | null;
};

export type OAuthAccount = {
  provider: OAuthProviderCode;
  email: string | null;
  createdAt: string;
};

export type CompleteOAuthSignupInput = {
  name: string;
  nickname: string;
  agreeTerms: true;
  agreePrivacy: true;
};

/**
 * 소셜 로그인 시작 주소. fetch 가 아니라 브라우저 이동으로 연다
 * (서버가 state 쿠키를 심고 제공자 화면으로 302 이동시킨다).
 */
export const oauthStartUrl = (provider: OAuthProviderKey) => `${API_URL}/auth/oauth/${provider}`;

export const getOAuthProviders = async () => {
  const response = await api.get<ApiResponse<OAuthProviders>>("/auth/oauth/providers");
  return response.data;
};

/** 콜백에서 새 사용자로 확인된 뒤의 가입 대기 정보 (서버 쿠키, 15분) */
export const getPendingOAuthSignup = async () => {
  const response = await api.get<ApiResponse<PendingOAuthSignup>>("/auth/oauth/pending");
  return response.data;
};

export const completeOAuthSignup = async (data: CompleteOAuthSignupInput) => {
  const response = await api.post<ApiResponse<{ user: AuthUser }>>("/auth/oauth/complete", data);
  return response.data;
};

export const getOAuthAccounts = async () => {
  const response = await api.get<ApiResponse<OAuthAccount[]>>("/auth/me/oauth-accounts");
  return response.data;
};

export const unlinkOAuthAccount = async (provider: OAuthProviderKey) => {
  const response = await api.delete<ApiMessage>(`/auth/me/oauth-accounts/${provider}`);
  return response.data;
};

/** 로그인 화면 ?oauthError= 코드 → 안내 문구 (서버 oauth.service.ts 의 OAuthErrorCode) */
export const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  invalid_state: "로그인 요청이 만료되었거나 올바르지 않습니다. 다시 시도해주세요.",
  cancelled: "소셜 로그인을 취소했습니다.",
  unavailable: "지금은 사용할 수 없는 로그인 방식입니다.",
  provider_error: "소셜 로그인 서비스와 통신하지 못했습니다. 잠시 후 다시 시도해주세요.",
  email_unverified: "소셜 계정의 이메일이 확인되지 않아 로그인할 수 없습니다. 이메일 인증 후 다시 시도해주세요.",
  already_linked: "이 계정에는 같은 서비스의 다른 소셜 계정이 이미 연결되어 있습니다.",
  pending_deletion:
    "탈퇴 처리 중인 계정의 이메일입니다. 30일 안에 기존 계정으로 로그인하면 계정을 복구할 수 있습니다.",
};

export const oauthErrorMessage = (code: string | null) =>
  code ? (OAUTH_ERROR_MESSAGES[code] ?? "소셜 로그인에 실패했습니다. 다시 시도해주세요.") : null;
