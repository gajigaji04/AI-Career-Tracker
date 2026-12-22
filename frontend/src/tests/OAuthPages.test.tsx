import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, AxiosHeaders } from "axios";
import OAuthSignupPage from "../pages/OAuthSignupPage";
import OAuthCallbackPage from "../pages/OAuthCallbackPage";
import * as oauthApi from "../api/oauth";

vi.mock("../api/oauth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/oauth")>()),
  getPendingOAuthSignup: vi.fn(),
  completeOAuthSignup: vi.fn(),
}));

const PENDING = { provider: "GITHUB" as const, email: "new@example.com", name: "새사용자" };

const httpError = (status: number, message: string) =>
  new AxiosError("error", String(status), undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { success: false, message },
  });

function renderPage(page: React.ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{page}</MemoryRouter>
    </QueryClientProvider>,
  );
  return queryClient;
}

describe("OAuthSignupPage — 소셜 가입 완료 (D2)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("가입 대기 정보(제공자·이메일)를 보여 주고 이름을 미리 채운다", async () => {
    vi.mocked(oauthApi.getPendingOAuthSignup).mockResolvedValue({ success: true, data: PENDING });
    renderPage(<OAuthSignupPage />);

    expect(await screen.findByText("new@example.com")).toBeInTheDocument();
    expect(screen.getByText("GitHub")).toBeInTheDocument();
    // 이름은 가입 대기 정보를 받은 뒤 effect 의 reset 으로 채워지므로, 화면이 뜬 직후가 아니라 채워질 때까지 기다린다
    await waitFor(() => expect(screen.getByLabelText("이름")).toHaveValue("새사용자"));
  });

  it("닉네임·필수 동의가 없으면 요청하지 않는다", async () => {
    const user = userEvent.setup();
    vi.mocked(oauthApi.getPendingOAuthSignup).mockResolvedValue({ success: true, data: PENDING });
    renderPage(<OAuthSignupPage />);

    await user.click(await screen.findByRole("button", { name: "가입하기" }));

    expect(await screen.findByText("닉네임을 입력해주세요.")).toBeInTheDocument();
    expect(screen.getByText("이용약관에 동의해주세요.")).toBeInTheDocument();
    expect(screen.getByText("개인정보처리방침에 동의해주세요.")).toBeInTheDocument();
    expect(oauthApi.completeOAuthSignup).not.toHaveBeenCalled();
  });

  it("입력과 동의를 마치면 가입을 완료하고 세션을 다시 확인한다", async () => {
    const user = userEvent.setup();
    vi.mocked(oauthApi.getPendingOAuthSignup).mockResolvedValue({ success: true, data: PENDING });
    vi.mocked(oauthApi.completeOAuthSignup).mockResolvedValue({
      success: true,
      data: { user: { id: "u1", email: PENDING.email, name: "새사용자" } },
    });
    const queryClient = renderPage(<OAuthSignupPage />);
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    // 미리 채우기(reset)가 입력 뒤에 오면 닉네임·동의가 지워지므로 이름이 채워진 뒤에 입력한다
    await waitFor(() => expect(screen.getByLabelText("이름")).toHaveValue("새사용자"));
    await user.type(await screen.findByLabelText("닉네임"), "새닉");
    await user.click(screen.getByLabelText("[필수] 이용약관에 동의합니다"));
    await user.click(screen.getByLabelText("[필수] 개인정보처리방침에 동의합니다"));
    await user.click(screen.getByRole("button", { name: "가입하기" }));

    await waitFor(() =>
      expect(vi.mocked(oauthApi.completeOAuthSignup).mock.calls[0]?.[0]).toEqual({
        name: "새사용자",
        nickname: "새닉",
        agreeTerms: true,
        agreePrivacy: true,
      }),
    );
    await waitFor(() => expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["me"] }));
  });

  it("그 사이 같은 이메일로 가입됐으면(409) 서버 메시지를 보여 준다", async () => {
    const user = userEvent.setup();
    vi.mocked(oauthApi.getPendingOAuthSignup).mockResolvedValue({ success: true, data: PENDING });
    vi.mocked(oauthApi.completeOAuthSignup).mockRejectedValue(
      httpError(409, "이미 가입된 이메일이거나 연결된 소셜 계정입니다. 로그인해주세요."),
    );
    renderPage(<OAuthSignupPage />);

    await user.type(await screen.findByLabelText("닉네임"), "새닉");
    await user.click(screen.getByLabelText("[필수] 이용약관에 동의합니다"));
    await user.click(screen.getByLabelText("[필수] 개인정보처리방침에 동의합니다"));
    await user.click(screen.getByRole("button", { name: "가입하기" }));

    expect(await screen.findByText("이미 가입된 이메일이거나 연결된 소셜 계정입니다. 로그인해주세요.")).toBeInTheDocument();
  });

  it("가입 대기 정보가 없거나 만료됐으면 다시 시도하라고 안내한다", async () => {
    vi.mocked(oauthApi.getPendingOAuthSignup).mockRejectedValue(httpError(404, "진행 중인 소셜 가입이 없습니다."));
    renderPage(<OAuthSignupPage />);

    expect(await screen.findByText("가입 정보가 없거나 만료되었습니다. 소셜 로그인을 다시 시도해주세요.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "가입하기" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "로그인 화면으로" })).toHaveAttribute("href", "/login");
  });
});

describe("OAuthCallbackPage", () => {
  it("세션을 확인하지 못했을 때의 안내와 로그인 링크를 보여 준다", () => {
    renderPage(<OAuthCallbackPage />);

    expect(screen.getByRole("alert")).toHaveTextContent("로그인을 완료하지 못했습니다.");
    expect(screen.getByRole("link", { name: "로그인 화면으로" })).toHaveAttribute("href", "/login");
  });
});
