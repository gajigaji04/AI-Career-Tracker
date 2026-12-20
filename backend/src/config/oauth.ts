import type { OAuthProvider } from "@prisma/client";

/** URL 경로에 쓰는 제공자 이름 */
export const OAUTH_PROVIDER_KEYS = ["google", "github", "kakao"] as const;
export type OAuthProviderKey = (typeof OAUTH_PROVIDER_KEYS)[number];

export const PROVIDER_ENUM: Record<OAuthProviderKey, OAuthProvider> = {
  google: "GOOGLE",
  github: "GITHUB",
  kakao: "KAKAO",
};

export const isOAuthProviderKey = (value: string): value is OAuthProviderKey =>
  (OAUTH_PROVIDER_KEYS as readonly string[]).includes(value);

/**
 * 가짜 제공자(개발·테스트용). OAUTH_MOCK=true 이고 운영이 아닐 때만 켜진다.
 * 켜지면 세 제공자 모두 실제 제공자 대신 로컬 가짜 인증 화면을 쓴다.
 */
export const isOAuthMockEnabled = () => process.env.OAUTH_MOCK === "true" && process.env.NODE_ENV !== "production";

/** 실제 제공자 자격 증명. 값이 없으면 그 제공자는 꺼진다 (Kakao 는 시크릿이 선택) */
export const getProviderCredentials = (provider: OAuthProviderKey) => {
  const prefix = provider.toUpperCase();
  const clientId = process.env[`${prefix}_CLIENT_ID`] ?? "";
  const clientSecret = process.env[`${prefix}_CLIENT_SECRET`] ?? "";
  const configured = provider === "kakao" ? clientId !== "" : clientId !== "" && clientSecret !== "";
  return { clientId, clientSecret, configured };
};

/** 지금 쓸 수 있는 제공자 (가짜 제공자가 켜져 있으면 셋 다) */
export const getEnabledProviders = (): OAuthProviderKey[] =>
  isOAuthMockEnabled() ? [...OAUTH_PROVIDER_KEYS] : OAUTH_PROVIDER_KEYS.filter((p) => getProviderCredentials(p).configured);

/**
 * 제공자가 돌아올 콜백 주소의 앞부분 (브라우저 기준 백엔드 주소).
 * 로컬은 http://localhost:3000, 운영은 Nginx 프리픽스를 포함한 https://<도메인>/api
 */
export const getOAuthRedirectBase = () => (process.env.OAUTH_REDIRECT_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");

export const getCallbackUrl = (provider: OAuthProviderKey) => `${getOAuthRedirectBase()}/auth/oauth/${provider}/callback`;

/** 로그인·가입 결과를 보여 줄 프론트 주소 */
export const getFrontendUrl = () => (process.env.FRONTEND_URL ?? "http://localhost:5173").replace(/\/$/, "");
