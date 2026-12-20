import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { getEnabledProviders, getCallbackUrl, isOAuthMockEnabled } from "../config/oauth";
import { OAuthProviderError, encodeMockCode, getOAuthAdapter } from "../services/oauth/providers";

// 실제 제공자 어댑터는 fetch 를 가짜로 바꿔 요청 형식·응답 매핑만 확인한다 (실제 호출은 앱 등록 후 검증)
const OAUTH_ENV = [
  "OAUTH_MOCK",
  "NODE_ENV",
  "OAUTH_REDIRECT_BASE_URL",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "GITHUB_CLIENT_ID",
  "GITHUB_CLIENT_SECRET",
  "KAKAO_CLIENT_ID",
  "KAKAO_CLIENT_SECRET",
] as const;
const saved: Partial<Record<(typeof OAUTH_ENV)[number], string | undefined>> = {};

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  for (const key of OAUTH_ENV) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
  process.env.NODE_ENV = "test";
  process.env.OAUTH_REDIRECT_BASE_URL = "https://careerhub.test/api/";
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  for (const key of OAUTH_ENV) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  vi.unstubAllGlobals();
});

describe("소셜 로그인 설정", () => {
  it("자격 증명이 있는 제공자만 켜진다 (Kakao 는 시크릿 없이도 켜짐)", () => {
    expect(getEnabledProviders()).toEqual([]);

    process.env.GOOGLE_CLIENT_ID = "g-id"; // 시크릿 없음 → 꺼짐
    process.env.KAKAO_CLIENT_ID = "k-id";
    expect(getEnabledProviders()).toEqual(["kakao"]);
    expect(getOAuthAdapter("google")).toBeNull();
  });

  it("가짜 제공자는 OAUTH_MOCK=true 이고 운영이 아닐 때만 켜진다", () => {
    process.env.OAUTH_MOCK = "true";
    expect(isOAuthMockEnabled()).toBe(true);
    expect(getEnabledProviders()).toEqual(["google", "github", "kakao"]);

    process.env.NODE_ENV = "production";
    expect(isOAuthMockEnabled()).toBe(false);
    expect(getEnabledProviders()).toEqual([]);
  });

  it("콜백 주소는 끝의 / 를 빼고 프리픽스를 포함해 만든다", () => {
    expect(getCallbackUrl("github")).toBe("https://careerhub.test/api/auth/oauth/github/callback");
  });
});

