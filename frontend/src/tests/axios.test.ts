import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import axios, { AxiosError } from "axios";
import type { AxiosAdapter, InternalAxiosRequestConfig } from "axios";
import { api, refreshSession, sessionNavigation, shouldSkipRefresh } from "../api/axios";

// 네트워크 대신 지정한 상태 코드로 응답하는 어댑터
const respondWith =
  (statusByUrl: Record<string, number>): AxiosAdapter =>
  async (config: InternalAxiosRequestConfig) => {
    const status = statusByUrl[config.url ?? ""] ?? 200;
    const response = { data: {}, status, statusText: "", headers: {}, config };
    if (status >= 400) {
      throw new AxiosError("error", String(status), config, null, response);
    }
    return response;
  };

/** 세션이 만료된 상태: refresh 전에는 모든 요청이 401, refresh 후에는 200 */
const expiredSessionAdapter = (isRefreshed: () => boolean) => {
  const calls: string[] = [];
  const adapter: AxiosAdapter = async (config) => {
    calls.push(config.url ?? "");
    const status = isRefreshed() ? 200 : 401;
    const response = { data: { url: config.url }, status, statusText: "", headers: {}, config };
    if (status === 401) throw new AxiosError("expired", "401", config, null, response);
    return response;
  };
  return { adapter, calls };
};

/** 직접 resolve/reject 할 수 있는 Promise (refresh 응답 시점을 제어) */
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

/** 인터셉터의 비동기 처리(401 → refresh 대기 합류)가 끝나도록 한 틱 넘긴다 */
const flushInterceptors = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("shouldSkipRefresh", () => {
  it("로그인 전 인증 엔드포인트는 refresh 대상에서 제외한다", () => {
    expect(shouldSkipRefresh("/auth/login")).toBe(true);
    expect(shouldSkipRefresh("/auth/register")).toBe(true);
    expect(shouldSkipRefresh("/auth/refresh")).toBe(true);
    expect(shouldSkipRefresh("/auth/find-email/verify")).toBe(true);
  });

  it("세션 복원(/auth/me)과 일반 API는 refresh 대상이다", () => {
    expect(shouldSkipRefresh("/auth/me")).toBe(false);
    expect(shouldSkipRefresh("/studies")).toBe(false);
    expect(shouldSkipRefresh(undefined)).toBe(false);
  });
});

