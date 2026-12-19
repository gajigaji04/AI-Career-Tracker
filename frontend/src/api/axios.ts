import axios from "axios";
import type { AxiosError, InternalAxiosRequestConfig } from "axios";

export const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3000";

export const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
});

// 401 이 "토큰 만료"가 아니라 요청 자체의 실패를 뜻하는 엔드포인트.
// 여기서 refresh → /login 리다이렉트를 하면 로그인 실패 메시지가 새로고침으로 사라진다.
// (/auth/me 는 세션 복원용이라 만료 시 refresh 대상이므로 제외하지 않는다)
const NO_REFRESH_PATHS = [
  "/auth/login",
  "/auth/register",
  "/auth/refresh",
  "/auth/logout",
  "/auth/forgot-password",
  "/auth/reset-password",
  "/auth/find-email",
];

export const shouldSkipRefresh = (url?: string) =>
  !!url && NO_REFRESH_PATHS.some((path) => url.startsWith(path));

// 진행 중인 refresh 요청. 토큰이 만료된 뒤 여러 요청이 동시에 401 을 받아도
// refresh 는 한 번만 보내고, 나머지 요청은 같은 결과를 기다렸다가 재시도한다.
let refreshPromise: Promise<void> | null = null;

export const refreshSession = () => {
  refreshPromise ??= axios
    .post(`${API_URL}/auth/refresh`, {}, { withCredentials: true })
    .then(() => undefined)
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
};

/**
 * 세션 갱신 실패 시 로그인 화면으로 보낸다.
 * 로그인이 필요한 화면(/app)에서만 이동한다. 로그인·회원가입 같은 공개 화면에서
 * 세션 확인(/auth/me)이 실패할 때 이동하면 같은 화면을 계속 새로고침하게 된다.
 * 공개 화면의 이동은 라우트 가드가 맡는다.
 */
export const sessionNavigation = {
  // 전체 새로고침으로 이동해 메모리에 남은 이전 세션 데이터를 비운다. 테스트에서 바꿔 끼울 수 있게 객체로 둔다
  goToLogin: () => window.location.assign("/login"),
};

const redirectToLogin = () => {
  if (window.location.pathname.startsWith("/app")) {
    sessionNavigation.goToLogin();
  }
};

type RetryableConfig = InternalAxiosRequestConfig & { _retry?: boolean };

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as RetryableConfig | undefined;

    if (
      originalRequest &&
      error.response?.status === 401 &&
      !originalRequest._retry &&
      !shouldSkipRefresh(originalRequest.url)
    ) {
      originalRequest._retry = true;

      try {
        await refreshSession();
      } catch {
        redirectToLogin();
        return Promise.reject(error);
      }

      return api(originalRequest);
    }

    return Promise.reject(error);
  },
);
