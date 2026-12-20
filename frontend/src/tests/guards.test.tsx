import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { AxiosError } from "axios";
import type { InternalAxiosRequestConfig } from "axios";
import { GuestOnly, RequireAuth } from "../routes/guards";
import { getRedirectPath } from "../routes/redirect";
import { createQueryClient } from "../api/queryClient";
import * as authApi from "../api/auth";

vi.mock("../api/auth");

const ME = {
  success: true as const,
  data: {
    id: "u1",
    email: "demo@example.com",
    name: "김지원",
    nickname: "지원",
    jobTitle: null,
    experienceLevel: null,
    yearsOfExperience: null,
    interestedStack: [],
      reminderEnabled: false,
      role: "USER" as const,
      hasPassword: true,
    createdAt: "2026-11-01T00:00:00.000Z",
  },
};

const httpError = (status: number) => {
  const config = { headers: {} } as InternalAxiosRequestConfig;
  return new AxiosError("error", String(status), config, null, {
    data: {},
    status,
    statusText: "",
    headers: {},
    config,
  });
};

/** 로그인 화면이 받은 state.from 을 보여 준다 */
function LoginProbe() {
  const location = useLocation();
  const from = (location.state as { from?: { pathname: string; search: string } } | null)?.from;
  return <p>로그인 화면 from={from ? `${from.pathname}${from.search}` : "없음"}</p>;
}

function renderRoutes(path: string | { pathname: string; state: unknown }) {
  const queryClient = createQueryClient();
  // 재시도 대기 없이 바로 결과를 보게 한다 (재시도 여부 자체는 queryClient.test 에서 검증)
  queryClient.setDefaultOptions({ queries: { ...queryClient.getDefaultOptions().queries, retryDelay: 0 } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<GuestOnly />}>
            <Route path="/login" element={<LoginProbe />} />
          </Route>
          <Route element={<RequireAuth />}>
            <Route path="/app/dashboard" element={<p>대시보드</p>} />
            <Route path="/app/studies" element={<p>학습 기록</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return queryClient;
}

describe("getRedirectPath", () => {
  it("앱 화면이면 쿼리·해시까지 그대로, 아니면 대시보드", () => {
    expect(getRedirectPath({ pathname: "/app/studies", search: "?q=1", hash: "#top" })).toBe(
      "/app/studies?q=1#top",
    );
    expect(getRedirectPath({ pathname: "/login", search: "", hash: "" })).toBe("/app/dashboard");
    expect(getRedirectPath({ pathname: "/application", search: "", hash: "" })).toBe("/app/dashboard");
    expect(getRedirectPath(undefined)).toBe("/app/dashboard");
  });
});

describe("RequireAuth", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("세션 확인 중에는 로딩을, 로그인 상태면 화면을 보여 준다", async () => {
    vi.mocked(authApi.getMe).mockResolvedValue(ME);
    renderRoutes("/app/studies");

    expect(screen.getByText("불러오는 중...")).toBeInTheDocument();
    expect(await screen.findByText("학습 기록")).toBeInTheDocument();
  });

  it.each([401, 403])("세션이 없으면(%i) 원래 경로를 담아 로그인 화면으로 보낸다", async (status) => {
    vi.mocked(authApi.getMe).mockRejectedValue(httpError(status));
    renderRoutes("/app/studies?sort=recent");

    expect(await screen.findByText("로그인 화면 from=/app/studies?sort=recent")).toBeInTheDocument();
    expect(screen.queryByText("학습 기록")).not.toBeInTheDocument();
    // 401 은 재시도하지 않는다
    expect(authApi.getMe).toHaveBeenCalledTimes(1);
  });

  it("서버 오류면 로그인 화면으로 보내지 않고, 다시 시도로 회복한다", async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.getMe).mockRejectedValue(httpError(500));
    renderRoutes("/app/dashboard");

    expect(await screen.findByText(/로그인 상태를 확인하지 못했습니다/)).toBeInTheDocument();
    expect(screen.queryByText(/로그인 화면/)).not.toBeInTheDocument();
    // 5xx 는 2회 재시도 후 오류 표시 → 총 3번
    expect(authApi.getMe).toHaveBeenCalledTimes(3);

    vi.mocked(authApi.getMe).mockResolvedValue(ME);
    await user.click(screen.getByRole("button", { name: "다시 시도" }));

    expect(await screen.findByText("대시보드")).toBeInTheDocument();
  });
});

describe("GuestOnly", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("로그아웃 상태면 로그인 화면을 보여 준다", async () => {
    vi.mocked(authApi.getMe).mockRejectedValue(httpError(401));
    renderRoutes("/login");

    expect(await screen.findByText("로그인 화면 from=없음")).toBeInTheDocument();
  });

  it("서버 오류여도 로그인 화면은 보여 준다", async () => {
    vi.mocked(authApi.getMe).mockRejectedValue(httpError(500));
    renderRoutes("/login");

    expect(await screen.findByText("로그인 화면 from=없음", {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it("이미 로그인했으면 대시보드로 보낸다", async () => {
    vi.mocked(authApi.getMe).mockResolvedValue(ME);
    renderRoutes("/login");

    expect(await screen.findByText("대시보드")).toBeInTheDocument();
  });

  it("이미 로그인했고 원래 가려던 화면이 있으면 그 화면으로 보낸다", async () => {
    vi.mocked(authApi.getMe).mockResolvedValue(ME);
    renderRoutes({ pathname: "/login", state: { from: { pathname: "/app/studies", search: "", hash: "" } } });

    expect(await screen.findByText("학습 기록")).toBeInTheDocument();
  });

  it("로그인 후 세션 캐시를 갱신하면 가드가 통과시킨다", async () => {
    vi.mocked(authApi.getMe).mockRejectedValueOnce(httpError(401));
    const queryClient = renderRoutes("/login");
    await screen.findByText("로그인 화면 from=없음");

    vi.mocked(authApi.getMe).mockResolvedValue(ME);
    await queryClient.invalidateQueries({ queryKey: ["me"] });

    await waitFor(() => expect(screen.getByText("대시보드")).toBeInTheDocument());
  });
});
