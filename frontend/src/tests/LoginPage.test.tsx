import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import LoginPage from "../pages/LoginPage";
import * as authApi from "../api/auth";

vi.mock("../api/auth");

const USER = { id: "u1", email: "demo@example.com", name: "김지원" };

function renderLogin(state?: unknown) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[{ pathname: "/login", state }]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/app/dashboard" element={<p>대시보드</p>} />
          <Route path="/app/studies" element={<p>학습 기록</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return queryClient;
}

async function submitLogin() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("이메일"), "demo@example.com");
  await user.type(screen.getByLabelText("비밀번호"), "Password1!");
  await user.click(screen.getByRole("button", { name: "로그인" }));
}

describe("LoginPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("로그인하면 세션 캐시를 갱신하고 대시보드로 이동한다", async () => {
    vi.mocked(authApi.login).mockResolvedValue({ success: true, data: { user: USER } });
    const queryClient = renderLogin();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    await submitLogin();

    expect(await screen.findByText("대시보드")).toBeInTheDocument();
    expect(authApi.login).toHaveBeenCalledWith("demo@example.com", "Password1!");
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["me"] });
  });

  it("로그인이 필요해서 넘어왔으면 로그인 후 원래 화면으로 돌아간다", async () => {
    vi.mocked(authApi.login).mockResolvedValue({ success: true, data: { user: USER } });
    renderLogin({ from: { pathname: "/app/studies", search: "", hash: "" } });

    await submitLogin();

    expect(await screen.findByText("학습 기록")).toBeInTheDocument();
  });

  it("로그인에 실패하면 화면에 머물며 오류 메시지를 보여 준다", async () => {
    vi.mocked(authApi.login).mockRejectedValue(new Error("401"));
    renderLogin();

    await submitLogin();

    expect(await screen.findByText("이메일 또는 비밀번호가 올바르지 않습니다.")).toBeInTheDocument();
    expect(screen.queryByText("대시보드")).not.toBeInTheDocument();
  });
});
