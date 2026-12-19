import { getCallbackUrl, getOAuthRedirectBase, getProviderCredentials, isOAuthMockEnabled } from "../../config/oauth";
import type { OAuthProviderKey } from "../../config/oauth";

/** 제공자에게서 받은 사용자 정보 (제공자마다 다른 응답을 이 모양으로 맞춘다) */
export interface OAuthProfile {
  providerAccountId: string;
  email: string | null;
  /** 제공자가 이메일 소유를 확인했는지. false 면 기존 계정 연결·새 가입 모두 거부한다 */
  emailVerified: boolean;
  name: string | null;
}

export interface OAuthAdapter {
  authorizeUrl(state: string): string;
  /** 인가 코드로 토큰을 받고 사용자 정보를 돌려준다. 실패하면 OAuthProviderError */
  fetchProfile(code: string): Promise<OAuthProfile>;
}

export class OAuthProviderError extends Error {}

const TIMEOUT_MS = 10_000;

const requestJson = async <T>(url: string, init: RequestInit): Promise<T> => {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    throw new OAuthProviderError(`request failed: ${url} (${(error as Error).message})`);
  }
  if (!response.ok) throw new OAuthProviderError(`unexpected status ${response.status}: ${url}`);
  return (await response.json()) as T;
};

const form = (values: Record<string, string>) => new URLSearchParams(values).toString();

const exchangeCode = async (tokenUrl: string, body: Record<string, string>) => {
  const token = await requestJson<{ access_token?: string }>(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: form(body),
  });
  if (!token.access_token) throw new OAuthProviderError(`no access_token: ${tokenUrl}`);
  return token.access_token;
};

// ─── 실제 제공자 (클라이언트 ID·시크릿 환경 변수가 있을 때만 사용, 실제 호출은 앱 등록 후 검증) ───

const googleAdapter = (): OAuthAdapter => {
  const { clientId, clientSecret } = getProviderCredentials("google");
  const redirectUri = getCallbackUrl("google");
  return {
    authorizeUrl: (state) =>
      `https://accounts.google.com/o/oauth2/v2/auth?${form({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: "openid email profile",
        state,
      })}`,
    fetchProfile: async (code) => {
      const accessToken = await exchangeCode("https://oauth2.googleapis.com/token", {
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      });
      const user = await requestJson<{ sub?: string; email?: string; email_verified?: boolean; name?: string }>(
        "https://openidconnect.googleapis.com/v1/userinfo",
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      if (!user.sub) throw new OAuthProviderError("google: no sub");
      return {
        providerAccountId: user.sub,
        email: user.email ?? null,
        emailVerified: user.email_verified === true,
        name: user.name ?? null,
      };
    },
  };
};

const githubAdapter = (): OAuthAdapter => {
  const { clientId, clientSecret } = getProviderCredentials("github");
  const redirectUri = getCallbackUrl("github");
  const apiHeaders = (token: string) => ({
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "careerhub",
  });
  return {
    authorizeUrl: (state) =>
      `https://github.com/login/oauth/authorize?${form({
        client_id: clientId,
        redirect_uri: redirectUri,
        scope: "read:user user:email",
        state,
      })}`,
    fetchProfile: async (code) => {
      const accessToken = await exchangeCode("https://github.com/login/oauth/access_token", {
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
      });
      const user = await requestJson<{ id?: number; name?: string | null; login?: string }>("https://api.github.com/user", {
        headers: apiHeaders(accessToken),
      });
      if (user.id === undefined) throw new OAuthProviderError("github: no id");
      // 프로필의 email 은 공개 설정에 따라 비어 있고 인증 여부도 없으므로 이메일 목록에서 대표·인증 이메일을 고른다
      const emails = await requestJson<{ email: string; primary: boolean; verified: boolean }[]>(
        "https://api.github.com/user/emails",
        { headers: apiHeaders(accessToken) },
      );
      const primary = emails.find((e) => e.primary) ?? null;
      return {
        providerAccountId: String(user.id),
        email: primary?.email ?? null,
        emailVerified: primary?.verified === true,
        name: user.name ?? user.login ?? null,
      };
    },
  };
};

const kakaoAdapter = (): OAuthAdapter => {
  const { clientId, clientSecret } = getProviderCredentials("kakao");
  const redirectUri = getCallbackUrl("kakao");
  return {
    authorizeUrl: (state) =>
      `https://kauth.kakao.com/oauth/authorize?${form({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        state,
      })}`,
    fetchProfile: async (code) => {
      const accessToken = await exchangeCode("https://kauth.kakao.com/oauth/token", {
        grant_type: "authorization_code",
        client_id: clientId,
        redirect_uri: redirectUri,
        code,
        ...(clientSecret ? { client_secret: clientSecret } : {}),
      });
      const user = await requestJson<{
        id?: number;
        kakao_account?: {
          email?: string;
          is_email_valid?: boolean;
          is_email_verified?: boolean;
          profile?: { nickname?: string };
        };
      }>("https://kapi.kakao.com/v2/user/me", { headers: { Authorization: `Bearer ${accessToken}` } });
      if (user.id === undefined) throw new OAuthProviderError("kakao: no id");
      const account = user.kakao_account ?? {};
      return {
        providerAccountId: String(user.id),
        email: account.email ?? null,
        // 카카오는 이메일이 유효하고(is_email_valid) 인증된(is_email_verified) 경우만 소유 확인으로 본다
        emailVerified: account.is_email_valid === true && account.is_email_verified === true,
        name: account.profile?.nickname ?? null,
      };
    },
  };
};

// ─── 가짜 제공자 (OAUTH_MOCK=true, 운영 제외) ───

/** 가짜 인가 코드: 가짜 인증 화면에서 고른 프로필을 그대로 담는다 */
export const encodeMockCode = (profile: OAuthProfile) => Buffer.from(JSON.stringify(profile)).toString("base64url");

const decodeMockCode = (code: string): OAuthProfile => {
  try {
    const value = JSON.parse(Buffer.from(code, "base64url").toString("utf8")) as Partial<OAuthProfile>;
    if (typeof value.providerAccountId !== "string" || value.providerAccountId === "") throw new Error("no id");
    return {
      providerAccountId: value.providerAccountId,
      email: typeof value.email === "string" && value.email !== "" ? value.email : null,
      emailVerified: value.emailVerified === true,
      name: typeof value.name === "string" && value.name !== "" ? value.name : null,
    };
  } catch {
    throw new OAuthProviderError("mock: invalid code");
  }
};

const mockAdapter = (provider: OAuthProviderKey): OAuthAdapter => ({
  authorizeUrl: (state) =>
    `${getOAuthRedirectBase()}/auth/oauth/mock/authorize?${form({ provider, state })}`,
  fetchProfile: async (code) => decodeMockCode(code),
});

const REAL_ADAPTERS: Record<OAuthProviderKey, () => OAuthAdapter> = {
  google: googleAdapter,
  github: githubAdapter,
  kakao: kakaoAdapter,
};

/** 제공자 어댑터. 꺼진 제공자면 null */
export const getOAuthAdapter = (provider: OAuthProviderKey): OAuthAdapter | null => {
  if (isOAuthMockEnabled()) return mockAdapter(provider);
  return getProviderCredentials(provider).configured ? REAL_ADAPTERS[provider]() : null;
};
