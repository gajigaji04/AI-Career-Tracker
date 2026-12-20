import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, AxiosHeaders } from "axios";
import AccountRestorePage from "../pages/AccountRestorePage";
import { ToastProvider } from "../components/common/Toast";
import * as authApi from "../api/auth";

vi.mock("../api/auth");

const INFO = { email: "demo@example.com", deletionScheduledAt: "2027-01-18T16:00:00.000Z" };

const httpError = (status: number, message: string) =>
  new AxiosError("error", String(status), undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { success: false, message },
  });

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={["/account/restore"]}>
          <Routes>
            <Route path="/account/restore" element={<AccountRestorePage />} />
            <Route path="/login" element={<p>로그인 화면</p>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

describe("AccountRestorePage — 탈퇴 유예 계정 복구", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("이메일과 한국 날짜 기준 삭제 예정일을 보여 준다", async () => {
    vi.mocked(authApi.getRestoreInfo).mockResolvedValue({ success: true, data: INFO });
    renderPage();

    expect(await screen.findByText("demo@example.com")).toBeInTheDocument();
    expect(screen.getByText("2027년 1월 19일 (화)")).toBeInTheDocument();
    expect(screen.getByText(/휴대폰 번호는 복구되지 않습니다/)).toBeInTheDocument();
  });

  it("복구하면 세션을 다시 확인하고 안내 토스트를 보여 준다", async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.getRestoreInfo).mockResolvedValue({ success: true, data: INFO });
    vi.mocked(authApi.restoreAccount).mockResolvedValue({
      success: true,
      data: { user: { id: "u1", email: INFO.email, name: "김지원" } },
    });
    const queryClient = renderPage();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    await user.click(await screen.findByRole("button", { name: "계정 복구하고 로그인" }));

    await waitFor(() => expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["me"] }));
    expect(authApi.restoreAccount).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("계정을 복구했습니다. 다시 오신 걸 환영해요.")).toBeInTheDocument();
  });

  it("복구가 실패하면(만료 등) 서버 메시지를 보여 준다", async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.getRestoreInfo).mockResolvedValue({ success: true, data: INFO });
    vi.mocked(authApi.restoreAccount).mockRejectedValue(
      httpError(400, "복구 요청이 만료되었습니다. 다시 로그인해주세요."),
    );
    renderPage();

    await user.click(await screen.findByRole("button", { name: "계정 복구하고 로그인" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("복구 요청이 만료되었습니다. 다시 로그인해주세요.");
  });

  it("복구하지 않기를 누르면 복구 확인 쿠키를 지우고 로그인 화면으로 간다", async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.getRestoreInfo).mockResolvedValue({ success: true, data: INFO });
    vi.mocked(authApi.cancelRestore).mockResolvedValue(undefined);
    renderPage();

    await user.click(await screen.findByRole("button", { name: "복구하지 않기" }));

    expect(await screen.findByText("로그인 화면")).toBeInTheDocument();
    expect(authApi.cancelRestore).toHaveBeenCalledTimes(1);
    expect(authApi.restoreAccount).not.toHaveBeenCalled();
  });

  it("복구 요청이 없거나 만료됐으면(404) 다시 로그인하라고 안내한다", async () => {
    vi.mocked(authApi.getRestoreInfo).mockRejectedValue(httpError(404, "복구 요청이 만료되었습니다."));
    renderPage();

    expect(await screen.findByText("복구 요청이 없거나 만료되었습니다. 다시 로그인해주세요.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "계정 복구하고 로그인" })).not.toBeInTheDocument();
  });
});