describe("가짜 제공자", () => {
  beforeEach(() => {
    process.env.OAUTH_MOCK = "true";
  });

  it("인증 주소는 가짜 인증 화면이고, 가짜 코드에 담은 프로필을 그대로 돌려준다", async () => {
    const adapter = getOAuthAdapter("kakao")!;
    expect(adapter.authorizeUrl("st")).toBe("https://careerhub.test/api/auth/oauth/mock/authorize?provider=kakao&state=st");

    const profile = { providerAccountId: "k-1", email: "a@example.com", emailVerified: true, name: "가나" };
    await expect(adapter.fetchProfile(encodeMockCode(profile))).resolves.toEqual(profile);
    // 빈 값은 null, 확인 여부는 true 일 때만
    await expect(
      adapter.fetchProfile(encodeMockCode({ providerAccountId: "k-2", email: "", emailVerified: false, name: "" })),
    ).resolves.toEqual({ providerAccountId: "k-2", email: null, emailVerified: false, name: null });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("형식이 틀린 코드·ID 없는 코드는 OAuthProviderError", async () => {
    const adapter = getOAuthAdapter("google")!;
    await expect(adapter.fetchProfile("not-base64-json")).rejects.toBeInstanceOf(OAuthProviderError);
    await expect(
      adapter.fetchProfile(encodeMockCode({ providerAccountId: "", email: null, emailVerified: true, name: null })),
    ).rejects.toBeInstanceOf(OAuthProviderError);
  });
});

describe("실제 제공자 어댑터", () => {
  it("Google: code 를 토큰으로 바꾸고 userinfo 의 sub·email_verified 를 매핑한다", async () => {
    process.env.GOOGLE_CLIENT_ID = "g-id";
    process.env.GOOGLE_CLIENT_SECRET = "g-secret";
    const adapter = getOAuthAdapter("google")!;

    const url = new URL(adapter.authorizeUrl("st"));
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: "g-id",
      redirect_uri: "https://careerhub.test/api/auth/oauth/google/callback",
      scope: "openid email profile",
      state: "st",
    });

    fetchMock
      .mockResolvedValueOnce(jsonResponse({ access_token: "g-token" }))
      .mockResolvedValueOnce(jsonResponse({ sub: "g-1", email: "a@gmail.com", email_verified: true, name: "구글" }));

    await expect(adapter.fetchProfile("code-1")).resolves.toEqual({
      providerAccountId: "g-1",
      email: "a@gmail.com",
      emailVerified: true,
      name: "구글",
    });
    const [tokenUrl, tokenInit] = fetchMock.mock.calls[0]!;
    expect(tokenUrl).toBe("https://oauth2.googleapis.com/token");
    expect(Object.fromEntries(new URLSearchParams(tokenInit!.body as string))).toMatchObject({
      code: "code-1",
      client_secret: "g-secret",
      grant_type: "authorization_code",
    });
    expect(fetchMock.mock.calls[1]![1]!.headers).toEqual({ Authorization: "Bearer g-token" });
  });

  it("Google: email_verified 가 없으면 확인되지 않은 이메일, sub 가 없으면 오류", async () => {
    process.env.GOOGLE_CLIENT_ID = "g-id";
    process.env.GOOGLE_CLIENT_SECRET = "g-secret";
    const adapter = getOAuthAdapter("google")!;

    fetchMock
      .mockResolvedValueOnce(jsonResponse({ access_token: "t" }))
      .mockResolvedValueOnce(jsonResponse({ sub: "g-2", email: "b@gmail.com" }));
    await expect(adapter.fetchProfile("c")).resolves.toMatchObject({ emailVerified: false, name: null });

    fetchMock.mockResolvedValueOnce(jsonResponse({ access_token: "t" })).mockResolvedValueOnce(jsonResponse({}));
    await expect(adapter.fetchProfile("c")).rejects.toBeInstanceOf(OAuthProviderError);
  });

  it("GitHub: 이메일 목록에서 대표 이메일과 그 확인 여부를 고른다", async () => {
    process.env.GITHUB_CLIENT_ID = "gh-id";
    process.env.GITHUB_CLIENT_SECRET = "gh-secret";
    const adapter = getOAuthAdapter("github")!;
    expect(adapter.authorizeUrl("st")).toContain("https://github.com/login/oauth/authorize?");

    fetchMock
      .mockResolvedValueOnce(jsonResponse({ access_token: "gh-token" }))
      .mockResolvedValueOnce(jsonResponse({ id: 42, name: null, login: "octo" }))
      .mockResolvedValueOnce(
        jsonResponse([
          { email: "other@example.com", primary: false, verified: true },
          { email: "main@example.com", primary: true, verified: false },
        ]),
      );

    await expect(adapter.fetchProfile("c")).resolves.toEqual({
      providerAccountId: "42",
      email: "main@example.com",
      emailVerified: false,
      name: "octo",
    });
    expect(fetchMock.mock.calls[2]![0]).toBe("https://api.github.com/user/emails");
  });

  it("GitHub: 대표 이메일이 없으면 이메일 없음, id 가 없으면 오류", async () => {
    process.env.GITHUB_CLIENT_ID = "gh-id";
    process.env.GITHUB_CLIENT_SECRET = "gh-secret";
    const adapter = getOAuthAdapter("github")!;

    fetchMock
      .mockResolvedValueOnce(jsonResponse({ access_token: "t" }))
      .mockResolvedValueOnce(jsonResponse({ id: 7, name: "깃허브" }))
      .mockResolvedValueOnce(jsonResponse([]));
    await expect(adapter.fetchProfile("c")).resolves.toEqual({
      providerAccountId: "7",
      email: null,
      emailVerified: false,
      name: "깃허브",
    });

    fetchMock.mockResolvedValueOnce(jsonResponse({ access_token: "t" })).mockResolvedValueOnce(jsonResponse({}));
    await expect(adapter.fetchProfile("c")).rejects.toBeInstanceOf(OAuthProviderError);
  });

  it("Kakao: 이메일이 유효하고 인증됐을 때만 확인된 이메일로 본다, 시크릿은 있을 때만 보낸다", async () => {
    process.env.KAKAO_CLIENT_ID = "k-id";
    const adapter = getOAuthAdapter("kakao")!;
    expect(adapter.authorizeUrl("st")).toContain("https://kauth.kakao.com/oauth/authorize?");

    fetchMock.mockResolvedValueOnce(jsonResponse({ access_token: "k-token" })).mockResolvedValueOnce(
      jsonResponse({
        id: 99,
        kakao_account: {
          email: "k@kakao.com",
          is_email_valid: true,
          is_email_verified: true,
          profile: { nickname: "카카오" },
        },
      }),
    );
    await expect(adapter.fetchProfile("c")).resolves.toEqual({
      providerAccountId: "99",
      email: "k@kakao.com",
      emailVerified: true,
      name: "카카오",
    });
    expect(new URLSearchParams(fetchMock.mock.calls[0]![1]!.body as string).has("client_secret")).toBe(false);

    process.env.KAKAO_CLIENT_SECRET = "k-secret";
    const withSecret = getOAuthAdapter("kakao")!;
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ access_token: "t" }))
      .mockResolvedValueOnce(jsonResponse({ id: 100, kakao_account: { email: "x@kakao.com", is_email_valid: false, is_email_verified: true } }));
    await expect(withSecret.fetchProfile("c")).resolves.toMatchObject({ emailVerified: false, name: null });
    expect(new URLSearchParams(fetchMock.mock.calls[2]![1]!.body as string).get("client_secret")).toBe("k-secret");

    fetchMock.mockResolvedValueOnce(jsonResponse({ access_token: "t" })).mockResolvedValueOnce(jsonResponse({ id: 101 }));
    await expect(withSecret.fetchProfile("c")).resolves.toMatchObject({ email: null, emailVerified: false });

    fetchMock.mockResolvedValueOnce(jsonResponse({ access_token: "t" })).mockResolvedValueOnce(jsonResponse({}));
    await expect(withSecret.fetchProfile("c")).rejects.toBeInstanceOf(OAuthProviderError);
  });

  it("토큰 응답 오류·access_token 없음·네트워크 오류는 OAuthProviderError", async () => {
    process.env.KAKAO_CLIENT_ID = "k-id";
    const adapter = getOAuthAdapter("kakao")!;

    fetchMock.mockResolvedValueOnce(jsonResponse({ error: "invalid_grant" }, 400));
    await expect(adapter.fetchProfile("c")).rejects.toBeInstanceOf(OAuthProviderError);

    fetchMock.mockResolvedValueOnce(jsonResponse({}));
    await expect(adapter.fetchProfile("c")).rejects.toBeInstanceOf(OAuthProviderError);

    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(adapter.fetchProfile("c")).rejects.toBeInstanceOf(OAuthProviderError);
  });
});