describe("api 401 인터셉터", () => {
  const originalAdapter = api.defaults.adapter;
  let refreshSpy: ReturnType<typeof vi.spyOn>;
  let goToLoginSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    refreshSpy = vi.spyOn(axios, "post");
    goToLoginSpy = vi.spyOn(sessionNavigation, "goToLogin").mockImplementation(() => {});
    window.history.pushState({}, "", "/app/dashboard");
  });

  afterEach(() => {
    api.defaults.adapter = originalAdapter;
    refreshSpy.mockRestore();
    goToLoginSpy.mockRestore();
    window.history.pushState({}, "", "/");
  });

  it("로그인 401은 refresh·리다이렉트 없이 그대로 에러를 반환한다 (로그인 페이지가 에러 메시지를 표시할 수 있게)", async () => {
    api.defaults.adapter = respondWith({ "/auth/login": 401 });

    await expect(api.post("/auth/login", {})).rejects.toMatchObject({
      response: { status: 401 },
    });
    expect(refreshSpy).not.toHaveBeenCalled();
    expect(goToLoginSpy).not.toHaveBeenCalled();
  });

  it("일반 API 401은 refresh 후 원래 요청을 재시도한다", async () => {
    let refreshed = false;
    const { adapter, calls } = expiredSessionAdapter(() => refreshed);
    api.defaults.adapter = adapter;
    refreshSpy.mockImplementation(async () => {
      refreshed = true;
      return { status: 200 };
    });

    const res = await api.get("/studies");

    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(refreshSpy.mock.calls[0]?.[0]).toMatch(/\/auth\/refresh$/);
    expect(res.status).toBe(200);
    expect(calls).toEqual(["/studies", "/studies"]);
  });

  it("동시에 401 을 받은 요청들은 refresh 를 한 번만 보내고 모두 재시도한다", async () => {
    let refreshed = false;
    const { adapter, calls } = expiredSessionAdapter(() => refreshed);
    api.defaults.adapter = adapter;
    const refreshResponse = deferred<{ status: number }>();
    refreshSpy.mockImplementation(() => refreshResponse.promise);

    const pending = Promise.all([api.get("/studies"), api.get("/projects"), api.get("/applications")]);

    // 세 요청이 모두 401 을 받고 같은 refresh 를 기다리는 동안 refresh 는 1번만 나간다
    await vi.waitFor(() => {
      expect(calls).toHaveLength(3);
      expect(refreshSpy).toHaveBeenCalled();
    });
    await flushInterceptors();
    expect(refreshSpy).toHaveBeenCalledTimes(1);

    refreshed = true;
    refreshResponse.resolve({ status: 200 });
    const responses = await pending;

    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(responses.map((r) => r.data.url)).toEqual(["/studies", "/projects", "/applications"]);
    expect(calls.slice(3).sort()).toEqual(["/applications", "/projects", "/studies"]);
  });

  it("refresh 가 끝난 뒤의 새 401 은 refresh 를 다시 보낸다 (진행 중인 요청만 공유)", async () => {
    refreshSpy.mockResolvedValue({ status: 200 });

    await refreshSession();
    await refreshSession();

    expect(refreshSpy).toHaveBeenCalledTimes(2);
  });

  it("refresh 가 실패하면 기다리던 요청이 모두 실패하고, 앱 화면에서는 로그인 화면으로 이동한다", async () => {
    const { adapter, calls } = expiredSessionAdapter(() => false);
    api.defaults.adapter = adapter;
    const refreshResponse = deferred<never>();
    refreshSpy.mockImplementation(() => refreshResponse.promise);

    const results = Promise.allSettled([api.get("/studies"), api.get("/projects")]);
    await vi.waitFor(() => {
      expect(calls).toHaveLength(2);
      expect(refreshSpy).toHaveBeenCalled();
    });
    await flushInterceptors();
    refreshResponse.reject(new AxiosError("no refresh token", "400"));

    const settled = await results;
    expect(settled.map((r) => r.status)).toEqual(["rejected", "rejected"]);
    expect(refreshSpy).toHaveBeenCalledTimes(1);
    // 실패한 요청마다 이동을 부르지만, 첫 이동이 전체 새로고침이라 결과는 같다
    expect(goToLoginSpy).toHaveBeenCalled();
    // 재시도하지 않고 원래 401 을 돌려준다
    expect(calls).toHaveLength(2);
  });

  it("공개 화면에서 세션 확인이 실패하면 로그인 화면으로 이동하지 않는다 (새로고침 반복 방지)", async () => {
    window.history.pushState({}, "", "/login");
    api.defaults.adapter = respondWith({ "/auth/me": 401 });
    refreshSpy.mockRejectedValue(new AxiosError("no refresh token", "400"));

    await expect(api.get("/auth/me")).rejects.toMatchObject({ response: { status: 401 } });
    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(goToLoginSpy).not.toHaveBeenCalled();
  });

  it("refresh 후 재시도한 요청이 다시 실패해도 refresh 를 반복하지 않는다", async () => {
    api.defaults.adapter = respondWith({ "/studies": 401 });
    refreshSpy.mockResolvedValue({ status: 200 });

    await expect(api.get("/studies")).rejects.toMatchObject({ response: { status: 401 } });
    expect(refreshSpy).toHaveBeenCalledTimes(1);
  });

  it("refresh 후 재시도가 서버 오류로 실패하면 로그인 화면으로 보내지 않고 그 오류를 돌려준다", async () => {
    let refreshed = false;
    api.defaults.adapter = async (config) => {
      const status = refreshed ? 500 : 401;
      const response = { data: {}, status, statusText: "", headers: {}, config };
      throw new AxiosError("error", String(status), config, null, response);
    };
    refreshSpy.mockImplementation(async () => {
      refreshed = true;
      return { status: 200 };
    });

    await expect(api.get("/studies")).rejects.toMatchObject({ response: { status: 500 } });
    expect(goToLoginSpy).not.toHaveBeenCalled();
  });

  it("401 이 아닌 오류는 refresh 없이 그대로 돌려준다", async () => {
    api.defaults.adapter = respondWith({ "/studies": 500 });

    await expect(api.get("/studies")).rejects.toMatchObject({ response: { status: 500 } });
    expect(refreshSpy).not.toHaveBeenCalled();
  });
});
