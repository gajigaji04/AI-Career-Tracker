import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import LoginPage from "../pages/LoginPage";
import * as authApi from "../api/auth";
import * as oauthApi from "../api/oauth";

vi.mock("../api/auth");
vi.mock("../api/oauth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/oauth")>()),
  getOAuthProviders: vi.fn(() => Promise.reject(new Error("not configured"))),
}));

const USER = { id: "u1", email: "demo@example.com", name: "김지원" };

function renderLogin(state?: unknown, search = "") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[{ pathname: "/login", search, state }]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/app/dashboard" element={<p>대시보드</p>} />
          <Route path="/app/studies" element={<p>학습 기록</p>} />
          <Route path="/account/restore" element={<p>계정 복구 화면</p>} />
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

  it("탈퇴 유예 중인 계정이면 세션을 확인하지 않고 복구 확인 화면으로 보낸다", async () => {
    vi.mocked(authApi.login).mockResolvedValue({
      success: true,
      data: { restoreRequired: true, deletionScheduledAt: "2027-01-19T03:00:00.000Z" },
    });
    const queryClient = renderLogin();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    await submitLogin();

    expect(await screen.findByText("계정 복구 화면")).toBeInTheDocument();
    expect(invalidateSpy).not.toHaveBeenCalled();
  });

  it("탈퇴 신청 직후에는 삭제 예정일(한국 날짜)과 복구 방법을 안내한다", () => {
    renderLogin({ accountDeleted: true, deletionScheduledAt: "2027-01-18T16:00:00.000Z" });

    expect(screen.getByRole("status")).toHaveTextContent(
      "탈퇴 신청이 완료됐습니다. 2027년 1월 19일 (화)에 모든 데이터가 삭제되며, 그 전에 다시 로그인하면 계정을 복구할 수 있습니다.",
    );
  });

  it("로그인에 실패하면 화면에 머물며 오류 메시지를 보여 준다", async () => {
    vi.mocked(authApi.login).mockRejectedValue(new Error("401"));
    renderLogin();

    await submitLogin();

    expect(await screen.findByText("이메일 또는 비밀번호가 올바르지 않습니다.")).toBeInTheDocument();
    expect(screen.queryByText("대시보드")).not.toBeInTheDocument();
  });
});

describe("LoginPage — 소셜 로그인 (D2)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("켜진 제공자만 서버 시작 주소로 가는 링크로 보여 주고, 가짜 제공자면 개발용임을 알린다", async () => {
    vi.mocked(oauthApi.getOAuthProviders).mockResolvedValue({
      success: true,
      data: { providers: ["github", "kakao"], mock: true },
    });
    renderLogin();

    const github = await screen.findByRole("link", { name: "GitHub로 계속하기" });
    expect(github).toHaveAttribute("href", "http://localhost:3000/auth/oauth/github");
    expect(screen.getByRole("link", { name: "카카오로 계속하기" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Google로 계속하기" })).not.toBeInTheDocument();
    expect(screen.getByText(/개발용 가짜 로그인입니다/)).toBeInTheDocument();
  });

  it("제공자 조회가 실패하거나 비어 있으면 소셜 버튼을 그리지 않는다", async () => {
    renderLogin();

    expect(await screen.findByRole("button", { name: "로그인" })).toBeInTheDocument();
    await Promise.resolve();
    expect(screen.queryByText("또는")).not.toBeInTheDocument();
  });

  it.each([
    ["email_unverified", "소셜 계정의 이메일이 확인되지 않아 로그인할 수 없습니다. 이메일 인증 후 다시 시도해주세요."],
    ["cancelled", "소셜 로그인을 취소했습니다."],
    ["pending_deletion", "탈퇴 처리 중인 계정의 이메일입니다. 30일 안에 기존 계정으로 로그인하면 계정을 복구할 수 있습니다."],
    ["unknown_code", "소셜 로그인에 실패했습니다. 다시 시도해주세요."],
  ])("?oauthError=%s 이면 안내를 보여 준다", (code, message) => {
    renderLogin(undefined, `?oauthError=${code}`);

    expect(screen.getByRole("alert")).toHaveTextContent(message);
  });
});
