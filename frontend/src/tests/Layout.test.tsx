import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import RootLayout from "../components/layouts/RootLayout";
import AuthLayout from "../components/layouts/AuthLayout";
import { NAV_GROUPS } from "../components/layouts/navItems";
import * as authApi from "../api/auth";
import { useMe } from "../hooks/useMe";

vi.mock("../api/auth");
vi.mock("../hooks/useMe");

function renderApp(path = "/app/dashboard", queryClient = new QueryClient()) {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/app" element={<RootLayout />}>
            <Route path="dashboard" element={<p>대시보드 본문</p>} />
            <Route path="applications" element={<p>지원 현황 본문</p>} />
          </Route>
          <Route path="/login" element={<p>로그인 화면</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const menuButton = () => screen.getByRole("button", { name: "메뉴 열기" });

describe("RootLayout - 공통 앱 레이아웃", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(useMe).mockReturnValue({
      data: { success: true, data: { name: "김지원", email: "demo@example.com" } },
    } as unknown as ReturnType<typeof useMe>);
  });

  it("본문 건너뛰기 링크·주 메뉴·본문 영역 안에 페이지를 그린다", () => {
    renderApp();

    expect(screen.getByRole("link", { name: "본문으로 건너뛰기" })).toHaveAttribute("href", "#main-content");
    expect(screen.getByRole("complementary", { name: "주 메뉴" })).toBeInTheDocument();
    expect(within(screen.getByRole("main")).getByText("대시보드 본문")).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
  });

  it("메뉴 묶음과 링크를 navItems 정의대로 그리고 현재 경로를 표시한다", () => {
    renderApp("/app/applications");

    for (const group of NAV_GROUPS) {
      expect(screen.getByText(group.label)).toBeInTheDocument();
      for (const item of group.items) {
        expect(screen.getByRole("link", { name: item.label })).toHaveAttribute("href", item.to);
      }
    }
    expect(screen.getByRole("link", { name: "지원 현황" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "대시보드" })).not.toHaveAttribute("aria-current");
  });

  it("계정 이름·이메일·첫 글자 아바타를 보여 준다", () => {
    renderApp();

    expect(screen.getByText("김지원")).toBeInTheDocument();
    expect(screen.getByText("demo@example.com")).toBeInTheDocument();
    expect(screen.getByText("김")).toBeInTheDocument();
  });

  it("계정 영역을 누르면 내 프로필로 이동한다", () => {
    renderApp();

    expect(screen.getByRole("link", { name: "내 프로필" })).toHaveAttribute("href", "/app/profile");
  });

  it("모바일 메뉴: 열면 닫기 버튼으로 포커스가 가고, Esc 로 닫힌다", async () => {
    const user = userEvent.setup();
    renderApp();

    expect(menuButton()).toHaveAttribute("aria-expanded", "false");
    expect(menuButton()).toHaveAttribute("aria-controls", "app-sidebar");

    await user.click(menuButton());
    expect(menuButton()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "메뉴 닫기" })).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(menuButton()).toHaveAttribute("aria-expanded", "false");
  });

  it("모바일 메뉴: 닫기 버튼이나 메뉴 링크를 누르면 닫힌다", async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(menuButton());
    await user.click(screen.getByRole("button", { name: "메뉴 닫기" }));
    expect(menuButton()).toHaveAttribute("aria-expanded", "false");

    await user.click(menuButton());
    await user.click(screen.getByRole("link", { name: "지원 현황" }));
    expect(menuButton()).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("지원 현황 본문")).toBeInTheDocument();
  });

  it("로그아웃하면 API 를 부르고, 캐시를 비운 뒤 로그인 화면으로 이동한다", async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.logout).mockResolvedValue(undefined);
    const queryClient = new QueryClient();
    queryClient.setQueryData(["studies"], { success: true, data: [] });
    renderApp("/app/dashboard", queryClient);

    await user.click(screen.getByRole("button", { name: "로그아웃" }));

    expect(authApi.logout).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("로그인 화면")).toBeInTheDocument();
    // 다음 사용자에게 이전 사용자의 데이터·세션 결과가 남지 않아야 한다
    expect(queryClient.getQueryData(["studies"])).toBeUndefined();
  });

  it("로그아웃 API 가 실패해도 캐시를 비우고 로그인 화면으로 이동한다", async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.logout).mockRejectedValue(new Error("network"));
    const queryClient = new QueryClient();
    queryClient.setQueryData(["studies"], { success: true, data: [] });
    renderApp("/app/dashboard", queryClient);

    await user.click(screen.getByRole("button", { name: "로그아웃" }));

    expect(await screen.findByText("로그인 화면")).toBeInTheDocument();
    expect(queryClient.getQueryData(["studies"])).toBeUndefined();
  });

  it("이름이 없으면 아바타에 ? 를 보여 준다", () => {
    vi.mocked(useMe).mockReturnValue({ data: undefined } as unknown as ReturnType<typeof useMe>);
    renderApp();

    expect(screen.getByText("?")).toBeInTheDocument();
  });
});

describe("AuthLayout - 인증 화면 레이아웃", () => {
  it("폼을 main 영역에 그리고, 브랜드 링크는 홈으로 간다", () => {
    render(
      <MemoryRouter>
        <AuthLayout>
          <form aria-label="로그인 폼" />
        </AuthLayout>
      </MemoryRouter>,
    );

    expect(within(screen.getByRole("main")).getByRole("form", { name: "로그인 폼" })).toBeInTheDocument();
    // 왼쪽 브랜드 패널 없이 상단 로고 하나만 두고, 홈으로 간다
    const brandLinks = screen.getAllByRole("link", { name: "CareerHub" });
    expect(brandLinks).toHaveLength(1);
    expect(within(screen.getByRole("banner")).getByRole("link", { name: "CareerHub" })).toHaveAttribute("href", "/");
    expect(screen.queryByText("지원 현황 관리")).not.toBeInTheDocument();
  });
});
