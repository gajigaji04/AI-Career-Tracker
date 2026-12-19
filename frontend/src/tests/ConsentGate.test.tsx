import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { RequireAuth } from "../routes/guards";
import { ToastProvider } from "../components/common/Toast";
import * as authApi from "../api/auth";
import type { ConsentStatus, Me } from "../api/auth";

vi.mock("../api/auth");

const consent = (required: boolean): ConsentStatus => ({
  required,
  terms: { currentVersion: "2026-12-10", agreedAt: required ? null : "2026-12-10T00:00:00.000Z" },
  privacy: { currentVersion: "2026-12-10", agreedAt: required ? null : "2026-12-10T00:00:00.000Z" },
});

const me = (required: boolean): Me => ({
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
  consent: consent(required),
});

function renderApp() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={["/app/dashboard"]}>
          <Routes>
            <Route path="/login" element={<p>로그인 화면</p>} />
            <Route element={<RequireAuth />}>
              <Route path="/app/dashboard" element={<p>대시보드 화면</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe("재동의 화면 (D1)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("현재 버전에 동의한 사용자는 바로 앱 화면을 본다", async () => {
    vi.mocked(authApi.getMe).mockResolvedValue({ success: true, data: me(false) });
    renderApp();

    expect(await screen.findByText("대시보드 화면")).toBeInTheDocument();
    expect(screen.queryByText("약관 동의가 필요합니다")).not.toBeInTheDocument();
  });

  it("재동의가 필요하면 두 항목을 모두 체크해야 동의할 수 있고, 동의하면 앱 화면이 열린다", async () => {
    // 동의 뒤 다시 조회하면 서버는 동의 완료 상태를 준다
    vi.mocked(authApi.getMe)
      .mockResolvedValueOnce({ success: true, data: me(true) })
      .mockResolvedValue({ success: true, data: me(false) });
    vi.mocked(authApi.agreeConsents).mockResolvedValue({ success: true, data: consent(false) });
    const user = userEvent.setup();
    renderApp();

    expect(await screen.findByText("약관 동의가 필요합니다")).toBeInTheDocument();
    expect(screen.queryByText("대시보드 화면")).not.toBeInTheDocument();
    const submit = screen.getByRole("button", { name: "동의하고 계속" });
    expect(submit).toBeDisabled();

    await user.click(screen.getByLabelText("[필수] 이용약관에 동의합니다"));
    expect(submit).toBeDisabled();
    await user.click(screen.getByLabelText("[필수] 개인정보처리방침에 동의합니다"));
    await user.click(submit);

    expect(await screen.findByText("대시보드 화면")).toBeInTheDocument();
    expect(authApi.agreeConsents).toHaveBeenCalledTimes(1);
  });

  it("동의 저장이 실패하면 오류를 보여 주고 화면을 막은 채로 둔다", async () => {
    vi.mocked(authApi.getMe).mockResolvedValue({ success: true, data: me(true) });
    vi.mocked(authApi.agreeConsents).mockRejectedValue(new Error("network"));
    const user = userEvent.setup();
    renderApp();

    await user.click(await screen.findByLabelText("[필수] 이용약관에 동의합니다"));
    await user.click(screen.getByLabelText("[필수] 개인정보처리방침에 동의합니다"));
    await user.click(screen.getByRole("button", { name: "동의하고 계속" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("동의를 저장하지 못했습니다.");
    expect(screen.queryByText("대시보드 화면")).not.toBeInTheDocument();
  });

  it("동의하지 않고 로그아웃하면 로그인 화면으로 간다", async () => {
    vi.mocked(authApi.getMe).mockResolvedValue({ success: true, data: me(true) });
    vi.mocked(authApi.logout).mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderApp();

    await user.click(await screen.findByRole("button", { name: "동의하지 않고 로그아웃" }));

    await waitFor(() => expect(screen.getByText("로그인 화면")).toBeInTheDocument());
    expect(authApi.logout).toHaveBeenCalled();
  });
});
